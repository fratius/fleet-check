# Roles in Fleet Check

This is the access model of the app. Every feature follows it: before building something, decide what each
role sees and can do, then enforce it in three places (Firestore rules, Cloud Functions, screens) and test it.

## The hierarchy

1. **App creator** (the person who runs Fleet Check). Sees every company and can open and manage any of them.
   Given by the sign-in claim `creator`, set on each deploy for the emails in the GitHub variable
   `APP_CREATOR_EMAILS` (default `casian.colto@gmail.com`).
   **Demo company:** only the app creator opens one (`createDemoCompany` refuses everyone else; the Account tab
   shows it only to them). Decided by the product owner, 2026-11-02: customers start with their real company.
   A demo made earlier stays until its maker removes it or deletes their account.
   **AI model:** only the app creator picks the company's model (`aiTier`; Account tab). The rules refuse it from
   anyone else and the functions use the company's model, never the one a phone asks for (product owner,
   2026-11-02).
   **View as:** in the Account tab the app creator (and nobody else) can view the open company as a fleet owner,
   a fleet manager or a driver of one station (`users/{uid}.viewAs = {org, role, st}`). The rules, Storage rules
   and Cloud Functions then treat them exactly as that role in that company and nowhere else; their app creator
   access is off until they switch back. It only takes access away (but see "Both sides" below), and the field means nothing without the
   `creator` claim (the rules also refuse it from anyone else). What they do while viewing is real and saved under
   their own name (walk-arounds, pick-ups in the permanent history, reviews, invites); try things in the demo
   company.
   **Both sides from the one sign-in** (product owner, 2026-11-11; the app creator's sign-in only, `Who.claim` in
   the functions, never anyone else): so the whole app can be tried without a second account, the app creator
   (as themselves, or viewing as a fleet owner or fleet manager) can give a van to themselves without being on
   the people list (`assignVan`: they count as a driver of the van's station, the pick-up photos or video are
   asked for as when someone else gives a van, one van per driver still holds, the assignment is ordinary
   permanent history under their name), then view the company as a driver of that station and have it. And viewing
   as a fleet manager they allow or refuse their own stopped refuel or wash (`purchase`, `decide`). Nothing else
   changes: they still can't check their own licence, and they join no people list. As a driver they can also pick
   a van up themselves where the station allows it.
   **AI speed, AI cost and the Test log are theirs only** (not owners, managers or drivers, and not the app creator
   while viewing as someone): the speed and cost of each damage check are kept in `orgs/{org}/checkUsage`, type scans
   (which carry cost) in `orgs/{org}/scans`, both readable only by the app creator; the functions leave them out of
   their answers for everyone else. Older checks had them inside; the Deploy workflow moves them out.
   **The AI test is theirs only too** (product owner, 2026-12-28; Test log, "Open the AI test"): the agents, the pairs
   of photos, the marks and every agent's answers (`lab`, `labAgents`, `labTests`, `labRuns`; photos under `lab/` in
   storage) are read by the app creator as themselves only, and written by the server only (`aiTest`). It belongs to no
   company and changes nothing for one. Its photos stay until the app creator deletes them.
2. **Fleet owner** (member role `owner`; `admin` is its old name). Owns one or more companies (DSPs).
   Sees all stations of their company. Adds and removes stations, fleet managers, drivers and vans; moves people
   and vans between stations; can review damage at any station. Turns dashboard photos on or
   off and sets how often licences are checked. **The only role that sees what vans cost** (lease, purchase price,
   insurance); running costs on receipts (fuel, washes, parts) are seen by the station's managers too, since they
   allow or refuse them, and so are the costs in a van's service history (product owner, 2026-11-20).
   **Adds the whole fleet from a file** (product owner, 2026-11-20; FLEET_DATA.md): to any station, with costs, and
   creates a station the file names that doesn't exist yet.
3. **Fleet manager** (role `manager`). Same powers as the owner, limited to their station (operating area) and
   its drivers: adds, edits and removes vans there (also the whole fleet from a file, to their own station, without
   costs and without new stations), approves (or rejects) drivers who signed up for it with the
   company's driver link, and removes drivers there. Cannot add stations or
   managers. **Has the final word on damage**: approves or rejects every spot the AI found, adds damage it
   missed, finishes the review. Approved damage goes on the van's damage record. **A finished review is locked**
   (product owner, 2026-11-26): nothing in it changes until someone presses "Change the review", which sets it back
   to waiting and is recorded on the check with who and when (`reopens`; the rules take no other change of a
   reviewed check), so the van's damage record only changes through such a reopening. **Allows or refuses a refuel or
   wash when the fuel card isn't the van's** (never their own), and buys parts for their station's vans.
4. **Driver** (role `driver`). Scans: sees **only the van they have** (product owner, 2026-11-26: "Hide it"; blind
   test, cause 3a), its walk-arounds and damage checks, and the walk-arounds and checks of their own photos. The
   station's other vans and other drivers' walk-arounds and checks are not theirs to read, in the rules
   (`vehicles`: `assignedTo.driverId`; `walkarounds`: `createdBy` or their van; `checks`: `walkBy`, `createdBy` or
   their van) and so not by link either. Does walk-arounds of their van, runs the AI damage
   check and takes close-ups at the van, then sends the check to the manager. **Only on their own photos**
   (product owner, 2026-11-26): only the driver who took a walk-around's photos, or a fleet manager or owner of its
   station, starts a damage check on it, adds close-ups or sends it (`needPhotoTaker`); the server refuses anyone else. Damage from a check is
   recorded as found by the driver who took the photos (the check's `walkBy`), also when a manager ran it. Where the station allows it, picks
   up and drops off vans themselves (see below). Where the owner turned dashboard photos on, photographs the
   dashboard at the start and end of each tour. Refuels and washes the van they have (dashboard photo, the
   van's fuel card checked from a photo, the receipt) **while they have a van** (product owner, 2026-11-26: drivers
   without one see no Refuel or Wash and the server refuses them), and one at a time: not while one waits for a
   fleet manager's answer. Reads their own record, tours, incidents and refuels. Cannot
   change vans, people, records or reviews, cannot buy parts, and cannot allow their own refuel.

## How it is built

- A company has stations (`orgs/{org}/stations`). Every van, walk-around and damage check has a `stationId`.
- Membership is `orgs/{org}/members/{uid}` with `role` and `stationIds`. People can belong to several companies
  (`users/{uid}.orgIds`).
- Managers only query their stations: `where('stationId', 'in', stationIds)`. Drivers query what is theirs: the van
  they have (`assignedTo.driverId`), the walk-arounds they took (`createdBy`), the checks of their photos (`walkBy`, or
  `createdBy` for checks before 26 Nov 2026), and their own records. Owners and the app creator read everything.
- Damage checks are written by the server. From the app, only owners and managers of the station can write the
  `review` and `status` of a check.
- **Joining is by link only** (product owner, 2026-11-05: drivers sign up with one company link and are approved).
  - **Drivers: the company's driver link.** Each company has one link for all its drivers. They open it, pick their
    station from the company's stations, give their first and last name, email and password, and create their
    account (product owner, 2026-11-24: no mobile number or Transporter ID; the approver sees name and email; the
    email field suggests the same email as in their Amazon app, with a safe password of their own). A driver who
    has an account signs in on the link, with "Forgot your password?" there. That makes a **request**, not a member: until an owner or a fleet manager of the station they
    picked approves it, they aren't in the company and see nothing of it (no vans, people or history). Owners
    decide for every station, managers for their own; drivers never. A rejected person can ask again after 24
    hours; a request nobody decides expires after 14 days; the person can take it back. When a request ends
    without joining (rejected, taken back, expired) only the name stays on it; a request still waiting is deleted
    with the person's account. (The approver is told when someone in the company already has the same Transporter
    ID: only for requests from older app versions, which still sent one.) **Every company has its link from the
    start** (made with the company; Deploy gave one to the companies made before). Owners and managers see and share
    it on People, and **both make a new link** (product owner, 2026-11-26): the screen says first that the old one
    stops at once for every station, and the company's other owners and managers get a notification saying who made
    it (for a link that leaked or was shared with someone who left). Made and used by Cloud Functions
    (`driverLink`, `peekInvite`, `requestToJoin`, `decideJoinRequest`, `withdrawJoinRequest`); the requests are
    `orgs/{org}/joinRequests/{uid}` and the current link `orgs/{org}/links/drivers`, both server-written; the
    tokens are in `companyLinks` (server only). Owners and the station's managers get a notification for each new
    request; the driver for the decision. The driver also gets a welcome email for each new request (in the language
    of the sign-up page: the company, the station, waiting for approval, where to get the app), and the page offers
    the App Store on an iPhone, the Android app on Android, both on a computer. **An account that came in through a
    driver link** (`users/{uid}.signedUpAs = 'driver'`, server-only) **never sees "Create a company"**: not on the
    company screen, on `/start` or in Account (product owner, 2026-11-24: a driver was offered it). Drivers in a
    company see only "Join another company" in Account. This is in the screens; the server doesn't refuse a company
    to such an account.
  - **Fleet managers: one-time invite links.** Owners make them. One link is for one person, works once, and
    expires 24 hours after it was made. Several can be made at once. The link opens the join page, which asks for
    the person's details (name, mobile), creates their account, then shows how to put the app on the home screen.
    Made and used by Cloud Functions (`createInvite`, `peekInvite`, `acceptInvite`); the app can only list and
    cancel them. (The server still accepts one-time links for drivers, which the app no longer offers: the tests
    use them, and approving a sign-up gives the same access.)
- **New companies** are made by the server (`createCompany`): the person becomes its fleet owner, with a first
  station. Only the server writes `billing` and the accepted `terms` (the AGB and AVV version, `TERMS_VERSION` in
  `functions/src/billing.ts` and `src/lib/billing.ts`, now `2026-11-20`: the price list of 12 November 2026 and the photo rules of 20 November 2026); owners can't change them, nor when the
  company was made. One account creates up to 3 companies (demo companies don't count); the app creator is told about
  each new one. Companies made before 1 November 2026 were set up by hand: no trial, no limits.
- **Payments (Stripe, on the web only; the store apps sell nothing).** Product owner, 2026-11-05: everyone adds a
  card at sign-up, in one step, also with a free trial or a custom offer, "to verify your company and keep out fake
  accounts"; nothing is charged before the trial ends.
  - Sign-up is one page in the web app (`/start`, `components/plansetup.tsx`): account, plan, monthly or yearly, the
    company's billing address and card (Stripe's own fields), the AGB and AVV, and one button (a VAT ID on request;
    the first station is "Main station"; the add-on is offered at the van limit). The website has no request form
    (product owner, 2026-11-08: as little friction as possible): every "Start" button opens this page. Before the
    button it says what is charged when (AGB § 2); the button says it too ("Start free, paid from {date}").
  - Plans go by vans only; drivers and stations are unlimited (product owner, 2026-11-12). Regular prices a month:
    Basic €100 up to 50 vans, Pro €300 up to 150, Business €800 up to 400, Ultimate €2,000 up to 1,000 (€2 a van on
    a full plan); more than 1,000 vans by a sign-up link. **Early bird:** every company that signs up before 1 April
    2027 (German time; `EARLY_BIRD_END`) pays 60 % less, €40 / €120 / €320 / €800 (€0.80 a van on a full plan), for
    as long as its plan runs, also after a change of plan; a company that cancels and comes back later pays the
    regular price. The early-bird prices are their own prices in Stripe, and a sign-up link's discount comes off them.
    The website counts down to that moment and then shows the regular prices by itself; the price list in the terms
    (AGB, Anlage 1) says the same. The add-on of 15 more vans for €10 a month (€120 a year) on Basic and Pro, once
    (no early-bird price); beyond that, the next plan. Premium (unlimited vans, €200) was sold until 12 November
    2026: a company on it keeps it until it changes plan, nobody can choose it any more. Prices plus VAT. Yearly =
    12 months, paid at sign-up with no trial; the launch offer (30 % off the plan in the first year, the app
    creator's switch in the Account tab) is not given on top of the early-bird price. Yearly plans are offered only while
    the app creator turns them on (Account tab; off at first, product owner 2026-11-10: pilots first, a yearly plan
    is invoiced at sign-up). Monthly plans: 30 days free.
  - The van limit: the server counts the vans in use (`fleetSize`, not retired ones) and the rules refuse another van
    once `billing.vans` is reached; the owner takes the add-on or a bigger plan under Account, Plan and billing.
    Plan changes: bigger now (the rest of the period charged), smaller now (credited on the next invoice), never
    below the vans in use; yearly to monthly by email.
  - **Who pays:** only the fleet owner adds the card, changes the plan and opens Stripe's page for the card, billing
    address, VAT ID, invoices and cancelling (to the end of the period paid for). Managers and drivers never see prices.
  - **Without an active plan** (no card yet, a trial without a card that ran out, cancelled, not paid, paused) the
    company's calls to the server are refused and the app shows the owner the plan and card step instead of the tabs;
    managers and drivers hear that the owner adds it. A plan that ended leaves 30 days to look at and export the
    data first. `past_due` still works while Stripe tries the card again. The app creator is never stopped.
  - **Sign-up links:** the app creator makes them for one DSP (Account tab): free days, a discount in % or € for some
    months or for good, a fixed plan or interval, how many sign-ups, until when. Link: `/start?offer=CODE`.
  - With Stripe's **test keys** only companies that signed up on `/start` are on Stripe; sign-up without a card keeps
    working for everyone else until the live keys are in.
- **AI allowance during the trial** (and in demo companies): 20 damage checks and 100 other photo readings (type
  scans, documents) a day per company, German time, counted on the server (`orgs/{org}/aiDaily/{day}`, server
  only). Dashboard photos and the refuel steps are never held back, so no driver is stuck at a tour or the pump.
  The app creator isn't counted.
- **One exception, for testing:** the app creator's own test driver account (Actions > Test driver account) is added
  as a driver to a station of a company the creator owns, without a link, so the creator can see the app exactly as a
  driver does. It never adds anyone else, and it never prints a password (set it with "Forgot your password?").

## Vans, drivers and history (permanent: do not change)

These rules were set by the product owner and must stay as they are. A change that would break one of them needs
the product owner's explicit decision first.

- **A van has at most one driver at a time, and a driver has at most one van.** Vans go to drivers (or fleet
  managers) of the van's station. Fleet owners don't hold vans. (One exception, decided by the product owner on
  2026-11-11: the app creator's own sign-in can be given a van to try the app, see "View as". It is an ordinary
  assignment in the same history, and they too have one van at a time.)
- **Every assignment is a record** in `orgs/{org}/assignments`: van, driver, station, `start`, `end` (null while it
  lasts), who started and who ended it, why it ended (`endReason`), and the pick-up and drop-off photos
  (`startWalkId`, `endWalkId`) when the driver picked the van up themselves.
- **History is permanent.** Assignments are written only by Cloud Functions, never by the app, and never edited
  or deleted; the only changes are closing an open one, while it's open its km (`kmStart`, `kmEnd`) from each
  dashboard photo, and its station when the owner moves the van (below). They are the history of every van (which
  drivers it had) and of every driver (which vans they had, and from what km to what km).
- **A van moves with all its records** (product owner, 2026-12-01). When the owner moves a van to another station
  (`moveVan`), every record of it goes to the new station: handovers, damage checks and walk-arounds (with their
  photos and videos), the damage log and comments, tours and dashboard readings, refuels, washes and parts, km
  corrections, incidents, checks for drivers, services and appointments, contract and costs
  (functions/src/vanmove.ts). The new station's managers then see the van's whole history, including the names of
  the drivers who had it at the old station; the old station's managers no longer see the van or its records; the
  owner sees everything. Nothing is deleted: the only change to a record is its station. The move itself is kept in
  the van's history (`vanMoves`: from, to, who, when; server only, owners and the van's station's managers, never
  drivers), and goes with the van on its next move. Vans moved before had their records moved once by Deploy
  (`functions/scripts/van-records.cjs`). Drivers see nothing new: their own records stay theirs wherever they are.
- **Nothing that belongs to the history is deleted.** Vans are retired, never deleted (`retireVan`; they can be
  brought back). Walk-arounds, damage checks and companies can't be deleted from the app. Removing a person
  (`removePerson`) ends their assignment and frees the van; their history, walk-arounds and checks stay.
- **Photos and videos are deleted once a month; the records stay for good** (decided by the product owner,
  2026-10-31). On the 15th of each month (German time) the files of the month before are deleted: walk-arounds,
  checks, videos, dashboards, receipts, checks for drivers and van-type scans. That is a 15-day buffer after the
  month has ended, so a file is kept 15 to 45 days. The first run is on 15 December 2026.
  - **Never while the van is still with the driver who had it.** Every file of a van taken while an assignment of
    it is open, and its pick-up proof, stays until the van is given back; then the end of the assignment counts as
    the file's date, so the files go on the 15th of the month after the van was given back. Only finished
    handovers are deleted.
  - **Damage is kept 90 days** from when it was taken, then goes at the next run: the photos of a check where the
    manager approved damage, the walk-around it was found in and the one before it (`damageLogFor`), and
    walk-around photos or videos an owner or the station's manager marked as damage (`markDamage`, until they're
    deleted; they can take the mark off).
  - **Each van's newest walk-around keeps its photos** until a newer one is taken (product owner, 2026-11-20), so the
    automatic damage comparison always has something to compare the next walk-around with, also for a van that
    stood still over the 15th: the newest photo of every frame, from the van's newest walk-around taken with the
    camera and any newer ones that skipped frames (`newestWalks` in functions/src/media.ts). Not for retired vans.
  - The job `cleanMediaDaily` runs every night but deletes photos and videos only on the 15th (or the next night if
    that run failed); functions/src/media.ts. Records whose files went get `mediaDeletedAt`, and the app shows
    "deleted on …" only from it. Demo companies keep their drawings. Only the server writes `keepMark`,
    `keepDamage`, `keepUntil` and `mediaDeletedAt` (the rules refuse them).
- **People delete their own account** (`deleteAccount`, Account tab and the "Your company" screen; the App Store
  and Google Play require it). Decided by the product owner: the login, the profile (`users/{uid}`, the
  membership with name, phone and Transporter ID) and the phone notifications go; the company keeps its records
  with their name (assignments, walk-arounds, checks, refuels, the driver record). Their open assignment ends as
  "account deleted" and the van is free. They enter their password again first (the server wants a sign-in from
  the last 10 minutes). The only fleet owner of a company with other people in it makes someone else owner first;
  an owner who is the company's only member closes it with the account (everything in it is deleted), and a demo
  company goes with the account of whoever made it. The app creator's account isn't deleted from the app.
- **Who changes it, all on the server:** owners and managers of the station give a van to someone or make it
  free (`assignVan`); retire or bring back a van (`retireVan`). Only owners move vans between stations
  (`moveVan`) and change people's roles and stations (`changePerson`); both end assignments that no longer fit.
  Owners remove anyone, managers remove drivers of their station (`removePerson`).
- **Who sees it:** owners see all history; managers the history of their stations' vans (a moved van's included);
  drivers only their own assignments (the van they have and the vans they had), never other drivers' history.
- **Drivers never see another driver's name** (product owner, 2026-11-20, after the blind tester found names on a
  driver's van page). Not on the vans of their station (who has it, who took the last dashboard photo, who did a
  check for drivers), not on the station's damage checks and walk-arounds, not on their own records where another
  driver did something (who took over their van, who ended their tour with the next photo, whose van they refuelled,
  who else had a van in a damage window). Those records keep only the account id; drivers see "You" for their own
  and "Another driver" (or nothing) for anyone else. The names are kept apart in `orgs/{org}/names/{uid}`, written
  only by the server (from the people, and kept for people who left), read by owners and managers (who already list
  the company's people) and by each person for their own name. The names of the station's managers and owners on a
  driver's own things stay (who gave them the van, who allowed or refused a refuel, who approved a damage).
  Enforced in the rules (`names`), the functions (nothing a driver reads gets another driver's name; `readDashboard`
  gives drivers `endsOther`, not the name) and the screens (`src/lib/names.ts`: `useHolder`, `useWhoDid`,
  `useNameOf`). Data written before was moved once per company by Deploy (`functions/scripts/driver-names.cjs`).
- **Fleet shows free and assigned vans:** owners and managers see which vans are free, which have a driver and
  who, and the retired ones. Drivers see the van they have.

### Drivers pick up and drop off vans themselves (per station)

For DSPs that assign vans in Amazon's tools and just tell drivers which van to take.

- **Off by default.** The owner (any station) or a fleet manager (their station) switches it on under People
  (`setSelfAssign`, which records who changed it and when). Where it's off, only staff hand out vans.
- **By the number plate** (product owner, 2026-11-26; blind test, cause 3a: a driver who forgot to drop off, then
  the van was given to someone else). Drivers don't see the station's vans: "Pick up a van" takes a photo of the
  plate or the plate typed, and the server finds the van at their station (`vanByPlate`). The pick-up sends that plate
  and the server needs it to be the van's exactly (`pickUpVan`). **No plate, no pick-up by a driver**: a van without
  one is given out by its fleet manager or owner. The pick-up photos must show that plate (the AI reads the front and
  rear photos): another plate is refused, naming both; unreadable goes through, marked `plateUnread` on the
  assignment, and the station's managers are notified.
- **A missed drop-off doesn't stop the next driver** (product owner, 2026-12-28). A van another driver still has is
  picked up on the plate page without a question: the page says "The last driver didn't drop it off. Your fleet manager
  will be told." and the pick-up sends `takeOver` with the handover it saw. Photos only, the server refuses a video
  (the automatic comparison needs photos). Their assignment ends as taken over and counts as their missed drop-off
  (Review "Follow up" until "Done", and Data), although its proof is the next driver's pick-up photos. They get a
  notification without the new driver's name, and the managers are told who didn't drop it off and who picked it up.
  A van another driver got only **after** the photos were taken is refused with "Another driver has this van now. Take
  it over?" (`already-exists`, with that handover) until the driver says so (`takeOver`) on the stopped upload.
- **What the screen showed** (`expect`): giving out a van (`assignVan`), retiring or moving it, removing a person or
  changing their station, and a pick-up send the handover the screen showed, and the server refuses when it changed
  (`needSameHandover`; tests/permissions.mjs `HANDOVER`). A give or make-free from an out-of-date screen asks instead,
  naming who has the van now ("Ali has this van now. Give it to Ben anyway?"; the owner or manager doing it sees the
  name, as always): nothing changes until they say "Give it anyway", which ends that handover as reassigned, and that
  driver gets a notification ("… isn't yours any more", with the name of the owner or manager who did it). Cancel
  changes nothing (blind test, 26 Nov 2026, cause 3b).
- **Pick up and drop off need proof: the photos or a video.** Either every photo of the van's walk-around, taken
  with the camera by that driver, none skipped, uploaded in the last two hours, of that van, used for one handover
  only (marked `handover` on the walk-around by the server); **or one video** walking around the van, recorded by
  that driver, 8 seconds to 5 minutes long, recorded and uploaded in the last two hours, used once. The server
  checks it (`pickUpVan`, `dropOffVan`) before anything changes. A drop-off always needs one of the two.
- **One exception, for testing** (product owner, 2026-12-30): in a demo company, while the app creator has "Test
  photos" switched on, walk-around, dashboard and close-up photos may also be chosen from the phone or computer; since
  2 January 2027 also the photo of a number plate at a pick-up, of a fuel card, of a receipt, of parts and of a check
  for drivers. They're marked "Chosen photos" and count like camera photos, as handover proof and in the automatic
  comparison. (No record shows a plate's photo, so that one has no mark.)
  The switch starts off, exists only in demo companies and only the app creator turns it. Anywhere else the server
  refuses photos marked as chosen.
- **The drop-off is done the way of the pick-up** (product owner, 2026-12-23): a driver drops off only once the
  pick-up has photos or a video, then photos after photos and a video after a video (`needSameWay` in `dropOffVan`).
  The server notes the way on the van the driver reads (`assignedTo.pickup`), also when staff add the pick-up proof
  later (drivers don't read those). A handover that never asked for a pick-up (older ones) takes either. Vans given out
  before the note existed get it once from Deploy (`functions/scripts/pickup-way.cjs`).
- **What a driver sees** (product owner, 2026-12-23): photos are offered first, the video behind "More options". No
  "Drop off" before the pick-up. Their van page has no "Start scanning", damage checks or walk-around list; the
  station's staff keep them, and drivers still have "Start scanning" on the Vans tab.
- **Any change made without a connection** (giving a van, retiring it, roles, records...) waits on that person's phone
  and goes through when it can, under their name, at that time, with the same checks as always (a refusal shows with
  its reason). Giving or taking back a van that way is refused if someone else changed who has it meanwhile.
- **Without a connection** the photos or video wait on the driver's phone and go up by themselves (src/lib/outbox.ts);
  the handover is recorded when the server gets it, at that time, and the two-hour limits still apply: from the
  upload, and from when the photos were taken or the video recorded (a phone offline for longer has to take them
  again; the proof shows the van as it is at the handover). A repeat of a step that already went through (the phone lost
  the answer) is answered as done for the same person, van and proof; never for anyone else's.
- **Videos:** recorded in the app on phones (720p H.264, no sound; the browser's camera in the web app), uploaded
  to `videos/{uploader}/{id}/original.*` in Storage (only into your own folder); the server writes the video record
  (`orgs/{org}/videos`) and makes the 720p playback copy (`processVideo`; the app's own recordings are only
  repackaged). Owners
  and the station's managers watch every video of their station's vans; drivers watch their own. Nobody edits or
  deletes the records. Once the playback copy is made, the phone's original (larger, with its location data) is
  deleted.
- **Walk-around videos** (`addVanVideo`): anyone who can scan a van (its station's drivers and managers, owners)
  can film it instead of taking the photos, at any time and whatever the station's pick-up setting. Same checks as
  a handover video. It is kept with the van and notes the driver who had it then; it doesn't pick up or drop off
  anything.
- **A missing video or photos can be added later** (`addHandoverVideo`, `addHandoverPhotos`): by the station's
  owner or managers for any handover of the station, or by the driver for their own. One per end of a handover. It
  points to the handover (the photos' walk-around is marked `handover`); the handover itself doesn't change.
- **A van given by a manager or owner asks the driver for pick-up proof** (any station): the assignment is marked
  `pickupRequested`, the driver is told on their phone (if they turned notifications on) and in the app (a card on
  the Vans tab and the van's page, a badge on the tab), and adds the pick-up video or photos as above. That's the
  normal pick-up, not "added later". A manager who takes a van themselves isn't asked.
- **Phone notifications**: in the web app through the browser (web push; Chrome on Android; on iPhone only from
  the home screen, iOS 16.4 or later), and in the App Store and Google Play app through Expo's push service; not in
  Expo Go. Each person turns them on per phone in the Account tab (`users/{uid}/push/{id}`, only theirs, only real
  push services or an Expo push token). The web key pair is the `WEBPUSH_KEYS` secret, made once by the Deploy
  workflow; the public half is in `config/push`. The store app's keys (Apple, Firebase Cloud Messaging) are kept on
  expo.dev. Sent: a van given to a driver, fuel card and receipt questions to the station's managers, TÜV and service appointment reminders, website
  requests to the app creator.
- **Managers are told when handover proof is missing:** the Review tab lists (and its badge counts) vans given to
  a driver more than 2 hours ago without the pick-up video or photos; and at pick-up-yourself stations, handovers
  of the last 7 days that ended without the driver's drop-off (taken over, or ended by a manager) and vans a driver
  has had for more than 14 hours. This part is in the app only.
- A driver who has a van drops it off before picking up another.
- A van another driver still has (they didn't drop it off) can be picked up by the next driver; their assignment
  ends as "taken over" with the new driver's photos and counts as a missed drop-off.
- Pick-ups and drop-offs are ordinary assignments in the same permanent history, marked as done by the driver.

### Tests that guard these rules

- `tests/rules.test.mjs`: what each role can read and write, including that nobody writes history.
- `tests/history.test.mjs`: the whole flow on the emulators (sign-in, rules, functions, storage): assigning,
  reading history per role, pick-up and drop-off with photos, takeover, retiring, moving and removing, driver
  records and licence checks, tours from dashboard photos, the damage log, refuels with the card check and the
  manager's answer, the service history and the TÜV reminder, moving costs, and the demo logins. Deploy stops if
  either fails.

## Van and driver records (FLEET_DATA.md)

| Record | Owner | Manager (own station) | Driver | Written by |
|---|---|---|---|---|
| Van facts (on the van) | read, write | read, write | read, the van they have | the app |
| Van business record `vehicleDetails` | read, write | read, write | no | the app; odometer also the server |
| Van costs `vehicleCosts` | read, write | **no** | no | the app |
| Driver record `driverRecords/{uid}` | read, write | read, write | their own, read only | the app; licence checks only the server |
| Incidents `incidents` | read, add, correct | read, add, correct | their own, read only | the app; never deleted |
| Tours `tours`, readings `readings` | read | read | their own | the server only |
| Damage log `damageLog` | read | read | the ones they're in | the server only |
| Refuels, washes, parts `purchases` | read | read | their own | the server only; never deleted |
| Service history and the TÜV `services` | read, add, correct | read, add, correct | no | the server only (`service`); never deleted |
| Service appointments `serviceAppointments` | read, book, move, cancel | read, book, move, cancel | no | the server only (`appointment`, `service`); never deleted |
| Checks for drivers `routines` | read, set (any station or all) | read, set (own station) | read | the server only (`routine`) |
| Checks done `routineDone` | read | read | their own | the server only (`routineDone`); never deleted |
| What the AI read from dashboard, card and receipt `buyReads` | no | no | no | the server; app creator reads |
| What the AI read first `dashReads` | no | no | no | the server; app creator reads |
| Documents read from a photo `docReads` (kind, count, cost; no values) | no | no | no | the server; app creator reads |
| Fleet file readings `imports` (the vans as read, a day; to add the whole fleet) | no | no | no | the server only (`readFleetFile`, `addVans`) |

- **The van's facts** (VIN, registration, fuel, tank, size, breakdown and accident numbers) are on the van:
  everyone at its station reads them; owners and the station's managers change them.
- **The business side** (contract, insurance terms, deadlines, odometer, fuel card, notes) is in
  `orgs/{org}/vehicleDetails/{vehicleId}`: only owners and the van's station managers. It carries the van's
  station, which must match the van; `moveVan` moves it with the van. The rules refuse money fields in it.
- **Costs** (monthly rate, purchase price, price per extra km, insurance premium and deductible) are in
  `orgs/{org}/vehicleCosts/{vehicleId}`: owners only (and the app creator; not while viewing as a manager).
  Older records had them in `vehicleDetails`; the Deploy workflow moves them (`functions/scripts/move-costs.cjs`).
- **Driver records** carry the driver's station; `changePerson` moves the record with the driver. Licence checks
  are added only by `recordLicenceCheck` (owners and the driver's station managers, never for themselves) and are
  never changed. Nobody deletes a record.
- **Tours** need the company setting `dashScans` (owner). The driver who has the van (or whose tour on it is still
  open) starts and ends their tours; the station's staff can end a tour a driver left open. `readDashboard` and
  `saveReading` check all of it; the odometer can't go down and big jumps need a confirmation.
- **Filling in from a document photo** (`readDocument`): owners and the managers of the van's or driver's station;
  costs are only read for owners; the photos are deleted after reading; nothing is saved until the person confirms.
- **Refuel, wash and parts** (the `purchase` function, one record per attempt in `orgs/{org}/purchases`, kept
  whether it finished, was refused or was given up). Anyone at the van's station refuels (not electric vans) and
  washes; parts only owners and the station's managers. Each starts with a dashboard photo. Refuel and wash then
  check the van's fuel card (the last digits in `vehicleDetails.fuelCard`) from a photo: the photo is deleted
  straight away and only the last 4 digits are kept. A card that isn't the van's, or none, stops the driver: the
  station's managers (or the owners where there is none) get a notification and allow or refuse it; nobody allows
  their own (owners excepted, and the app creator's sign-in while trying the app: "View as"). Then the receipt; the AI reads it, the person confirms, and the managers get a
  notification with the details and what looks wrong (flags: more litres than the tank had room for, another card
  on the receipt, an old receipt, the wrong fuel, numbers typed over the receipt). Flags never block. Parts need a
  note saying why, and the owners get the notification.
- **Service history and the TÜV** (the `service` function; `orgs/{org}/services`; FLEET_DATA.md): owners (any
  station) and the van's station managers add a service, tyres, brakes, a repair, something else or a TÜV with the
  van's km, the cost and the garage, and correct one; the server keeps what it was before and who changed it, and
  nothing is deleted. Drivers neither see nor add them. The records move with the van (`moveVan`). A month before a
  van's TÜV runs out, its station's managers (or the owners where there is none) get one notification per TÜV date
  (`serviceSweep`; what was sent is in `serviceNags`, server only).
- **Service appointments** (the `appointment` function; `orgs/{org}/serviceAppointments`; FLEET_DATA.md): the same
  people book an appointment at the garage for a van, move it, cancel it, and fill in the service from it (which
  marks it done). Kept for good: a move keeps what it was before, a cancelled one stays as cancelled. Drivers
  neither see nor book them. The reminder (the chosen time before, a day by default) goes to whoever booked it and
  the station's managers (or the owners where there is none) (`appointmentSweep`). They move with the van.
- **The van's latest dashboard** (`vehicles/{id}.dash`: km, fuel or battery, range, warning lights, when and by
  whom) is written only by the server, from tour photos and from the dashboard photo of a finished refuel, wash or
  parts purchase. Everyone at the station sees it on the van and the km in the fleet list (drivers too: they need
  to know about a warning light before they drive). The rules refuse `dash` from the app.
- **Checks for drivers** (the `routine` function; `orgs/{org}/routines`): owners set them for one station or every
  station, managers for their own station: what to check, how often (every time a driver gets the van, once a day,
  every 2 to 6 days, once a week), which vans (all, electric, or chosen ones), and whether a photo is needed. A
  check is due only while someone has the van, and that driver does it (`routineDone`; the station's managers and
  owners may too): fine, or a problem with a note. The server keeps what's due on the van (`todo`) and when each
  was last done (`routines`); the rules refuse both from the app. Reminders, 06:00 to 20:00 German time: the
  driver after an hour, the station's managers (or the owners) after three; a problem goes to them at once.
- Deadlines (vans and drivers), the Review list of warning lights and tours without their photos show to owners
  and managers only: on the van or person, in the fleet list, and in Review.
- **Follow-ups in Review** (missing photos or video, warning lights, problems drivers reported, refuels, washes and
  parts with something to check, km typed lower): owners and the station's fleet managers clear them with "Done", or
  take that back with "Undo" (`orgs/{org}/reviewDone`: who and when; product owner, 28 Dec 2026). The first "Done"
  stays: the one tapped first, also when it arrives later. That only hides
  the item: nothing on the van or driver changes and nothing is deleted. Drivers never see it.

## The automatic damage comparison (product owner, 2026-11-20)

- **After every walk-around taken with the camera** (a pick-up, a drop-off or any other), each photo is compared
  with the newest earlier photo of the same frame of that van: frame 1 of a drop-off with frame 1 of the pick-up
  before it, frame 1 of a pick-up with frame 1 of the drop-off before it. It runs on the server by itself
  (`compareOnWalk`, functions/src/compare.ts); nobody starts it. Photos from the library and video handovers aren't
  compared (a video has no frames: the next photo walk-around is compared with the last photos before it, and the
  damage log names every driver who had the van in between). The van's first walk-around has nothing to compare
  with: it is the start. Chosen test photos in a demo company (see the exception under pick-up and drop-off) are
  compared like camera photos.
- **Haiku looks at every pair, Opus at what Haiku marks or isn't sure about**, with close crops of the spot from the
  full-size photos. Both are told to look only at the van, not at what is around it. The models are fixed (not the
  company's model setting).
- **The AI only suggests; the fleet manager decides** (the rule above). What Opus calls new damage, or can't decide,
  becomes a damage check (`checks/cmp-{walkId}`, `auto: 'compare'`) with the same part of the photo before and after,
  which the owners and the station's managers approve or reject like any other. New damage also sends the station's
  fleet managers a notification (the owners where the station has none). Approved damage goes on the van's record;
  the damage log names who had the van since the photos it was compared with.
- **At a pick-up or drop-off the driver who took the photos hears the result (product owner, 2026-11-22)**, as a
  notification and on the Vans tab (and the van), usually about a minute later: "No new damage on your drop-off (or
  pick-up) photos", or that these are the van's first photos and the starting point for the next comparisons, or
  that the AI found spots that may be new damage. Then the driver takes close-ups of each spot (seeing the before
  and after of that part of the van), and Opus checks them. The check reaches the managers (status "checking" until
  then, "submitted" after) once every spot has a clear answer from its close-ups, when the driver sends it, or by
  itself 30 minutes after it was made (`closeupDue`, `closeupSweep` every 10 minutes), marked as sent without
  close-ups. Close-ups showing damage, or a spot the AI called new damage without close-ups: the managers get the
  notification, and the driver is told "Your fleet manager is reviewing the possible damage." (product owner,
  2026-11-22: possible, as the manager decides). Close-ups showing none: the check still goes to Review for the
  manager to confirm, without a notification, and the driver is told so. Only
  the driver who took the photos, and the station's managers and owners, add close-ups or send the check on
  (`needCloseupTaker`); a driver never approves or rejects damage. Any other walk-around (not a handover) goes
  straight to the managers as before, and nobody else is told.
- **A check started with "Check for damage" goes by itself too (product owner, 2026-12-28).** Not sent within 30
  minutes (`closeupDue`, the same sweep), it reaches the station's managers as it is, its spots without a close-up
  marked not checked. Nobody is notified, as when it is sent by hand. Checks already waiting were given their time
  once, by Deploy (`functions/scripts/check-times.cjs`), except those whose photos are deleted.
- **Who sees what:** owners and the station's managers see on each walk-around how the comparison went (`cmp`,
  written only by the server: running, first, nothing new, spots to review, not compared and why, or didn't finish;
  once the check is reviewed, what the review says instead: product owner, 2026-12-29)
  and can run it again when it failed, or for a walk-around taken before it started (`compareWalk`). Drivers see
  that card only for their own pick-ups and drop-offs (above; since 2026-11-22), never for anyone else's photos; the
  damage checks the comparison makes are records of their station like any other, which drivers see as before
  (account ids only, no names). What the AI said about every
  frame, the time and the cost (`orgs/{org}/compares/{walkId}`) are the app creator's only (the test log).
- **On for every company**; only the app creator switches it off for one (`orgs/{org}.aiCompare = false`, Account
  tab; AGB § 5 (4): offered before it is sold, so it can be limited or ended). During the free trial and in demo
  companies each van gets 2 comparisons a day (`aiDaily`, `compare.{vanId}`); a company without an active plan
  gets none.

## The damage record of a van

- Each van page shows the van in 3D with a numbered dot on every approved damage, and the damage list under it,
  newest first. The dot is placed from where the damage is in the walk-around photo (the frame outline tells
  which part of the van the photo shows); damage a manager added by hand is placed from its panel name (rough,
  shown with a dashed dot). Every vehicle shows as a 3D model (product owner, 2026-12-27): its own, or the one closest
  in size and shape with its name on the picture ("Similar model: …"). The first time anyone adds a type without a
  model of its own, the app creator gets a notification (once per type, `platform/looks`, server only; not for demo
  companies). Mirrors have their own photos and dots.
- **One damage is one record.** The first check that finds it starts it; when a later check finds it again, the
  manager links it in the review ("Same as #N", which the app suggests from the position). Without the link it
  counts as new damage.
- **When:** between the last walk-around of the van without it and the walk-around it was found in.
  **Who:** the drivers who had the van in that time, from the assignment history. That's who had the van, not
  proof; the before and after photos (the same part of the van in both walk-arounds) are the proof.
- **Who sees what:** everyone at the station sees the damage, where it is and the photos. Owners and the
  station's managers also see who had the van and the comments. Drivers only see whether they had the van then.
- **Comments** on a damage: owners and the station's managers write them (`orgs/{org}/damageNotes`); they are
  kept for good, nobody edits or deletes them.

## Km, numbers and closed companies (product owner, 2026-11-26; blind test, cause 2b)

- **A van's km never go down.** 0 and negative km are refused everywhere km are typed or read. A dashboard photo read
  lower than the van's km is typed by the driver instead; typed lower still, the reading is kept as typed, the van
  keeps its km and the station's fleet managers (or the owners) are told both numbers (`kmLower` on the reading, the
  `odometer` flag on a refuel). From the app the odometer only goes up (firestore.rules `kmNotDown`).
- **Owners and the station's fleet managers correct km that are too high**, with a reason (`correctKm`): the old km,
  the new km, who and why are kept for good (`orgs/{org}/kmCorrections`, server only, read by owners and the
  station's managers) and shown under the van's Mileage.
- **Impossible numbers are refused** in the app, the rules and the server (`src/lib/numbers.ts` and
  `functions/src/numbers.ts`, twins): negative money, keys, sizes and weights; a fuel tank, battery or range of 0 or
  less; a model year before 1950 or after next year.
- **A company whose only member deletes their account is closed, not deleted.** Its plan stops at once; its records
  stay; photos and videos follow the usual deletion (without the newest walk-around kept). Nobody can change anything
  in it, the app creator included (`guard`, firestore.rules `notClosed`); only the app creator sees it, marked
  "Closed" in All companies, reopens it (`reopenCompany`) and then makes a one-time owner link (`ownerLink`, 24 hours,
  one person) for its next owner. A demo company still goes with the account of whoever made it.

## Who may call what: the permission table (blind test, 26 Nov 2026, cause 2)

`tests/permissions.mjs` lists every server action (callable) and every collection the app may write, with who may:
the app creator only, anyone about their own account, owners, staff (fleet managers of the station, and owners), or
everyone in the company at their station, and whether a driver may only do it for their own (photos, handover).
`tests/permissions.test.mjs` checks the table against the code (a new action or rule without a line fails), and
`tests/history.test.mjs` ("the permission table") calls every action as each person who must be refused: someone
outside the company, a driver, a fleet manager, the owner, a manager and a driver of the other station, another
driver of the same station. A change to who may do something changes this file, the table and the code together.

## Checklist for every change

- [ ] Which roles see it? Which can change it? Write it down in the PR or commit.
- [ ] Firestore rules (`firestore.rules`) allow exactly that, scoped by company and station.
- [ ] Tests in `tests/rules.test.mjs` prove each role's access, including what must fail.
- [ ] A new server action or app-writable collection has its line in `tests/permissions.mjs`.
- [ ] Cloud Functions check the role and station (`guard`, `needStaff`, `needStation`) before doing anything.
- [ ] Screens hide what a role can't do (`s.role`, `s.staff`, `s.runs(stationId)`), but never rely on hiding.
- [ ] New records that belong to a place carry a `stationId`.
- [ ] Nothing breaks the van and driver history rules above: no deletes of history, vans, walk-arounds or
      checks; assignments only through Cloud Functions; one van per driver and one driver per van.
- [ ] Test mode can show each role: `FLEET_TEST_MODE=1 FLEET_TEST_ROLE=manager|driver`.
