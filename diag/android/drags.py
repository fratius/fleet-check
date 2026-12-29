# Diagnose only: drags on the van's 3D model on a simulated Android phone, as diag/ios/Tests does on an iPhone.
import io, os, sys, time
import uiautomator2 as u2
from PIL import Image

V, OUT = sys.argv[1], sys.argv[2]
d = u2.connect()
d.settings['wait_timeout'] = 3
W, H = d.window_size()
K = d.info['displaySizeDpX'] and W / d.info['displaySizeDpX']
n = 0

def say(s):
    line = f'RESULT | {V} | {s}'
    print(line, flush=True)
    open(f'{OUT}/results.txt', 'a').write(line + '\n')
def shot(name):
    global n
    n += 1
    d.screenshot().convert('RGB').resize((260, int(260 * H / W))).save(f'{OUT}/{V}-{n:02d}-{name}.jpg', quality=45)
def front():
    for q in (dict(text='Front'), dict(description='Front')):
        e = d(**q)
        if e.exists: return e.info['bounds']
def model():
    f = front()
    # The button's text sits 6 + 9 + borders from the model's corner.
    x = f['left'] - 17 * K
    x = min(x, 24 * K)
    y = f['top'] - 13 * K
    return x, y, W - 2 * x, 340 * K
def picture():
    x, y, w, h = model()
    top = max(y + 60 * K, 150 * K)
    im = d.screenshot().convert('RGB').crop((int(x + 12 * K), int(top), int(x + w - 12 * K), int(y + h - 45 * K)))
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()
def open_van():
    for t in ('Wait',):
        if d(text=t).exists: d(text=t).click(); time.sleep(1)
    end = time.time() + 240
    i = 0
    while time.time() < end and not front():
        if d(textContains='QUIET 5').exists: d(textContains='QUIET 5').click(); time.sleep(5); continue
        for t in ('Continue', 'Close', 'Wait', 'Allow', 'Dismiss'):
            if d(text=t).exists: d(text=t).click(); time.sleep(1)
        if d(text='Open DevTools').exists or d(text='Toggle element inspector').exists: d.press('back'); time.sleep(3); continue
        i += 1
        if i % 4 == 2:
            for q in (dict(text='Fleet'), dict(description='Fleet')):
                e = d(**q)
                if e.exists and e.info['bounds']['top'] > H - 130 * K: e.click(); time.sleep(3); break
        if i % 20 == 0: shot('waiting'); print('in front:', d.app_current(), flush=True)
        if d.app_current().get('package') != 'host.exp.exponent' and i % 10 == 0:
            d.shell('am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 host.exp.exponent')
        time.sleep(2)
    if not front(): say("the van's page didn't open"); shot('not-open'); print(d.dump_hierarchy()[:6000]); return False
    if not d(textContains='Drag to turn').wait(timeout=90): say("the 3D model isn't on (pictures only)")
    time.sleep(2)
    return True
def swipe(x, y, dx, dy, ms):
    d.shell(['input', 'touchscreen', 'swipe', str(int(x)), str(int(y)), str(int(x + dx)), str(int(y + dy)), str(ms)])
HOME = None
def top():
    for _ in range(4):
        for t in ('Wait', 'Close app'):
            if d(text=t).exists: d(text=t).click(); time.sleep(1); break
        f = front()
        if not f or HOME is None or f['top'] >= HOME - 3: return
        swipe(W / 2, 540 * K, 0, 260 * K, 250); time.sleep(1.2)
def drag(name, u, v, dx, dy, ms):
    if not front() and not open_van(): return
    top()
    if dy > 100: scroll(50)
    x, y, w, h = model()
    was, y0 = picture(), front()['top']
    swipe(x + w * u, y + h * v, dx * K, dy * K, ms)
    time.sleep(1.8)
    if not front(): say(f'{name}, {ms} ms: LEFT THE PAGE'); shot('left'); return
    say(f"{name}, {ms} ms: page moved {round((front()['top'] - y0) / K)} dp, van {'DID NOT TURN' if picture() == was else 'turned'}")
def scroll(by):
    swipe(W / 2, min(sum(model()[1::2]) + 150 * K, H - 170 * K), 0, -by * K, 700); time.sleep(1.2)

d.shell('settings put global hide_error_dialogs 1')
if not open_van(): sys.exit(0)
top()
say(f"Android {d.device_info.get('version')}, screen {round(W / K)} x {round(H / K)}")
HOME = front()['top']
shot('open')
for ms in (700, 200, 60):
    drag('to the right', 0.25, 0.55, 200, 0, ms)
    drag('to the left', 0.8, 0.55, -200, 0, ms)
    drag('up', 0.5, 0.8, 0, -170, ms)
    drag('slanted up', 0.3, 0.8, 80, -160, ms)
if front() or open_van():
    for ms in (700, 200, 60): drag('down', 0.5, 0.45, 0, 150, ms)
    shot('after-drags')
if front() or open_van():
    scroll(-250)
    was = picture(); d(text='Left').click(); time.sleep(2)
    say(f"button Left: van {'DID NOT TURN' if picture() == was else 'turned'}")
    dot = d(description='Damage 1')
    if dot.exists:
        dot.click(); time.sleep(1.5)
        more = d(textContains='All details')
        say(f"tap on a dot: bubble {'opens' if more.exists else 'DOES NOT OPEN'}"); shot('bubble')
        if more.exists:
            b, y0 = more.info['bounds'], front()['top']
            swipe(b['right'] + 100 * K, (b['top'] + b['bottom']) / 2, 0, -120 * K, 300); time.sleep(1.2)
            say(f"a finger on the bubble, up: page moved {round((front()['top'] - y0) / K)} dp (it should)")
            scroll(-250)
            if dot.exists: dot.click(); time.sleep(1)
    else: say('no dot Damage 1 to be seen')
    d(text='Left').click(); time.sleep(2)
    was, y0 = picture(), front()['top']
    web = d(className='android.webkit.WebView')
    if web.exists:
        x, y, w, h = [int(a) for a in model()]
        cx, cy = x + w // 2, y + h // 2
        web.gesture((cx - 40, cy), (cx + 40, cy), (cx - w // 3, cy), (cx + w // 3, cy), steps=40); time.sleep(2)
        say(f"two fingers apart: van {'DID NOT CHANGE' if picture() == was else 'zoomed'}, page moved {round((front()['top'] - y0) / K)} dp"); shot('zoomed')
    else: say('no web view to pinch')
    say('3D model on: ' + ('no' if d(textContains='Loading the 3D').exists else 'yes'))
    drag('up while zoomed in', 0.5, 0.8, 0, -170, 200)
if front() or open_van():
    scroll(-250)
    y0 = front()['top']; scroll(150)
    say(f"below the model, up: page moved {round((front()['top'] - y0) / K)} dp (it should)")
    say('done')
