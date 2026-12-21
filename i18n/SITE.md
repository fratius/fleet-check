# Translating the website (fratius.com)

The website is `website/index.html` (the homepage) and `website/features.html` (everything Fratius does, topic by topic). It shows English first and translates itself in the browser into the
visitor's language (the browser's languages in order, else English; the visitor can switch in the header).
Readers are **fleet owners and managers** of delivery companies (DSPs) deciding whether to try Fratius, plus
drivers who open the link. The tone is plain, confident marketing: short sentences, no hype words.

## Files

- `i18n/site-keys.json`: every English text of the page (`key`), with an id and `where` (`page` = text on the
  page, `attribute …` = a screen-reader label or placeholder, `script` = drawn by the page's script).
  Made by `node scripts/site-i18n.mjs`; not committed.
- Output: `website/i18n/<code>.json`, one object `{ "English key": "translation", ... }` with every key.
- Check: `node scripts/site-i18n.mjs` lists what each language misses; `--strict` (CI) fails when a translation
  loses or invents a `{placeholder}`. Missing texts show in English until translated.

## Rules

Follow `i18n/GLOSSARY.md` (same terms and the same form of address as the app). For consistent terms, look up how
the app already says it in `public/i18n/<code>.json` (search for the English word: van, station, walk-around,
handover, tour, fuel card, review, damage record, licence check…). In addition:

1. Many texts are pieces of one line on the page; translate each so the line reads naturally:
   - `See what every van` + `costs you.` are the two halves of the main headline (the second is highlighted, in
     yellow). They are only ever shown together, in that order: split your sentence where it reads best, even if the
     halves don't match the English ones ("Scopri quanto ti costa" + "ogni furgone."). Keep it short: the headline is
     drawn very large on a phone, so prefer a short word for van here if your language's word is long.
   - On the homepage each idea is a card: a label (`Damage`, `Costs`, `Data`: nouns, shown in capitals under a
     number), a question (`Who damaged the van?`) and **one short sentence**. Keep the sentence to one line of
     thought; never add to it.
   - `New damage` is a small red tag beside `Now`, under the second of two photos of the same van. `32 languages`,
     `iPhone, Android and web` and `Works without signal` (the app keeps working where a phone has no reception) are
     three facts in a row, each under an icon: two to four words, no full stop.
   - `Before` and `Now` are the captions of two pictures of the same corner of a van. `Brakes`, `Tyres`,
     `Oil change` and `This year` are rows of an example service list; `Diesel per 100 km` is the caption of three
     bars.
   - Kickers on the features page: a bold time or moment, then a piece starting with `· ` (`At any moment` +
     `· owners and managers`, `05:45 and 16:40` + `· driver`, `After every walk-around` + `· driver and manager`).
     Keep the leading `· `.
   - Store badges: a small line above the store name: `Coming soon to the` / `Download on the` + **App Store**,
     `Coming soon on` / `Get it on` + **Google Play**. Use your language's usual badge wording.
2. Ambiguous short texts: `Free` = vans not in use (available), not "free of charge". `Live` = live indicator.
   `Station` = the label above a station's name. `Check` = a warning light to check. `Review` = the app's Review
   tab (a noun). `Website` is a hidden spam-trap field label. `Driver` (table header) = the driver's name column.
   `Done` = sign-up finished. `Send` = the last sign-up step. `Plan`, `Company`, `Stations`, `Vans`, `Contact`,
   `Free until` = row labels of the sign-up summary.
3. Placeholders: `{n}` in `Up to {n} vans` is 50, 150, 400 or 1,000; in `{n} % off` and `Early bird: {n} % off every plan` it is 60; in `{n} days free` it is 30; `{plan}` is Basic, Pro, Business or
   Ultimate (never translated); `{price}` is an amount like €0.99 (`From {price} per van a month`) or €100; `{date}` in `Early bird: {n} % off until {date}` is the last day, like 31 March 2027; `{store}` is App Store or Google Play; `{privacy}` / `{terms}` are links whose
   text is the separate keys `privacy policy` / `terms`; `{email}`, `{company}`, `{name}`, `{date}`, `{max}`,
   `{days}` as named.
4. Example data stays example data: keep names (Andrei M., Sofia K., Lukas B., Tomasz W., Elif D., Mehmet Y.),
   plates (B-FC 2041), DVIC, Amazon, Fratius, App Store, Google Play, Excel, AdBlue, VIN, HU, UVV, km, l, €.
   Write numbers, dates, times and months the way your language does (84.213 km, 62,4 l, 108,20 € in German).
5. `Impressum` is not in the list on purpose (German legal page name). The legal pages have their own files and guide: `i18n/LEGAL.md`.

