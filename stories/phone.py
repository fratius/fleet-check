"""The simulated Android phone, as tools for the tester (an MCP server on stdio; started by stories/run.py).

The tester has no shell, no files and no code: only what a person holding a phone can do, and two shortcuts (signing in
as someone, and a whole walk-around from prepared photos, once it has done one by hand). Everything it taps is written to
actions.jsonl, so what was never pressed can be told afterwards. Passwords are typed by this server and never shown.
"""
import io, json, os, random, re, string, subprocess, sys, time
import xml.etree.ElementTree as ET
from pathlib import Path

APP = 'com.fratius.app'
OUT = Path(os.environ.get('STORY_OUT', '/tmp/story'))
PHOTOS = Path(os.environ.get('STORY_PHOTOS', '/tmp/story-photos'))
PEOPLE = json.loads(Path(os.environ['STORY_PEOPLE']).read_text()) if os.environ.get('STORY_PEOPLE') else {'people': {}, 'links': {}}
SECRETS = [p['password'] for p in PEOPLE['people'].values() if p.get('password')]
GALLERY = '/sdcard/Pictures/Photos'


WORDS = [json.loads(p.read_text()) for p in sorted((Path(__file__).resolve().parent.parent / 'public/i18n').glob('*.json'))]


def said(*texts):
    """A text of the app in every language it has (people keep their own; one story changes it)."""
    return list(dict.fromkeys([*texts, *(w[t] for t in texts for w in WORDS if w.get(t))]))


def patterns(text, **names):
    """The same as patterns: {n} becomes a group called n."""
    out = []
    for t in said(text):
        t = re.escape(t).replace('\\{', '{').replace('\\}', '}')
        out.append(re.sub(r'\{(\w+)\}', lambda m: f'(?P<{m[1]}>{names.get(m[1], ".+?")})', t))
    return out


def adb(*a, timeout=60, check=False):
    r = subprocess.run(['adb', *a], capture_output=True, text=True, timeout=timeout)
    if check and r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return r.stdout


def shell(cmd, **k):
    return adb('shell', cmd, **k)


# ---------- What is on the screen ----------

def bounds(s):
    m = re.findall(r'-?\d+', s or '')
    return tuple(map(int, m)) if len(m) == 4 else (0, 0, 0, 0)


def clean(s):
    return re.sub(r'\s+', ' ', (s or '').replace('\u200b', '')).strip()


def read_tree(xml, size):
    """The screen as lines: what can be tapped (numbered) and what can only be read, top to bottom."""
    W, H = size
    root = ET.fromstring(xml)
    items, lines = [], []

    def seen(b):
        return b[2] > b[0] and b[3] > b[1] and b[2] > 0 and b[0] < W and b[3] > 0 and b[1] < H

    def words(n):
        out = []
        for c in n.iter('node'):
            for v in (clean(c.get('text')), clean(c.get('content-desc'))):
                if v and (not out or out[-1] != v) and v not in out:
                    out.append(v)
        return out

    def walk(n, in_tap):
        b = bounds(n.get('bounds'))
        on = seen(b)
        cls = (n.get('class') or '').split('.')[-1]
        field = cls in ('EditText', 'AutoCompleteTextView')
        tap = n.get('clickable') == 'true' or n.get('checkable') == 'true' or field
        mine = clean(n.get('content-desc')) or clean(n.get('text'))
        if on and tap and not in_tap:
            inner = [c for c in n.iter('node') if c is not n and (c.get('clickable') == 'true' or c.get('class', '').endswith('EditText'))]
            # A card that holds buttons of its own: its buttons are listed, the card only if it has words of its own.
            label = mine or ', '.join(words(n) if not inner else [])
            if field or label or not inner:
                state = []
                if field:
                    secret = n.get('password') == 'true'
                    state.append('password field' if secret else 'text field')
                    # An empty field gives its hint as its text.
                    name, value, hint = clean(n.get('content-desc')), clean(n.get('text')), clean(n.get('hint'))
                    value = '' if value == hint else value
                    label = (f'{name}: ' if name else '') + ('filled in' if secret and value else 'empty' if not value else f'"{value}"') + (f' (hint: {hint})' if hint and hint != name else '')
                if n.get('enabled') == 'false':
                    state.append('greyed out')
                if n.get('checked') == 'true':
                    state.append('on')
                if n.get('selected') == 'true':
                    state.append('selected')
                i = len(items) + 1
                items.append({'n': i, 'label': label, 'b': b, 'field': field, 'secret': field and n.get('password') == 'true', 'off': n.get('enabled') == 'false', 'pkg': n.get('package')})
                big = (b[2] - b[0]) * (b[3] - b[1]) > W * H * .12
                lines.append((b[1], b[0], f"[{i}] {label or ('(no words, a large area: a picture?)' if big else '(no words)')}" + (f"  <{', '.join(state)}>" if state else '')))
                if not inner:
                    return
                for c in n:
                    walk(c, False)
                return
        elif on and mine and not in_tap and not any(clean(c.get('content-desc')) or clean(c.get('text')) for c in n.iter('node') if c is not n and clean(c.get('text')) == mine):
            lines.append((b[1], b[0], mine))
        for c in n:
            walk(c, in_tap)

    walk(root, False)
    out, last = [], None
    for y, x, t in lines:
        if t != last:
            out.append(t)
        last = t
    return items, out


class Phone:
    def __init__(self):
        import uiautomator2 as u2
        self.d = u2.connect()
        self.d.settings['wait_timeout'] = 5
        self.d.settings['operation_delay'] = (0, 0.2)
        self.size = self.d.window_size()
        self.items, self.who, self.count = [], os.environ.get('STORY_WHO') or None, 0
        self.sideways = False
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / 'shots').mkdir(exist_ok=True)

    # -- looking
    def tree(self):
        for _ in range(4):
            try:
                x = self.d.dump_hierarchy()
                self.size = self.d.window_size()
                self.items, lines = read_tree(x, self.size)
                return lines
            except Exception as e:  # the screen was changing
                last = e
                time.sleep(0.7)
        raise RuntimeError(f'The screen can\'t be read: {last}')

    def shot(self, width=540):
        im = self.d.screenshot().convert('RGB')
        im.thumbnail((width, width * 3))
        b = io.BytesIO()
        im.save(b, 'JPEG', quality=62)
        return b.getvalue()

    def keep(self, name):
        self.count += 1
        p = OUT / 'shots' / f'{self.count:04d}-{re.sub(r"[^a-z0-9]+", "-", name.lower())[:40]}.jpg'
        try:
            p.write_bytes(self.shot(360))
        except Exception:
            return None
        return p.name

    def log(self, what, **more):
        with open(OUT / 'actions.jsonl', 'a') as f:
            f.write(json.dumps({'at': time.strftime('%H:%M:%S'), 'who': self.who, 'do': what, **more}, ensure_ascii=False) + '\n')

    def settle(self, wait=0.9):
        """Waits until the screen stops changing (spinners keep some screens moving: a few seconds at most)."""
        time.sleep(wait)
        before, end = None, time.time() + 6
        while time.time() < end:
            now = '\n'.join(self.tree())
            if now == before:
                return
            before = now
            time.sleep(0.6)

    def screen(self):
        lines = self.tree()
        clock = shell('date "+%a %d %b, %H:%M"').strip()
        text = '\n'.join(lines) or '(nothing to read on this screen)'
        for s in SECRETS:
            text = text.replace(s, '•••')
        where = {APP: 'the app'}.get(self.d.app_current().get('package'), self.d.app_current().get('package') or '?')
        return f'Phone: {clock}. In front: {where}. You are: {self.who or "nobody (signed out)"}.\n\n{text}'

    def item(self, n):
        for i in self.items:
            if i['n'] == n:
                return i
        raise ValueError(f'There is no [{n}] on the screen now. Look again.')

    def find(self, *texts, exact=True):
        self.tree()
        for t in texts:
            for i in self.items:
                if (i['label'] == t) if exact else (t.lower() in i['label'].lower()):
                    return i
        return None

    def click(self, i, times=1):
        b = i['b']
        # Only the part that can be seen, and above the bar at the foot of the screen when it lies under it.
        x, y = (max(b[0], 0) + min(b[2], self.size[0])) // 2, (max(b[1], 0) + min(b[3], self.size[1])) // 2
        if times == 2:
            shell(f'input tap {x} {y} & input tap {x} {y}')
        else:
            self.d.click(x, y)

    # -- the shortcuts
    def press(self, *texts, wait=20, exact=True):
        end = time.time() + wait
        while time.time() < end:
            i = self.find(*texts, exact=exact)
            if i and not i['off']:
                self.click(i)
                time.sleep(0.8)
                return True
            time.sleep(0.6)
        return False

    def reads(self, *texts, wait=20):
        end = time.time() + wait
        while time.time() < end:
            page = '\n'.join(self.tree())
            for t in texts:
                if re.search(t, page):
                    return t
            time.sleep(0.6)
        return None

    def outside(self):
        """Is this the sign-in page? It has a password field."""
        self.tree()
        return any(i['field'] and i['secret'] for i in self.items)

    def thumb(self, direction):
        W, H = self.size
        # Where a thumb scrolls: on the right, in the lower half.
        a, b = {'down': ((.86, .8), (.86, .34)), 'up': ((.86, .4), (.86, .84)), 'left': ((.85, .6), (.2, .6)), 'right': ((.15, .6), (.85, .6))}[direction]
        self.d.swipe(a[0] * W, a[1] * H, b[0] * W, b[1] * H, 0.35)
        time.sleep(.5)

    def sign_out(self):
        self.open()
        if self.outside():
            self.who = None
            return
        if not self.press(*said('Account'), wait=25):
            raise RuntimeError('No Account tab to sign out from.')
        out = said('Sign out')
        for k in range(14):
            # The first button asks; the question's own button, which may lie further down, signs out.
            if self.find(*out):
                self.press(*out, wait=3)
                time.sleep(1.5)
                if self.outside():
                    break
                self.thumb('down')
            else:
                self.thumb('down')
        end = time.time() + 40
        while not self.outside():
            if time.time() > end:
                raise RuntimeError('Signing out didn\'t lead to the sign-in page.')
            time.sleep(1)
        self.who = None

    def sign_in(self, key):
        p = PEOPLE['people'][key]
        self.open()
        for _ in range(30):
            if self.outside() or self.find(*said('Account')):
                break
            time.sleep(1)
        if not self.outside():
            self.sign_out()
        fields = [i for i in (self.tree(), self.items)[1] if i['field']]
        if len(fields) < 2:
            raise RuntimeError('The sign-in page has no email and password fields.')
        for f, v in ((fields[0], p['email']), (fields[1], p['password'])):
            self.click(f)
            time.sleep(0.4)
            self.write(v)
        self.keyboard_away()
        buttons = [i for i in (self.tree(), self.items)[1] if i['label'] in said('Sign in')]
        if not buttons:
            raise RuntimeError('No "Sign in" button.')
        self.click(buttons[-1])
        end = time.time() + 60
        while self.outside() or not self.find(*said('Account')):
            if time.time() > end:
                raise RuntimeError('Signed in, but the app didn\'t open.')
            time.sleep(1)
        self.who = p['name']
        self.settle()

    def keyboard_away(self):
        """Back closes the keyboard; without one it would leave the page."""
        if 'mInputShown=true' in shell('dumpsys input_method'):
            self.d.press('back')
            time.sleep(0.6)

    def write(self, text, clear=True):
        if clear:
            self.d.clear_text()
        self.d.send_keys(text)

    def open(self):
        if self.d.app_current().get('package') != APP:
            shell(f'monkey -p {APP} -c android.intent.category.LAUNCHER 1')
            time.sleep(3)

    def gallery(self, names):
        shell(f'rm -rf {GALLERY}/*; mkdir -p {GALLERY}')
        for k, n in enumerate(names):
            src = photo_path(n)
            stem = ''.join(random.choices(string.ascii_lowercase, k=8))
            dst = f'{GALLERY}/{stem}{src.suffix.lower()}'
            adb('push', str(src), dst, check=True)
            shell(f'touch {dst}')
            time.sleep(0.2 if k == len(names) - 1 else 1.1)
        shell('content call --uri content://media --method scan_volume --arg external_primary')
        time.sleep(1)

    def pick(self, n=1):
        """In the phone's own photo picker: the newest photo(s)."""
        end = time.time() + 20
        while time.time() < end:
            self.tree()
            shots = [i for i in self.items if re.search(r'(photo|image|media).*taken|^Photo\b', i['label'], re.I)]
            if len(shots) >= n:
                for s in shots[:n]:
                    self.click(s)
                    time.sleep(0.6)
                if n > 1:
                    self.press('Add', 'Done', exact=False, wait=4)
                return True
            time.sleep(0.8)
        return False


def photo_path(name):
    if not re.fullmatch(r'[A-Za-z0-9_./-]+', name) or '..' in name:
        raise ValueError('No such photo.')
    for ext in ('', '.jpg', '.png', '.xlsx', '.csv'):
        p = PHOTOS / f'{name}{ext}'
        if p.is_file():
            return p
    # One of a set, by its number: "car-a/round1/07".
    of_set = sorted((PHOTOS / name).parent.glob(f'{Path(name).name}-*')) if re.search(r'/\d\d$', name) else []
    if of_set:
        return of_set[0]
    raise ValueError(f'You don\'t have a photo called "{name}".')


def main():
    from mcp.server.fastmcp import FastMCP, Image
    phone = Phone()
    mcp = FastMCP('phone')
    allowed = set(filter(None, os.environ.get('STORY_MAY_BE', '').split(',')))
    mine = list(filter(None, os.environ.get('STORY_MINE', '').split(',')))

    def after(what, label=None, **more):
        phone.settle()
        text = phone.screen()
        phone.log(what, **({'on': label} if label else {}), shot=phone.keep(f'{what}-{label or ""}'), **more)
        return text

    def guard(fn):
        try:
            return fn()
        except Exception as e:
            phone.log('problem', why=str(e)[:200])
            return f'That didn\'t work: {e}'

    @mcp.tool()
    def look(picture: bool = True):
        """See the phone's screen now: everything to read, and everything that can be tapped with its [number]; with a picture of the screen."""
        def go():
            text = phone.screen()
            return [text, Image(data=phone.shot(), format='jpeg')] if picture else text
        return guard(go)

    @mcp.tool()
    def tap(item: int, twice: bool = False) -> str:
        """Tap something by its [number] from the last screen. `twice`: two quick taps, as an impatient person does."""
        def go():
            i = phone.item(item)
            phone.click(i, 2 if twice else 1)
            return after('tap twice' if twice else 'tap', i['label'] or '(no words)')
        return guard(go)

    @mcp.tool()
    def type_text(item: int, text: str, press_enter: bool = False) -> str:
        """Type into a text field by its [number]; replaces what was there."""
        def go():
            i = phone.item(item)
            phone.click(i)
            time.sleep(0.4)
            phone.write(text)
            if press_enter:
                phone.d.press('enter')
            return after('type', text[:80])
        return guard(go)

    @mcp.tool()
    def type_my_password(item: int, wrong: bool = False) -> str:
        """Type your own password into a field by its [number] (you never see it). `wrong`: a wrong one instead."""
        def go():
            p = next((x for x in PEOPLE['people'].values() if x['name'] == phone.who or x['key'] in mine), None)
            if not p:
                return 'You have no password yet.'
            i = phone.item(item)
            phone.click(i)
            time.sleep(0.4)
            phone.write('not-my-password-1' if wrong else p['password'])
            return after('type', 'a wrong password' if wrong else 'the password')
        return guard(go)

    @mcp.tool()
    def scroll(direction: str = 'down') -> str:
        """Scroll the page: 'down' (to see what's below), 'up', or swipe 'left' / 'right'."""
        def go():
            phone.thumb(direction)
            return after('scroll', direction)
        return guard(go)

    @mcp.tool()
    def drag(item: int, direction: str = 'left') -> str:
        """Put a finger on something (like the picture of a van) and drag it 'left', 'right', 'up' or 'down'."""
        def go():
            b = phone.item(item)['b']
            x, y = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2
            dx, dy = {'left': (-300, 0), 'right': (300, 0), 'up': (0, -300), 'down': (0, 300)}[direction]
            phone.d.swipe(x, y, x + dx, y + dy, 0.3)
            return after('drag', direction)
        return guard(go)

    @mcp.tool()
    def press(key: str) -> str:
        """Press one of the phone's own buttons: 'back' or 'home'."""
        def go():
            if key not in ('back', 'home'):
                return 'Only back or home.'
            phone.d.press(key)
            return after('press', key)
        return guard(go)

    @mcp.tool()
    def wait(seconds: int = 10) -> str:
        """Wait (at most 300 seconds), then see the screen. Photos take a while to be read."""
        def go():
            time.sleep(min(max(seconds, 1), 300))
            return after('wait', f'{seconds} s')
        return guard(go)

    @mcp.tool()
    def notifications() -> str:
        """Pull down the phone's notifications and see them; tap one to open it, or press back."""
        def go():
            phone.d.open_notification()
            return after('notifications')
        return guard(go)

    @mcp.tool()
    def signal(on: bool) -> str:
        """Lose the phone's connection (on=false, as in an underground garage) or get it back (on=true)."""
        def go():
            shell(f'cmd connectivity airplane-mode {"disable" if on else "enable"}')
            for _ in range(15):
                time.sleep(1)
                if ('Active default network: none' not in shell('dumpsys connectivity | grep "Active default network"')) == on:
                    break
            else:
                return f'The phone is still {"without" if on else "connected to"} the internet: this is the simulator\'s fault, not the app\'s.'
            return after('signal', 'on' if on else 'off')
        return guard(go)

    @mcp.tool()
    def app(do: str) -> str:
        """'close' the app completely (as swiping it away), or 'open' it again."""
        def go():
            if do == 'close':
                shell(f'am force-stop {APP}')
                time.sleep(1)
            else:
                phone.open()
                time.sleep(4)
            return after('app', do)
        return guard(go)

    @mcp.tool()
    def phone_settings(sideways: bool | None = None, dark: bool | None = None, large_letters: bool | None = None) -> str:
        """Hold the phone sideways or upright (not every page has to turn with it), switch the phone to dark mode or back, use large letters or normal ones."""
        def go():
            if sideways is not None:
                shell('settings put system accelerometer_rotation 0')
                shell(f'settings put system user_rotation {1 if sideways else 0}')
            if dark is not None:
                shell(f'cmd uimode night {"yes" if dark else "no"}')
            if large_letters is not None:
                shell(f'settings put system font_scale {1.3 if large_letters else 1.0}')
            time.sleep(1.5)
            return after('settings', f'sideways={sideways} dark={dark} large={large_letters}')
        return guard(go)

    @mcp.tool()
    def have_ready(photos: list[str]) -> str:
        """Put photos (or a file) of yours on the phone, by their names from your story. They're then the only ones in the phone's gallery, so "Choose photo" shows just these."""
        def go():
            phone.gallery(photos)
            phone.log('photos ready', names=photos)
            return f'In the gallery now: {", ".join(photos)} (only these).'
        return guard(go)

    @mcp.tool()
    def whole_walk_around(photos: str) -> str:
        """A shortcut for a walk-around you've already learned to do by hand: with the camera page open at the first photo, goes through all the photos of one set with "Choose photo" and stops at the summary, without sending it. `photos`: the set's name."""
        def go():
            done, odd = 0, []
            where = patterns('{van}, frame {n} of {total}', n=r'\d+', total=r'\d+')
            use, anyway, busy = said('Use photo'), said('Use anyway'), said('Checking the photo…')
            for _ in range(20):
                page = '\n'.join(phone.tree())
                m = next((m for m in (re.search(p, page) for p in where) if m), None)
                if not m:
                    break
                n, of = int(m['n']), int(m['total'])
                files = sorted((PHOTOS / photos).glob(f'{n:02d}-*'))
                if not files:
                    return f'The set "{photos}" has no photo {n}. Stopped at photo {n} of {of}.\n\n{phone.screen()}'
                phone.gallery([str(files[0].relative_to(PHOTOS))])
                if not phone.press(*said('Choose photo'), wait=15):
                    return f'There is no "Choose photo" here. Stopped at photo {n} of {of}.\n\n{phone.screen()}'
                if not phone.pick():
                    return f'The phone\'s photo picker didn\'t show the photo. Stopped at photo {n} of {of}.\n\n{phone.screen()}'
                end = time.time() + 30
                while time.time() < end:
                    page = '\n'.join(phone.tree())
                    if any(b in page for b in busy):
                        time.sleep(0.7)
                        continue
                    i = phone.find(*use) or phone.find(*anyway)
                    if i:
                        if i['label'] in anyway:
                            odd.append(n)
                        phone.click(i)
                        time.sleep(1)
                        break
                    time.sleep(0.7)
                done += 1
                if n == of:
                    break
            return after('walk-around', photos, photos=done) + f'\n\n({done} photos used' + (f'; the app warned about photo {", ".join(map(str, odd))}' if odd else '') + '.)'
        return guard(go)

    @mcp.tool()
    def be(person: str) -> str:
        """Hand the phone to someone else of your story: signs out and signs in as them."""
        def go():
            if person not in PEOPLE['people'] or (allowed and person not in allowed):
                return f'In this story you can be: {", ".join(sorted(allowed or PEOPLE["people"]))}.'
            phone.sign_in(person)
            return after('be', person)
        return guard(go)

    @mcp.tool()
    def sign_out_of_the_phone() -> str:
        """Signs out, for a story in which you're a new person without an account."""
        def go():
            phone.sign_out()
            return after('be', 'nobody')
        return guard(go)

    @mcp.tool()
    def open_link(which: str) -> str:
        """Open a link someone sent you: 'driver link' (the company's link for new drivers), 'old driver link', or 'copied' (the one you copied or shared last)."""
        def go():
            url = phone.d.clipboard if which == 'copied' else PEOPLE['links'].get(which)
            if not url or not re.match(r'https://(app\.)?fratius\.com/', str(url).strip()):
                found = re.search(r'https://(app\.)?fratius\.com/\S+', str(url or ''))
                if not found:
                    return 'There is no such link.'
                url = found[0]
            shell(f"am start -a android.intent.action.VIEW -d '{str(url).strip()}'")
            time.sleep(5)
            return after('link', which)
        return guard(go)

    @mcp.tool()
    def note(text: str) -> str:
        """Write something down for your report straight away, so it isn't lost: what you expected, what happened, what confused you."""
        with open(OUT / 'notes.md', 'a') as f:
            f.write(f'- {time.strftime("%H:%M")} ({phone.who or "nobody"}) {text}\n')
        return 'Noted.'

    mcp.run()


if __name__ == '__main__':
    main()
