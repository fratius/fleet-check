"""Plays stories on the simulated phone, one after the other, then has them compared (stories/README.md).

What was played is kept in STORY_WORK/state (which stories, what the tester found, every label it pressed), so the next
run goes on where this one stopped. When the plan's usage limit is reached, it waits and goes on.

Needs (the workflow sets them): STORY_TOKEN (the product owner's Claude subscription token), STORY_PEOPLE (people.json of
stories/setup.mjs), STORY_PHOTOS (the opened photos, may be empty), STORY_WORK (an empty folder outside the repo).
Run: python3 stories/run.py play "1-5,14"   |   python3 stories/run.py check   |   python3 stories/run.py tell
"""
import json, os, re, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = Path(os.environ['STORY_WORK'])
PEOPLE = Path(os.environ['STORY_PEOPLE'])
PHOTOS = Path(os.environ.get('STORY_PHOTOS') or WORK / 'no-photos')
MODEL = os.environ.get('STORY_MODEL') or 'claude-opus-5-6'
EFFORT = os.environ.get('STORY_EFFORT') or 'high'
END = time.time() + 60 * float(os.environ.get('STORY_MINUTES') or 300)
TOOLS = ['look', 'tap', 'type_text', 'type_my_password', 'scroll', 'drag', 'press', 'wait', 'notifications', 'signal', 'app', 'phone_settings',
         'have_ready', 'whole_walk_around', 'be', 'sign_out_of_the_phone', 'open_link', 'note']
STATE = WORK / 'state'
LIMIT = re.compile(r"limit reached|hit your [\w -]*limit|out of (extra )?usage|usage limit|rate.?limit", re.I)
STORIES = {s['n']: s for s in json.loads((HERE / 'stories.json').read_text())}


def wanted(text):
    out = []
    for part in re.split(r'[,\s]+', text.strip()):
        m = re.fullmatch(r'(\d+)(?:-(\d+))?', part)
        if not m:
            raise SystemExit(f'Which stories? "{text}"')
        out += range(int(m[1]), int(m[2] or m[1]) + 1)
    return [n for n in dict.fromkeys(out) if n in STORIES]


def claude(prompt, folder, minutes, mcp=None, allowed=(), env=None):
    """Claude Code with no tools of its own (no files, no shell, no settings or memory), on the product owner's plan."""
    home = WORK / 'home'
    home.mkdir(parents=True, exist_ok=True)
    e = {k: v for k, v in os.environ.items() if k in ('PATH', 'LANG', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'ADB_SERVER_SOCKET')}
    e.update({'HOME': str(home), 'CLAUDE_CODE_OAUTH_TOKEN': os.environ['STORY_TOKEN'], 'MCP_TOOL_TIMEOUT': '900000', **(env or {})})
    a = ['claude', '-p', '--setting-sources', '', '--disable-slash-commands', '--tools', '', '--strict-mcp-config', '--permission-mode', 'dontAsk',
         '--model', MODEL, '--effort', EFFORT, '--no-session-persistence', '--output-format', 'stream-json', '--verbose']
    if mcp:
        a += ['--mcp-config', str(mcp), '--allowedTools', ','.join(f'mcp__phone__{t}' for t in allowed)]
    t0 = time.time()
    with open(folder / 'transcript.jsonl', 'w') as out, open(folder / 'claude.log', 'w') as err:
        try:
            code = subprocess.run(a, input=prompt, text=True, stdout=out, stderr=err, cwd=folder, env=e, timeout=minutes * 60).returncode
        except subprocess.TimeoutExpired:
            code = 'time was up'
    said, cost = '', None
    for line in open(folder / 'transcript.jsonl'):
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get('type') == 'assistant':
            t = ''.join(c.get('text', '') for c in j['message'].get('content', []) if c.get('type') == 'text')
            said = t or said
        if j.get('type') == 'result':
            said, cost = j.get('result') or said, j.get('total_cost_usd')
    return {'code': code, 'text': said, 'minutes': round((time.time() - t0) / 60, 1), 'usd': cost}


def prompt(s, known, minutes, unseen):
    people = json.loads(PEOPLE.read_text())['people']
    lines = [(HERE / 'TESTER.md').read_text(), '\n---\n\n# Your story\n', s['tell']]
    if s.get('also'):
        lines.append('\nOn the way:\n\n' + '\n'.join(f'- {x}' for x in s['also']))
    lines.append('\n\n# Who you are\n')
    first = s['start'].split(':')
    for k in s['be']:
        p = people[k]
        role = {'driver': 'a driver at Berlin Spandau', 'manager': 'the fleet manager of Berlin Spandau', 'owner': 'the owner of the company', 'newdriver': 'a driver at Berlin Spandau, new',
                'stranger': 'nobody knows him here', 'newmanager': 'the fleet manager of Potsdam'}[k]
        lines.append(f'- `{k}`: {p["name"]}, {role}.' + (f' First name {p["first"]}, last name {p["last"]}, email {p["email"]}; your password is typed by `type_my_password`.' if p.get('first') else ''))
    lines.append('\nYou start ' + (f'without an account, as {people[first[1]]["name"]}; the phone is signed out.' if first[0] == 'new' else f'signed in as `{first[0]}`. Hand the phone over with `be`.'))
    if s['photos']:
        lines.append('\n# Your photos\n')
        for name, what in s['photos'].items():
            lines.append(f'- the set `{name[4:]}`: {what}. Photo by photo: `have_ready(["{name[4:]}/01"])`, 02 and so on, or `whole_walk_around("{name[4:]}")`.' if name.startswith('set ') else f'- `{name}`: {what}')
    if known:
        lines.append('\n# What happened before (from your own reports)\n\n' + known)
    if s['n'] == 49:
        lines.append('\n# Pages nobody has opened so far\n\n' + (unseen or 'No list this time.'))
    lines.append(f'\n# Time\n\nAbout {minutes} minutes. Keep the last five for the report.')
    return '\n'.join(lines)


def read(path, other):
    return json.loads(path.read_text()) if path.exists() else other


def never_pressed():
    """The buttons of stories/buttons.json whose text was on nothing the tester tapped so far."""
    taps = [x.lower() for x in read(STATE / 'pressed.json', [])]
    def hit(text):
        pat = re.sub(r'\\{\w*\\}|\{\w*\}', '.+', re.escape(text).replace('\\{', '{').replace('\\}', '}')).lower()
        return any(re.search(r'(^|\W)' + pat + r'(\W|$)', t) for t in taps)
    return [b for b in json.loads((HERE / 'buttons.json').read_text()) if not any(hit(t) for t in b['texts'])]


def by_page(buttons):
    pages = {}
    for b in buttons:
        pages.setdefault(b['page'], []).append(re.sub(r'\{\w*\}?', '…', b['texts'][0]))
    return '\n'.join(f'- {p}: {", ".join(dict.fromkeys(t))}' for p, t in pages.items())


def sample():
    """The pictures for story 0."""
    from PIL import Image, ImageDraw
    (PHOTOS / 'trial/round').mkdir(parents=True, exist_ok=True)
    for n in range(15):
        im = Image.new('RGB', (1920, 1080), (70, 80, 90))
        d = ImageDraw.Draw(im)
        for x in range(12):
            for y in range(7):
                d.rectangle([x * 160 + 8, y * 160 + 8, x * 160 + 150, y * 160 + 150], fill=((x * 37 + n * 50) % 256, (y * 60 + n * 23) % 256, 90 + n * 8))
        im.save(PHOTOS / (f'trial/round/{n:02d}-squares.jpg' if n else 'trial/squares.jpg'), quality=90)


def play(which):
    STATE.mkdir(parents=True, exist_ok=True)
    done = read(STATE / 'done.json', [])
    played = {d['n'] for d in done if d.get('taps')}
    known = (STATE / 'known.md').read_text() if (STATE / 'known.md').exists() else ''
    people = json.loads(PEOPLE.read_text())['people']
    here = []  # played in this run
    tries = {}
    todo = [n for n in wanted(which) if n not in played or n == 0]
    if 0 in todo:
        sample()
    while todo:
        n = todo[0]
        s = STORIES[n]
        left = (END - time.time()) / 60
        need = s['minutes']
        if left < need + 15:
            print(f'Story {n}: not started, the time of this run is nearly up.')
            break
        missing = [p for p in s['photos'] if not (PHOTOS / p.replace('set ', '')).exists() and not list(PHOTOS.glob(p + '.*'))]
        if missing:
            print(f'Story {n}: left out for now, {len(missing)} of its photos aren\'t here.')
            todo.pop(0)
            continue
        folder = WORK / f'story-{n:02d}'
        folder.mkdir(parents=True, exist_ok=True)
        env = {'STORY_OUT': str(folder), 'STORY_PHOTOS': str(PHOTOS), 'STORY_PEOPLE': str(PEOPLE), 'STORY_MAY_BE': ','.join(s['be']),
               'STORY_WHO': '' if s['start'].startswith('new:') else people[s['start']]['name'], 'STORY_MINE': s['start'].split(':')[1] if s['start'].startswith('new:') else '', 'PATH': os.environ['PATH'], 'HOME': os.environ['HOME']}
        # The phone in the right hands before the story starts.
        r = subprocess.run([sys.executable, str(HERE / 'ready.py'), s['start']], env={**os.environ, **env}, capture_output=True, text=True)
        if r.returncode:
            print(f'Story {n}: the phone couldn\'t be made ready.')
            (folder / 'not-ready.txt').write_text(r.stdout + r.stderr)
            tries[n] = tries.get(n, 0) + 1
            if tries[n] > 1 and len(here) == 0:
                break
            todo.pop(0)
            continue
        (folder / 'mcp.json').write_text(json.dumps({'mcpServers': {'phone': {'command': sys.executable, 'args': [str(HERE / 'phone.py')], 'env': env}}}))
        before = (folder / 'notes.md').read_text() if (folder / 'notes.md').exists() else ''
        ask = prompt(s, known, need, by_page(never_pressed()) if n == 49 else '')
        if before:
            ask += '\n\n# You had already begun\n\nYou were interrupted in the middle of this story. Your notes so far; look where things stand and go on from there:\n\n' + before
        a = claude(ask, folder, need + 4, folder / 'mcp.json', TOOLS)
        (folder / 'mcp.json').unlink()
        acts = [json.loads(x) for x in open(folder / 'actions.jsonl')] if (folder / 'actions.jsonl').exists() else []
        labels = {x.get('on', '') for x in acts if x['do'] in ('tap', 'tap twice')} - {''}
        (STATE / 'pressed.json').write_text(json.dumps(sorted(labels | set(read(STATE / 'pressed.json', []))), ensure_ascii=False))
        limited = LIMIT.search((a['text'] or '')[:400] + (folder / 'claude.log').read_text()[-400:]) and a['code'] != 0
        if limited:
            print(f'Story {n}: the plan\'s usage limit is reached at {time.strftime("%H:%M")}; waiting 20 minutes.', flush=True)
            if (END - time.time()) / 60 < need + 40:
                break
            time.sleep(1200)
            continue
        if not acts:
            print(f'Story {n}: the tester never touched the phone; stopping here.')
            print(re.sub(r'sk-ant-\S+', '…', (folder / 'claude.log').read_text())[-600:])
            break
        (folder / 'report.md').write_text(a['text'] or '(no report: the time was up)')
        here.append({'n': n, 'minutes': a['minutes'], 'taps': len(acts), 'usd': a['usd'], 'code': str(a['code'])})
        (WORK / 'here.json').write_text(json.dumps(here))
        (STATE / 'done.json').write_text(json.dumps(done + here))
        print(f'Story {n}: played in {a["minutes"]} minutes, {len(acts)} steps.', flush=True)
        tail = re.search(r'# Did it work\?(.*?)(?:\n# |\Z)', a['text'] or '', re.S)
        known = (known + f'\n\nStory {n}, {s["title"]}: ' + (tail[1].strip()[:900] if tail else '(no report)')).strip()[-9000:]
        (STATE / 'known.md').write_text(known)
        todo.pop(0)
    print(f'Left to play: {", ".join(map(str, todo)) or "none"}.')


def redact(text):
    for a, b in sorted(json.loads(PEOPLE.read_text())['redact'], key=lambda x: -len(x[0])):
        text = text.replace(a, b)
    text = re.sub(r'https://(app\.)?fratius\.com/join/\S+', '[a join link]', text)
    text = re.sub(r'\bsk-ant-\S+', '[key]', text)
    return re.sub(r'[\w.+-]+@(?!example\.com)[\w-]+\.[\w.]+', '[email]', text)


def check():
    done = read(WORK / 'here.json', [])
    if not done:
        print('Nothing was played.')
        return
    parts = [(HERE / 'CHECKER.md').read_text(), '\n---\n\n# The app\'s rules\n\n', (HERE.parent / 'qa/FEATURES.md').read_text()]
    log = PHOTOS / 'changes.md'
    if log.exists():
        parts.append('\n\n# What was changed in the photos\n\n' + log.read_text())
    for d in done:
        s, f = STORIES[d['n']], WORK / f'story-{d["n"]:02d}'
        parts.append(f'\n\n---\n\n# Story {s["n"]}: {s["title"]}\n\nWhat the tester was told: {s["tell"]} {" ".join(s.get("also", []))}\n\n## Expected (the tester doesn\'t know this)\n\n'
                     + '\n'.join(f'- {m}' for m in s['must']) + f'\n\nRules: {", ".join(s["rules"]) or "none yet"}\n\n## The tester\'s report\n\n' + (f / 'report.md').read_text()
                     + '\n\n## Notes on the way\n\n' + ((f / 'notes.md').read_text() if (f / 'notes.md').exists() else '(none)'))
        acts = [json.loads(x) for x in open(f / 'actions.jsonl')]
        parts.append('\n\n## Taps\n\n' + ' > '.join(f'{x["do"]} {x.get("on", "")}'.strip() for x in acts)[:6000])
    folder = WORK / 'check'
    folder.mkdir(exist_ok=True)
    for _ in range(4):
        a = claude(''.join(parts), folder, 40)
        if a['code'] == 0 or not LIMIT.search((a['text'] or '')[:400]):
            break
        time.sleep(1200)
    total = sum(d.get('usd') or 0 for d in done) + (a['usd'] or 0)
    head = f'# Story tester: {len(done)} stories, {sum(d["taps"] for d in done)} steps, {round(sum(d["minutes"] for d in done))} minutes\n\nOn the plan\'s usage (about ${total:.0f} at API prices, nothing billed).\n\n'
    rest = never_pressed()
    every = len(json.loads((HERE / 'buttons.json').read_text()))
    tail = f'\n\n# Buttons never pressed so far, in all runs: {len(rest)} of {every}\n\n(Found by their text; about a fifth of all buttons have no fixed text of their own and aren\'t counted.)\n\n' + by_page(rest)
    (WORK / 'report.md').write_text(head + (a['text'] or 'The comparison gave no answer.') + tail)
    (WORK / 'public.md').write_text(redact((WORK / 'report.md').read_text()))
    print(f'Compared in {a["minutes"]} minutes.')


def tell():
    """The report and the tester's own words, in the run's log: text only, without names, emails or links."""
    if (WORK / 'public.md').exists():
        print((WORK / 'public.md').read_text())
    for f in sorted(WORK.glob('story-*')):
        for name in ('not-ready.txt', 'report.md', 'notes.md'):
            if (f / name).exists():
                print(f'::group::{f.name}, {name}')
                print(re.sub(r'^::', ': :', redact((f / name).read_text()), flags=re.M))
                print('::endgroup::')


if __name__ == '__main__':
    {'play': lambda: play(sys.argv[2]), 'check': check, 'tell': tell}[sys.argv[1]]()
