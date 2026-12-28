# Fratius

Vehicle walk-arounds and AI damage checks for delivery fleets. One app for iPhone, Android and the web.
(The repository keeps its old name, fleet-check.)

- **Fleet:** each vehicle gets photo frames that fit its body type (car to step van).
- **Walk-around:** the camera shows the outline to line up for each photo.
- **Damage check:** the AI marks every spot that could be damage, the driver takes close-ups of each one, and the AI suggests: damage, dirt, reflection or nothing. The fleet manager approves or rejects each spot; approved damage goes on the van's record. Every step records its time and real cost, which only the app creator sees.
- **Companies and stations:** each company sees only its own fleet, split into stations (operating areas). People join with invite links made per station and role: one link per person, valid for 24 hours.

## Who can do what

| | App creator | Fleet owner | Fleet manager | Driver |
|---|---|---|---|---|
| Sees | every company | all stations of their companies | their station | vans of their station |
| Vans | everything | add, edit, move, retire, give to drivers | add, edit, retire, give to drivers at their station | scan; pick up and drop off where the station allows it |
| Van records | everything | facts, contract, insurance, deadlines, **costs** | the same for their station, without costs | the van's facts and breakdown and accident numbers |
| Driver records | everything | licence and checks, employment, briefings, incidents | the same for their station | their own, read only |
| Tours and numbers (Data tab) | everything | every station, Excel download | their station, Excel download | their own tours |
| People | everything | stations, managers, drivers, invite links | drivers of their station, driver links | none |
| History | everything | every van and driver | their station | their own vans |
| Damage | everything | approve or reject, any station | approve or reject at their station | AI check and close-ups, sends to the manager |
| AI model | sets the model | none | none | none |
| AI speed, cost, test log | only the app creator | none | none | none |

- **App creator:** whoever signs up with an email listed in the GitHub variable `APP_CREATOR_EMAILS` (Settings > Secrets and variables > Actions > Variables, comma separated; `casian.colto@gmail.com` when the variable isn't set). Change it, run Deploy, then sign out and in.
- **Fleet owners** can own several companies (Account > Join or create another company) and switch between them.
- A company created before stations existed moves onto a "Main station" the first time its owner opens the app; rename it under People.
- The rules are tested on every deploy (`tests/rules.test.mjs` on the Firestore emulator) before anything goes live.
- The full access model and the checklist for new features are in [ROLES.md](ROLES.md).

## Vans, drivers and history

- **Fleet** shows which vans are free and which have a driver, and who. Open a van to give it to a driver or make it free; open a person (People) to give them a van. One van per driver, one driver per van.
- **History is kept for good:** each van lists every driver it had, each person every van they had, with the dates, who handed it over and why it ended. Nobody can edit or delete it, not even the owner. Vans are retired, not deleted; people who leave keep their history.
- **Damage on each van:** the van page shows the van in 3D with a dot on each damage; tap a dot for when it happened, who had the van, the before and after photos and comments. The damage list below has the full details, newest first. When a check finds damage the van already has, the manager links it in the review so it stays one damage.
- **Drivers can pick up and drop off vans themselves** where a station allows it (People > station > Who hands out the vans). Picking up and dropping off both need proof: a video walking around the van, or the full photo set. Both are linked from the history.
- **Videos** instead of photos: Start scanning asks "photos or a video?", so anyone who can scan a van can film a walk-around video of it, and drivers can pick up and drop off with one. On phones the app records them itself (720p, no sound, small uploads); the server makes the copy that plays on every phone (only repackaged for the app's own recordings; converted to 720p with normal colours for videos from a camera app or the web). The Review tab tells managers when a drop-off has no video or photos, and managers can add a missing video afterwards.
- **A driver given a van is told and asked for the pick-up video or photos**: a phone notification (store app or web app, after turning notifications on in Account) and a card on their Vans tab. Managers see it in Review if they're still missing after 2 hours.
- **Van records** (FLEET_DATA.md): each van's VIN, registration, fuel, tank, size, breakdown and accident numbers (everyone at the station), and its contract, insurance, mileage against the allowance and deadlines (owners and managers). What it costs only owners see. Deadlines (main inspection, safety check, service, tyres, tax, insurance, contract end) show on the van, in the fleet list and as Due soon in Review.
- **Service history and the TÜV** (owners and managers): each van's Service tab records every service, tyre change, brake job, repair or other work with the km, the cost (without VAT) and the garage, kept for good (corrections keep what was there before; nothing is deleted). The TÜV is on top with its date; "TÜV done" sets the new sticker's month, and the station's fleet managers get a notification a month before it runs out. The Data tab has a Service table per van and per entry, in the Excel file too. Appointments at the garage are booked there too, with a reminder a day before (or when chosen); they can be moved or cancelled (kept), and "Fill in the service" records the service from one and marks it done.
- **Fill in from a document**: on a van's Details or a driver's Record, photograph the registration certificate, a lease or insurance contract, an inspection report, a service invoice, a driving licence... The AI says what it is and fills the right sections; you check and save. The photo isn't kept; costs are only read for owners; from a licence only the classes and expiry.
- **Driver records** (FLEET_DATA.md): licence classes and expiry, licence checks (the date and who checked, as proof; the interval is set by the owner), employment, briefings, emergency contact, notes, and incidents (accidents, fines, complaints). Overdue checks, expiring licences and safety briefings show in Review. Drivers read their own.
- **Tours from dashboard photos** (the owner turns them on in Account): drivers photograph the dashboard at the start and end of each tour; the AI reads the odometer, fuel or battery and warning lights, the driver confirms. The server works out kilometres and fuel per tour and keeps each van's odometer up to date. Warning lights and tours without their photos show in Review.
- **Data tab** (owners and managers): drivers, tours, vans, refuels and service as sortable tables for a period, with totals; fuel compared with other drivers on the same van model; damage and incidents per driver; who was driving a van at a given moment; download for Excel.
- **View the app as someone else** (app creator only): Account > View the app as. Pick fleet owner, fleet manager or driver (and a station) to see the open company exactly as they do; the server applies the same access. A strip above the tab bar shows who you're viewing as, with Back to me.

## Try it with demo data

**Account > Demo company > Open the demo company** (the app creator only: customers start with their real company and don't get a demo) makes a separate company "Demo DSP (test data)": two stations, fleet managers, drivers, twelve vans with a month of driver history, walk-arounds and damage checks waiting for review, at the van and reviewed. At the first station drivers pick up their vans themselves; at the second the manager hands them out. The photos are drawings and no AI is used. Switch back to your real company under Account; remove the demo company there when you're done.

Two of the made-up people can sign in: a driver and a fleet manager. Their email and password are on the Demo card under Account. Use them in a private browser window to see the app as they do. **Start the demo over** makes everything new, including those logins.

## Set it up (once)

You need four accounts: GitHub (this repo), Firebase (Google), Anthropic and Expo. Keys go into GitHub secrets only. Never paste them into a chat, an issue or a file. The Firebase web config and the Expo project ID in `app.json` are public identifiers, not secrets.

### 1. Firebase project

At [console.firebase.google.com](https://console.firebase.google.com), in project `fleet-check-2aa34`:

1. **Upgrade to Blaze** (pay as you go). The AI functions and photo storage need it. Set a budget alert at, say, $10.
2. **Build > Authentication > Get started > Email/Password > Enable.**
3. **Build > Firestore Database** and **Build > Storage**: created, in the US. The functions run in `us-central1` to sit next to them. If you ever move the data to Europe, change `REGION` in `src/lib/firebase.ts` and `functions/src/index.ts`.
4. **Build > Hosting > Get started.** Click through. You don't need to run the commands it shows.

### 2. Let GitHub deploy to Firebase

1. In Firebase: **Project settings (gear) > Service accounts > Generate new private key.** A JSON file downloads.
2. Open [Google Cloud IAM for fleet-check-2aa34](https://console.cloud.google.com/iam-admin/iam?project=fleet-check-2aa34). Find the account named `firebase-adminsdk-…`, click the pencil, **Add another role > Owner**, Save. The default roles can't deploy functions. Owner is broad, so keep this project for Fleet Check only.
3. In this GitHub repo: **Settings > Secrets and variables > Actions > New repository secret.** Name `FIREBASE_SERVICE_ACCOUNT`, value: the whole JSON file. Then delete the file from your computer.

### 3. Anthropic key (the AI)

1. In the [Claude Console](https://platform.claude.com/settings/keys): **API keys > Create key**, and scope the key to **one workspace** when you make it. Add some credit under Billing and set a monthly spend limit. If you give the key an expiry date, the AI stops on that day until you save a new key.
2. GitHub secret `ANTHROPIC_API_KEY` with the key.
3. Only if the key works in several workspaces (Anthropic then refuses every request that doesn't name one): add the GitHub **variable** `ANTHROPIC_WORKSPACE_ID` with the workspace's ID (`wrkspc_…`, the ID column under Workspaces in the Claude Console). Deploy checks the key before anything goes out and says what to do if Anthropic refuses it.

### 4. Expo token (the phone app)

1. Signed in at expo.dev, open [Access tokens](https://expo.dev/settings/access-tokens) and click **Create token**. Any name works.
2. GitHub secret `EXPO_TOKEN` with the token.

### 5. Deploy

**Actions > Deploy > Run workflow.** It also runs on every push to `main` and takes 5 to 10 minutes. The run's **Summary** shows the web link (`https://fleet-check-2aa34.web.app`) and the QR codes for the phone.

### 6. Open it on your phone

1. Install **Expo Go** from the App Store or Google Play and sign in to it (person icon, top right) with the Expo account that owns `fratius-org`. Expo Go only opens this app for members of that account.
2. On a computer, open the [QR code for the latest version](https://qr.expo.dev/eas-update?projectId=a73c29a2-b492-4320-822e-fb6dabc2ab99&runtimeVersion=exposdk:58.0.0&channel=main) and scan it with the iPhone camera (on Android, scan it in Expo Go). Expo Go keeps the app in its list, and you get each new version when you reopen it.
3. Create an account. Fleet owners create their company and first station. Managers and drivers open the invite link they were sent (made under **People**): it asks for their details, creates their account and shows how to put the app on the home screen.

The web app works on a phone too: open `https://app.fratius.com` (until that domain is connected: `https://fleet-check-2aa34.web.app`) in Safari.

### The web app at app.fratius.com

The web app is the project's default Hosting site; `app.fratius.com` is its address for customers (the old address keeps working, with its own sign-ins and saved data, because the browser keeps those per address). To connect it once:

1. [Firebase console](https://console.firebase.google.com/project/fleet-check-2aa34/hosting/sites) > **Hosting** > the site **fleet-check-2aa34** (not `fratius-web`) > **Add custom domain**. Enter `app.fratius.com`, leave "Redirect" off, continue.
2. It shows DNS records (usually a TXT record to prove the domain is yours and one or two A records). Add them where fratius.com's DNS is managed (Squarespace: **Domains** > fratius.com > **DNS** > **Custom records**; host `app` for the A records, and the TXT record's host exactly as shown).
3. Wait until the console says **Connected** (minutes to a few hours; the certificate comes last), then run **Actions > Deploy > Run workflow**.

Until the domain serves the app, Deploy points the website's Log in and Sign up links and the app's invite links at the old address by itself (`functions/scripts/set-web-url.cjs` writes `config/web`; the website step swaps the links). No code change is needed when it goes live.

The app is built on Expo SDK 58 because that's what Expo Go in the App Store runs (58.0.5, from late October 2026). Expo Go only opens one SDK, so upgrade the project only after the App Store version of Expo Go has moved to the new SDK, and update Expo Go on every phone when the project moves: an older Expo Go can't open the new version, and the new Expo Go can't open the old one.

- **Photos and videos are deleted on the 15th of each month for the month before**, never while the van is still with the driver who had it, the ones that show damage after 90 days (approved in a check, or marked as damage by a manager on a walk-around or video); the records stay. **People delete their own account** in the Account tab.

## App Store and Google Play

The store app is built by the **Store build** workflow (Actions tab) on EAS, as Fratius, `com.fratius.app`. The steps for the developer accounts, signing and submitting, and the texts for the store pages, are in [store/README.md](store/README.md) and [store/listing.md](store/listing.md). Every Deploy also updates the store app, as long as no native package changed since its builds (`scripts/native.mjs`).

## Versions and releases

- **Store version** (`version` in app.json, now 1.0.0): changes only with new App Store and Google Play builds. The store apps only take updates made for their version, so raising it for an ordinary change would stop their updates.
- **Release number**: every deploy of main gets the next one (r1, r2, …). The app shows it under Account, e.g. `1.0.0-r12 (87e4b42), web app`, and GitHub has a release **v1.0.0-r12** with the pull requests it added (repository > Releases). To see what a phone runs, read the number off its Account tab and open that release.

## Payments (Stripe)

Fleet owners pay on the web only, by card, through Stripe; the store apps sell nothing. Everything in Stripe is made by the Deploy workflow from two keys, so nothing needs setting up by hand in Stripe's product catalogue:

1. In Stripe, **Developers > API keys**: copy the secret key (`sk_test_…` to test, `sk_live_…` for real money) and the publishable key (`pk_test_…` or `pk_live_…`, the same mode).
2. In GitHub, **Settings > Secrets and variables > Actions**: the secret `STRIPE_SECRET_KEY`, and `STRIPE_PUBLISHABLE_KEY` (a secret or a variable). Run Deploy; its summary says "Payments (live)" or "Payments in test mode".

Deploy then makes the products and prices (by lookup key, from `PRICE_CENTS` in `functions/src/billing.ts`), the 30 % launch coupon for yearly plans, tax (Stripe Tax if it's on, else 19 % German VAT), the customer portal and the webhook (its signing secret goes to Secret Manager by itself), and writes what it made to `platform/stripe`. A changed price becomes a new Stripe price; companies already paying keep theirs.

With **test keys** nobody pays real money: the sign-up page (`<web app>/start`) says so and takes the card 4242 4242 4242 4242. With **live keys** every new company adds a real card; a company that signed up with test keys adds one again.

**Yearly plans** are off until the app creator turns them on (Account tab, **Sign-up links and offers**): a yearly plan is paid, with an invoice, at sign-up. While off, the website and the sign-up page show monthly only (a sign-up link with a yearly plan still works). **Free pilots:** make a sign-up link with 100 % off, the months left empty (for as long as they stay) and one sign-up. The pilot adds a card and is never charged; Stripe makes €0 invoices and sends no receipt for them, as nothing is charged (keep **Send finalized invoices to customers** off). In the Stripe dashboard, once: your business details and the Steuernummer or USt-IdNr. (Settings > Business, and the invoice template), **Settings > Billing > Subscriptions and emails**: send a reminder 7 days before a free trial ends (the AGB promise it), emails about failed payments, and what happens when all retries fail (cancel the subscription).

## The website (fratius.com)

The marketing website lives in `website/` and goes live with every Deploy, next to the app, as a second Firebase Hosting site (`fratius-web.web.app`; set the `WEBSITE_SITE` variable to use another name). To put it on fratius.com: in the Firebase console open **Hosting**, pick the `fratius-web` site, click **Add custom domain**, enter `fratius.com` (and `www.fratius.com`, redirecting to it), and add the DNS records it shows at the domain registrar. The header has **Log in** (the web app) and **Start 30 days free**. That button and the plan buttons open sign-up with a card in the web app (`/start?plan=…&interval=…`); the pricing has a monthly/yearly switch. There is no request form any more: questions go to info@fratius.com. While Stripe has test keys, the sign-up page says so and takes test cards only. The AGB and AVV are at `/agb` and `/avv` (English: `/terms`, `/dpa`).

### Email

Fratius sends email from info@fratius.com only when the GitHub secret `SMTP_URL` is set: the confirmation after signing up with a card (the order, the dates, how to cancel, the AGB and AVV), and a copy of it to info@fratius.com. Without it Deploy warns "No emails". For a Google Workspace mailbox:

1. Sign in as info@fratius.com at myaccount.google.com > **Security**: turn on **2-Step Verification**, then open **App passwords**, make one called "Fratius" and copy the 16 letters (without spaces).
2. GitHub > Settings > Secrets and variables > Actions > **New repository secret**: name `SMTP_URL`, value `smtps://info%40fratius.com:THE16LETTERS@smtp.gmail.com:465` (the `@` of the address written as `%40`).
3. Run Deploy. If "App passwords" is missing, the Workspace admin console must allow 2-Step Verification (Security > Authentication) first.

Stripe sends its own emails (receipts, invoices, the trial reminder) only with live keys.

## What the AI costs

Prices per million tokens, input and output: Haiku 5.5 $0.10 and $0.50, Sonnet 5.5 $2 and $10, Opus 5.5 $4 and $20. The server sizes each photo to the most detail Claude takes, 4,784 image tokens, so one photo costs about:

| Model in the app | Per photo | Finding spots on 14 photos | Whole check, with close-ups of 5 spots |
|---|---|---|---|
| Fast (Haiku 5.5), the default | $0.0006 | $0.008 | $0.014 |
| Balanced (Sonnet 5.5) | $0.011 | $0.15 | $0.27 |
| Best (Opus 5.5) | $0.022 | $0.31 | $0.54 |

**Trying other AI agents (app creator only):** the Test log has an **AI test**: pairs of photos (pick-up and drop-off) with the new damage marked by hand, looked at by every agent that's switched on, with the damage found, false alarms, time and cost of each. Claude's agents use the key the app has. For the GPT and Gemini agents add the GitHub secrets `OPENAI_API_KEY` (platform.openai.com) and `GEMINI_API_KEY` (aistudio.google.com, with billing on) and run Deploy; set a spending limit in each account. A new model of the three companies is added in the app with its model ID and prices, nothing to deploy. Photos of a real company only with its permission, and never in this repository.

Fast is the default model since 2026-10-25; the fleet owner can pick another in **Account**. The fuel card check always reads the card with Haiku first and, when it isn't a clear match, again with Sonnet (Opus on Best) before a driver is stopped. These are estimates. Every run stores the token counts the API reported and the cost, and the **Test log** tab (app creator only) adds them up per model.

## How it works

```
Phone or web (Expo, React Native)        Firebase
  camera with frame outlines   ──photos──▶ Storage   orgs/{company}/…
  fleet, walk-arounds, checks  ◀─sync───▶ Firestore orgs/{company}/…
  "Check for damage"           ──call───▶ Functions (us-central1) ──▶ Claude API
```

- The API key stays on the server (Secret Manager). The app calls three functions: `identifyVehicle`, `findDamage` and `checkSpot`.
- `identifyVehicle` picks the body class from 1 to 3 photos (Add vehicle) and finds the number plate in them. The plate is then cut out of the full-size photo and read again; two reads that agree are sure, otherwise a stronger model (Sonnet; Opus on Balanced and Best) reads the crop too. The plate goes into the form's field with a note to check it against the van; nothing is saved until the person saves the van.
- `findDamage` sends the walk-around photos in batches of up to 10, marks up to 8 spots and saves a cropped photo of each spot with a yellow box.
- `checkSpot` sends that crop with the driver's close-ups (straight on, then a low angle) and stores the verdict, with the damage boxed on the close-up.
- Prompts are in `functions/src/prompts.ts`. Models and prices are in `functions/src/models.ts` and `src/lib/types.ts`.

## Run it on a computer

```bash
npm install
npx expo start          # press w for the web, or scan the QR code with Expo Go on the same Wi-Fi
```

The app uses the Firebase project in `app.json`. Start with `FLEET_TEST_MODE=1 npx expo start --clear` for **test mode** instead: no sign-in, data stays on the device, AI checks are off. Fleet, frames and the camera all work. Add `FLEET_TEST_ROLE=manager` or `driver` to see the app as that role.

Checks before pushing: `npm run typecheck`. Pushing a branch other than `main` runs the Test workflow (rules on the emulator, the van history flow end to end, type checks).

**Everything on your computer, no real data:** `npm run emulators` (needs Java 21) starts the Firebase emulators for sign-in, data, photos and functions, under a demo project that never touches the real one. In a second terminal, `npm run web:emulators` opens the web app against them. Put any text in `functions/.secret.local` as `ANTHROPIC_API_KEY=...`, `WEBPUSH_KEYS={}`, `SMTP_URL=none`, `STRIPE_SECRET_KEY=not-used-in-tests` and `STRIPE_WEBHOOK_SECRET=whsec_test` first (AI checks need a real key and phone notifications a real key pair; nothing else does).

## Project layout

```
src/app/            screens (expo-router). Every tab is its own stack, so the tab bar stays on every page:
  (tabs)/(fleet)/   fleet list, add vehicle            (tabs)/(review|people|log|me)/  the other tabs
  (tabs)/(fleet,review,people,table,log,me)/  van, walk-around, check, person: open inside whichever tab you're in
  scan/[id].tsx     the camera, full screen over the tabs
src/components/     shared UI
src/lib/frames.ts   vehicle classes, frame sets and outlines
src/lib/looks/      which 3D model each vehicle shows, and the surface of its body that damage is placed on
src/lib/exact/      measured vehicles: exact frames too
public/models/      the 3D models and their pictures from each side
assets/vans/        a start picture of each model, and a small one for the Fleet list
src/lib/            Firebase, data, session, image upload
functions/src/      AI functions: prompts, image prep (sharp), Claude calls, cost
firestore.rules     who can read and write what (roles and stations)
tests/              rules tests for the Firestore emulator
storage.rules
.github/workflows/  deploy
```
