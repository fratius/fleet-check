"""Puts the phone in the right hands before a story: signed in as someone, or signed out (`new:`). Normal settings, signal on."""
import sys, time
import phone as ph

p = ph.Phone()
ph.shell('cmd connectivity airplane-mode disable; cmd uimode night no; settings put system font_scale 1.0; settings put system accelerometer_rotation 0; settings put system user_rotation 0')
p.d.press('home')
p.open()
time.sleep(4)
start = sys.argv[1]
for last in (False, True):
    try:
        p.sign_out() if start.startswith('new:') else p.sign_in(start)
        break
    except Exception as e:
        p.keep('not-ready')
        if last:
            print(f'{e} On the screen: {" | ".join(p.tree())[:400]}')
            raise SystemExit(1)
        ph.shell(f'am force-stop {ph.APP}')
        time.sleep(2)
        p.open()
        time.sleep(8)
print('ready')
