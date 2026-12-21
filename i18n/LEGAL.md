# Translating the legal pages (fratius.com)

The six legal pages (`impressum`, `datenschutz` = website privacy, `app-privacy`, `delete-account`, `terms`, `dpa`) show
in the visitor's language. English is the page itself; every other language is a file per page:

- `website/legal/<code>/<page>.html`: the translation of `website/legal/en/<page>.html` (made from the English page by
  `node scripts/legal-i18n.mjs --sync-en`; never edit `legal/en` by hand: edit the page, then sync).
- `website/legal/<code>/chrome.json`: the header and footer words (keys as in `website/legal/en/chrome.json`).
- German visitors read the binding German contracts (`/agb`, `/avv`), so `de` has no `terms.html` and `dpa.html`.
- Check: `node scripts/legal-i18n.mjs --lang <code>` (all languages: no `--lang`; CI runs `--strict`).

## What a fragment file looks like

Line 1: `<title>Translated title · Fratius</title>`. Line 2: `<meta name="description" content="…">` (translated). Then the
page's body exactly as in the English fragment (h1, paragraphs, lists, card, links). **Keep the HTML identical**: the same
tags in the same order with the same attributes (`href`, `class`); only the words inside change. Do not add or drop
tags, classes, comments or lines of text. The checker compares the tags, every number and every email address.

## Rules

1. These are contracts and privacy texts: translate faithfully and completely, sentence by sentence. Do not
   summarise, shorten, explain, soften or add. Use the formal register a law firm in that country would use, and the
   FORMAL form of address in every language that has one (vous, Sie, usted, Lei, Ви, Pan/Pani, u…), also where the app
   itself uses the informal one: contracts never say "tu". The footer words in `chrome.json` follow the homepage's wording.
2. Keep exactly as in English: numbers and digits (ASCII digits 0-9 in every language, also Arabic and Persian), section
   signs and numbering (`§ 7`, `(2)`, `1.`, `Art. 28 GDPR`), prices (€0.99; you may write 0,99 € the way your language
   does, but the digits stay), dates may be written in your language's way (20 November 2026 → `20. November 2026`),
   email addresses, the phone number, street, plates, URLs, `app.fratius.com`, `fratius.com`, company and product names
   (Fratius, Amazon, Apple, Google, Stripe, Firebase, Excel…), German law names and abbreviations (BGB, BDSG, DDG, GDPR may
   be written as your language writes it: DSGVO, RGPD, AVG…). German terms the English text keeps in italics or quotes
   (Unternehmer, AGB, AVV, Impressum, HU, UVV) stay as written, with your language's explanation if the English has one.
3. Terms and DPA: the paragraph in bold near the top (`Only the German version … is binding`) must stay, translated,
   and keep its link to the German page (`/agb` or `/avv`). Say clearly that this is a reading version and that the
   German version prevails.
4. Legal terms: use the term the law of your language uses for the concept (controller, processor, data subject,
   withdrawal, liability, limitation…). Where the German/English concept has no exact equivalent, use the closest
   official EU term in your language (the GDPR text is published in all EU languages; for other languages use the
   usual legal wording).
5. Plain text only: no markdown, no extra whitespace tricks, no HTML entities beyond what the English has (`&amp;` stays).
   RTL languages (ar, fa): translate the words, do not add `dir` attributes (the page sets the direction).
6. `chrome.json`: `back`, `imprint`, `privacy`, `appPrivacy`, `deleteAccount`, `terms`, `dpa`, `tagline`, `language`,
   `chooseLanguage`. Reuse your language's wording from `website/i18n/<code>.json` (keys `Privacy`, `App privacy`,
   `Delete account`, `Terms`, `Data processing agreement`, `Choose a language`, the tagline "Fleet management" as the
   app writes it) so the footer matches the homepage. `imprint` = the usual word for the legal notice in that country
   (German: Impressum; French: Mentions légales; …). `language` = the word "Language".
7. Also add `"Imprint": "<your imprint word, same as chrome.json>"` to `website/i18n/<code>.json` (keep the file's
   formatting and the other keys unchanged).
