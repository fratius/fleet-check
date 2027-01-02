"""The papers of the stories: made up, marked as samples, with invented companies and people. Made new for each run, so the
dates on receipts and invoices are today's. Real papers never come here.

Run: python3 stories/papers.py <folder> [km on the dashboard]      (needs Chrome, for drawing the pages)
"""
import json, os, random, shutil, subprocess, sys, tempfile
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
from PIL import Image, ImageFilter

NOW = datetime.now(ZoneInfo('Europe/Berlin'))
TODAY = NOW.date()
PLATE = 'B-ST 101'
NOTE = '<p class="mark">MUSTER / SAMPLE. Made up for testing an app. Companies, people and numbers are invented.</p>'
d = lambda x: x.strftime('%d.%m.%Y')
eur = lambda x: f'{x:,.2f}'.replace(',', ' ').replace('.', ',').replace(' ', '.')
CSS = '''*{box-sizing:border-box;margin:0}body{background:transparent;color:#1a1a1a;font:19px/1.45 "Liberation Sans",Arial,sans-serif}
.page{width:1000px;padding:64px 72px;background:#fff}h1{font-size:31px;margin-bottom:6px}h2{font-size:21px;margin:26px 0 8px}
p{margin:8px 0}.mark{color:#8a8a8a;font-size:15px;margin-top:30px;border-top:1px solid #ccc;padding-top:10px}.head{display:flex;justify-content:space-between;margin-bottom:34px;font-size:16px;color:#444}
table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border:1px solid #9a9a9a;padding:7px 10px;text-align:left;vertical-align:top}th{background:#eee}.r{text-align:right}
.sig{font-family:"Liberation Serif",serif;font-style:italic;font-size:27px;color:#1c3f8f}.slip{width:430px;padding:30px 28px;font:20px/1.42 "Liberation Mono",monospace;background:#fdfdfb}.c{text-align:center}
.slip .mark{font-size:13px}.row{display:flex;justify-content:space-between;gap:12px}.card{width:860px;height:540px;border-radius:34px;padding:46px;color:#fff;position:relative}'''


def page(head, body):
    return f'<div class="page"><div class="head"><div>{head}</div><div>{d(TODAY)}</div></div>{body}{NOTE}</div>'


def rows(*xs):
    return '<table>' + ''.join(f'<tr><td style="width:13%">{a}</td><td style="width:45%">{b}</td><td><b>{c}</b></td></tr>' for a, b, c in xs) + '</table>'


def registration():
    return page('Landesamt Musterstadt', f'<h1>Zulassungsbescheinigung Teil I</h1><p>(Fahrzeugschein, MUSTER, kein amtliches Dokument)</p>' + rows(
        ('A', 'Amtliches Kennzeichen', PLATE), ('B', 'Datum der Erstzulassung', '14.02.2024'), ('D.1', 'Marke', 'AUDI'), ('D.3', 'Handelsbezeichnung', 'Q3 SPORTBACK'),
        ('E', 'Fahrzeug-Identifizierungsnummer', 'WAUZZZF37R1000101'), ('F.2', 'Zulässige Gesamtmasse (kg)', '2150'), ('G', 'Masse des Fahrzeugs in betriebsbereitem Zustand (kg)', '1630'),
        ('P.2 / P.4', 'Nennleistung in kW / bei min-1', '110 / 3500'), ('P.3', 'Kraftstoff', 'DIESEL'), ('R', 'Farbe des Fahrzeugs', 'GRAU'), ('15.1', 'Bereifung Achse 1', '235/55 R18 100V'), ('15.2', 'Bereifung Achse 2', '235/55 R18 100V'),
        ('18', 'Länge (mm)', '4500'), ('19', 'Breite (mm)', '1843'), ('20', 'Höhe (mm)', '1567'), ('C.1.1', 'Halter', 'Demo Lieferdienst GmbH')) + '<p>Nächste Hauptuntersuchung (HU): <b>02/2027</b></p>')


def leasing(n):
    a = f'''<h1>Leasingvertrag Nr. ML-2024-10177</h1><p>zwischen <b>Muster Leasing GmbH</b>, Beispielallee 4, 12345 Musterstadt (Leasinggeber) und <b>Demo Lieferdienst GmbH</b> (Leasingnehmer)</p>
    <h2>§ 1 Fahrzeug</h2><p>Audi Q3 Sportback, Kennzeichen {PLATE}, Fahrgestellnummer WAUZZZF37R1000101, Neufahrzeug.</p>
    <h2>§ 2 Laufzeit</h2><p>Der Vertrag beginnt am <b>01.03.2024</b> und endet am <b>28.02.2027</b>. Er verlängert sich nicht von selbst.</p>
    <h2>§ 3 Kilometer</h2><p>Kilometerstand bei Übergabe: 12 km. Vereinbart sind <b>25.000 km im Jahr</b>.</p>
    <h2>§ 4 Leasingrate</h2><p>Die monatliche Rate beträgt <b>389,00 €</b> zuzüglich Umsatzsteuer (462,91 € brutto), fällig am Ersten des Monats.</p><p class="c">Seite 1 von 2</p>'''
    b = '''<h1>Leasingvertrag Nr. ML-2024-10177, Seite 2</h1><h2>§ 5 Mehrkilometer</h2><p>Für jeden Kilometer über der vereinbarten Laufleistung zahlt der Leasingnehmer <b>0,09 €</b> zuzüglich Umsatzsteuer.</p>
    <h2>§ 6 Enthaltene Leistungen</h2><p>Wartung und Verschleiß sowie Reifenersatz sind in der Rate enthalten. Die Versicherung schließt der Leasingnehmer selbst ab.</p>
    <h2>§ 7 Rückgabe</h2><p>Rückgabe gereinigt, mit beiden Schlüsseln und dem Serviceheft beim Händler Autohaus Demo. Kratzer bis 5 cm gelten als übliche Abnutzung.</p>
    <h2>§ 8 Ansprechpartner</h2><p>Vertragsbetreuung: Frau Beispiel, Tel. +49 30 0000 0130, vertrag@muster-leasing.example</p>
    <table style="margin-top:60px"><tr><td style="border:0"><span class="sig">M. Beispiel</span><br>Muster Leasing GmbH</td><td style="border:0"><span class="sig">O. Demo</span><br>Demo Lieferdienst GmbH</td></tr></table><p class="c">Seite 2 von 2</p>'''
    return page('Muster Leasing GmbH', a if n == 1 else b)


def insurance():
    return page('Beispiel Versicherung AG', '<h1>Versicherungsschein Kraftfahrt</h1><p>Versicherungsnehmer: Demo Lieferdienst GmbH</p>' + rows(
        ('', 'Versicherungsschein-Nr.', 'BV-7731-0558'), ('', 'Fahrzeug', f'Audi Q3 Sportback, {PLATE}'), ('', 'Deckung', 'Haftpflicht und Vollkasko'), ('', 'Selbstbeteiligung Vollkasko', '500 €'),
        ('', 'Jahresbeitrag', '1.284,00 €'), ('', 'Versichert bis (Ablauf)', f'31.12.{TODAY.year}'), ('', 'Schaden melden', '+49 30 0000 0110'), ('', 'Pannenhilfe, Tag und Nacht', '+49 30 0000 0120')))


def garage_invoice(km):
    net = [('Ölwechsel, Arbeitslohn', 1, 64.00), ('Motoröl 5W-30, 5 l', 1, 72.50), ('Ölfilter', 1, 18.90)]
    s = sum(x[2] for x in net)
    return page('Autohaus Demo, Werkstattstraße 9, 12345 Musterstadt', f'<h1>Rechnung Nr. AD-{TODAY:%y%m}-118</h1><p>Demo Lieferdienst GmbH</p><p>Fahrzeug: Audi Q3 Sportback, {PLATE}<br>Kilometerstand: <b>{km:,}'.replace(',', '.') + f' km</b><br>Leistungsdatum: {d(TODAY)}</p>'
        + '<table><tr><th>Leistung</th><th class="r">Menge</th><th class="r">Betrag netto</th></tr>' + ''.join(f'<tr><td>{a}</td><td class="r">{b}</td><td class="r">{eur(c)} €</td></tr>' for a, b, c in net)
        + f'<tr><td colspan="2">Summe netto</td><td class="r">{eur(s)} €</td></tr><tr><td colspan="2">19 % MwSt.</td><td class="r">{eur(s * .19)} €</td></tr><tr><td colspan="2"><b>Gesamt</b></td><td class="r"><b>{eur(s * 1.19)} €</b></td></tr></table>'
        + f'<p>Nächster Service: in 12 Monaten oder bei {(km + 15000):,}'.replace(',', '.') + ' km. Zahlbar innerhalb von 14 Tagen.</p>')


def inspection(km):
    return page('Prüfstelle Beispiel', f'<h1>Untersuchungsbericht Hauptuntersuchung (HU)</h1><p>Muster, kein amtlicher Bericht</p>' + rows(('', 'Kennzeichen', PLATE), ('', 'Datum der Prüfung', d(TODAY)), ('', 'Kilometerstand', f'{km:,} km'.replace(',', '.')),
        ('', 'Ergebnis', 'Erhebliche Mängel. Keine Plakette erteilt.'), ('', 'Mängel', 'Bremsscheiben hinten verschlissen; Abblendlicht rechts zu hoch eingestellt'), ('', 'Nachprüfung bis', d(TODAY + timedelta(days=30))), ('', 'Gebühr', '148,50 €')))


def licence():
    return f'''<div class="card" style="background:#f3d9df;color:#222;font-size:22px"><b style="font-size:30px">FÜHRERSCHEIN</b> <span style="color:#a33">MUSTER</span>
    <div style="display:flex;gap:34px;margin-top:22px"><div style="width:190px;height:240px;background:#d9b9c1;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:90px;color:#b98e99">☺</div>
    <div style="line-height:1.62">1. <b>NEU</b><br>2. <b>NINA</b><br>3. 01.01.1999 Musterstadt<br>4a. 12.05.2019&nbsp;&nbsp; 4b. <b>11.05.2034</b><br>4c. Landratsamt Musterstadt<br>5. MUSTER00001<br>8. Musterstraße 1, 12345 Musterstadt<br>9. <b>AM/B/L</b></div></div>
    <p style="position:absolute;bottom:24px;font-size:15px;color:#7a5560">SAMPLE, made up for testing an app. Not a real licence.</p></div>'''


def employment():
    start = TODAY + timedelta(days=(7 - TODAY.weekday()) % 7 or 7)
    return page('Demo Lieferdienst GmbH', f'''<h1>Arbeitsvertrag</h1><p>zwischen Demo Lieferdienst GmbH und <b>Nina Neu</b>, geboren am 01.01.1999, Musterstraße 1, 12345 Musterstadt</p>
    <h2>§ 1 Beginn und Dauer</h2><p>Das Arbeitsverhältnis beginnt am <b>{d(start)}</b> und ist befristet bis zum <b>31.12.{start.year}</b>.</p><h2>§ 2 Tätigkeit</h2><p>Zustellfahrerin, Station Berlin Spandau.</p>
    <h2>§ 3 Arbeitszeit</h2><p>Vollzeit, 40 Stunden in der Woche.</p><h2>§ 4 Vergütung</h2><p>16,20 € brutto je Stunde, auf das Konto DE00 0000 0000 0000 0000 00.</p><h2>§ 5 Urlaub</h2><p>28 Arbeitstage im Jahr.</p>
    <p style="margin-top:44px"><span class="sig">O. Demo</span> &nbsp;&nbsp;&nbsp;&nbsp; <span class="sig">N. Neu</span></p>''')


def briefing():
    return page('Demo Lieferdienst GmbH', f'''<h1>Nachweis der Unterweisung</h1><p>Teilnehmerin: <b>Nina Neu</b></p><table><tr><th>Thema</th><th>Datum</th><th>Unterschrift</th></tr>
    <tr><td>Jährliche Sicherheitsunterweisung</td><td><b>{d(TODAY)}</b></td><td class="sig">N. Neu</td></tr><tr><td>Einweisung in die Fahrzeuge</td><td><b>{d(TODAY - timedelta(days=1))}</b></td><td class="sig">N. Neu</td></tr></table><p>Durchgeführt von: Morgan Demo</p>''')


def fuel_card(last4, plate, colour):
    return f'''<div class="card" style="background:linear-gradient(120deg,{colour[0]},{colour[1]})"><div class="row"><b style="font-size:54px">DKV</b><span style="font-size:24px;opacity:.85">Tankkarte, MUSTER</span></div>
    <p style="font:46px 'Liberation Mono',monospace;margin-top:120px;letter-spacing:2px">7040 0000 0000 {last4}</p><div class="row" style="font-size:28px;margin-top:38px"><span>{plate}<br>DEMO LIEFERDIENST</span><span>gültig bis<br>12/28</span></div>
    <p style="position:absolute;bottom:18px;font-size:15px;opacity:.8">SAMPLE, made up for testing an app. Not a payment card.</p></div>'''


def receipt(shop, lines, minutes=3, card='4471'):
    """`lines`: what, amount, unit, price each, total."""
    t = NOW - timedelta(minutes=minutes)
    total = sum(x[4] for x in lines)
    body = ''.join(f'<div class="row"><span>{a}</span><b>{eur(z)}</b></div>' + (f'<div>&nbsp;&nbsp;{eur(q)} {u} x {str(p).replace(".", ",")} €</div>' if q else '') for a, q, u, p, z in lines)
    return f'''<div class="slip"><div class="c"><b>{shop}</b><br>Beispielstraße 12<br>12345 Musterstadt</div><br><div class="row"><span>{d(t)}</span><span>{t:%H:%M} Uhr</span></div><div>Beleg {random.randint(1000, 9999)}</div>
    <div style="border-top:2px dashed #555;margin:9px 0"></div>{body}<div style="border-top:2px dashed #555;margin:9px 0"></div><div class="row" style="font-size:25px"><b>SUMME EUR</b><b>{eur(total)}</b></div><div>inkl. 19 % MwSt. {eur(total - total / 1.19)}</div><br>
    <div>Kartenzahlung DKV</div><div>XXXX XXXX XXXX {card}</div><br><div class="c">Vielen Dank!</div>{NOTE}</div>'''


WIPERS = '''<svg width="1000" height="420" viewBox="0 0 1000 420"><g fill="none" stroke-linecap="round"><path d="M40 120Q500 60 960 130" stroke="#15171a" stroke-width="20"/><path d="M40 134Q500 76 960 144" stroke="#3a3d42" stroke-width="7"/>
<path d="M90 300Q480 250 880 306" stroke="#15171a" stroke-width="20"/><path d="M90 314Q480 266 880 320" stroke="#3a3d42" stroke-width="7"/></g><rect x="462" y="62" width="76" height="44" rx="10" fill="#24272b"/><rect x="452" y="246" width="70" height="42" rx="10" fill="#24272b"/>
<rect x="600" y="360" width="300" height="48" fill="#f4f4f0"/><text x="616" y="392" font-size="24" font-family="Liberation Sans">Wischblatt 650 mm</text></svg>'''
DIPSTICK = '''<svg width="1000" height="300" viewBox="0 0 1000 300"><rect x="0" y="70" width="1000" height="160" rx="16" fill="#ecebe6"/><path d="M40 150H800" stroke="#b9bcc0" stroke-width="12"/><rect x="800" y="120" width="140" height="60" rx="26" fill="#e7b21a"/>
<rect x="90" y="140" width="210" height="20" fill="#8a6a1e"/><path d="M110 128v44M330 128v44" stroke="#555" stroke-width="6"/><text x="92" y="122" font-size="22" font-family="Liberation Sans">MIN</text><text x="306" y="122" font-size="22" font-family="Liberation Sans">MAX</text><rect x="40" y="143" width="240" height="14" fill="#5d4210" opacity=".75"/></svg>'''
FLEET = [  # plate, make, model, station, fuel, next HU, leasing company, net rate a month
    (PLATE, 'Audi', 'Q3 Sportback', 'Berlin Spandau', 'Diesel', '02/2027', 'Muster Leasing GmbH', 389.0), ('B-ST 102', 'Audi', 'Q3 Sportback', 'Berlin Spandau', 'Diesel', '05/2027', 'Muster Leasing GmbH', 395.0),
    ('B-ST 103', 'Audi', 'Q3 Sportback', 'Berlin Spandau', 'Diesel', '07/2027', 'Muster Leasing GmbH', 395.0), ('B-ST 104', 'Audi', 'Q3 Sportback', 'Berlin Spandau', 'Diesel', '07/2027', 'Muster Leasing GmbH', 395.0),
    ('B-ST 105', 'Audi', 'Q3 Sportback', 'Berlin Spandau', 'Diesel', '11/2027', 'Muster Leasing GmbH', 399.0), ('B-ST 106', 'Ford', 'Transit', 'Falkensee', 'Diesel', '03/2028', 'Beispiel Mobil AG', 512.0)]
HEAD = ('Kennzeichen', 'Hersteller', 'Modell', 'Station', 'Kraftstoff', 'HU bis', 'Leasinggeber', 'Rate netto €')


def fleet_sheet(path):
    from openpyxl import Workbook
    from openpyxl.styles import Font
    wb = Workbook()
    ws = wb.active
    ws.title = 'Fuhrpark'
    ws.append([f'Fuhrpark Demo Lieferdienst GmbH, Stand {d(TODAY)} (MUSTER)'])
    ws.append([])
    ws.append(HEAD)
    for r in FLEET:
        ws.append(r)
    ws.append([])
    ws.append(['Summe', f'{len(FLEET)} Fahrzeuge'])
    for c in ws[3]:
        c.font = Font(bold=True)
    for c, w in zip('ABCDEFGH', (14, 13, 15, 17, 12, 10, 23, 14)):
        ws.column_dimensions[c].width = w
    wb.save(path)


def fleet_page():
    return page('Demo Lieferdienst GmbH', '<h1>Fuhrpark</h1><table style="font-size:16px"><tr>' + ''.join(f'<th>{h}</th>' for h in HEAD) + '</tr>' + ''.join('<tr>' + ''.join(f'<td>{eur(c) if isinstance(c, float) else c}</td>' for c in r) + '</tr>' for r in FLEET) + '</table>')


def draw(html, chrome, tmp):
    f, png = Path(tmp) / 'p.html', Path(tmp) / 'p.png'
    f.write_text(f'<meta charset="utf-8"><style>{CSS}</style><div id="x" style="display:inline-block">{html}</div>')
    subprocess.run([chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1.6', '--window-size=1010,1500', '--default-background-color=00000000', f'--screenshot={png}', f'file://{f}'],
                   check=True, capture_output=True, timeout=90)
    im = Image.open(png).convert('RGBA')
    im = im.crop(im.getbbox())
    png.unlink()
    return im


def as_photo(im, seed):
    """Looks like a phone photo of the page on a desk: a little turned and tilted, uneven light, some noise."""
    rnd, g = random.Random(seed), np.random.default_rng(seed)
    w, h = im.size
    W, H = int(w * 1.16), int(h * 1.13)
    if W > H:
        H = max(H, int(W * .75))
    elif H > W * 1.5:
        W = int(H / 1.5)
    base = np.array([118, 92, 70]) + rnd.randint(-14, 14)
    grain = np.clip(np.cumsum(g.normal(0, .9, (H, 1)), axis=0), -26, 26) + g.normal(0, 2.2, (H, W))
    desk = Image.fromarray(np.clip(base + grain[..., None], 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)).convert('RGBA')
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sheet.paste(im, ((W - w) // 2, (H - h) // 2), im)
    sheet = sheet.rotate(rnd.uniform(-2.2, 2.2), Image.BICUBIC)
    k = [rnd.uniform(0, .022) for _ in range(4)]
    src = [(k[0] * W, k[1] * H), (W - k[1] * W, k[2] * H), (W - k[3] * W, H - k[0] * H), (k[2] * W, H - k[3] * H)]
    A = []
    for (x, y), (u, v) in zip([(0, 0), (W, 0), (W, H), (0, H)], src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    co = np.linalg.solve(np.array(A, float), np.array([c for p in src for c in p], float))
    sheet = sheet.transform((W, H), Image.PERSPECTIVE, tuple(co), Image.BICUBIC)
    shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    shade.paste((0, 0, 0, 90), (10, 14), sheet.split()[3])
    desk.alpha_composite(shade.filter(ImageFilter.GaussianBlur(14)))
    desk.alpha_composite(sheet)
    a = np.asarray(desk.convert('RGB')).astype(float)
    yy, xx = np.mgrid[0:H, 0:W]
    light = 1.03 - .2 * ((xx / W - rnd.uniform(.3, .7)) ** 2 + (yy / H - rnd.uniform(.25, .6)) ** 2) / .5
    out = Image.fromarray(np.clip(a * light[..., None] + g.normal(0, 3.2, a.shape), 0, 255).astype('uint8'))
    out.thumbnail((2400, 2400))
    return out


def main(folder, km):
    out = Path(folder) / 'papers'
    out.mkdir(parents=True, exist_ok=True)
    chrome = next(c for c in ('google-chrome', 'chromium', 'chrome') if shutil.which(c))
    diesel = lambda l, p=1.659: ('Diesel B7', l, 'l', p, round(l * p, 2))
    todo = {
        'registration': registration(), 'leasing-1': leasing(1), 'leasing-2': leasing(2), 'insurance': insurance(), 'garage-invoice': garage_invoice(km), 'inspection': inspection(km),
        'licence': licence(), 'employment': employment(), 'briefing': briefing(), 'fleet-list-printed': fleet_page(),
        'fuel-card': fuel_card('4471', PLATE, ('#1d4d8f', '#0e2c58')), 'fuel-card-wrong': fuel_card('9038', 'B-DS 103', ('#2b5f4a', '#123528')),
        'receipt-ok': receipt('Musteröl Tankstelle', [diesel(38.42)]), 'receipt-ok2': receipt('Musteröl Tankstelle', [diesel(21.3)], card='9038'),
        'receipt-litres': receipt('Tank Beispiel', [diesel(94.6)]), 'receipt-petrol': receipt('Tank Beispiel', [('Super E10', 30.15, 'l', 1.749, round(30.15 * 1.749, 2))]),
        'receipt-coffee': receipt('Tank Beispiel', [diesel(25.06), ('Kaffee groß', 0, '', 0, 2.99)]), 'receipt-wash': receipt('Waschpark Demo', [('Programm 3 Glanz', 0, '', 0, 13.9)]),
        'receipt-parts': receipt('Autoteile Muster', [('Scheibenwischer Satz vorn', 1, 'St', 24.95, 24.95)], minutes=90),
    }
    with tempfile.TemporaryDirectory() as tmp:
        for k, (name, html) in enumerate(todo.items()):
            as_photo(draw(html, chrome, tmp), 100 + k).save(out / f'{name}.jpg', quality=88)
        more = Path(folder) / 'more'
        more.mkdir(exist_ok=True)
        for k, (name, svg) in enumerate((('wipers', WIPERS), ('dipstick', DIPSTICK))):
            as_photo(draw(svg, chrome, tmp), 300 + k).save(more / f'{name}.jpg', quality=88)
    fleet_sheet(out / 'fleet-list.xlsx')
    print(f'{len(todo) + 3} papers and pictures.')


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 41250)
