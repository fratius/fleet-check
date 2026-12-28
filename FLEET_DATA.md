# Fleet Check as the fleet's database

Fleet Check is not only for damage. It is also where a delivery company keeps the records of its **vans** and its
**drivers**, so an owner or fleet manager can answer from one place: what is this van, what does it cost, what is
due on it, who drives it, who drove it before, how far and how economically each driver drives, and what happened
with whom.

Rules that apply to every record here (see ROLES.md):

- Every record belongs to a company and a station. Owners see all stations, managers their own, drivers only what
  they need at the van.
- Business data (contracts, insurance terms) is kept apart from what drivers see, and costs apart from what
  managers see; the access rules enforce it. Hiding it on the screen is not enough.
- Vans and people are never deleted; vans are retired, people removed. Their history stays.

## Vans (built)

**A van is called by its number plate** (product owner, 2026-11-02): a DSP runs tens of the same model (Sprinter,
Vito, Transporter), so the plate is what tells them apart. It is the van's name everywhere: the fleet list, the van
page (the plate is its heading), Review, history, the Data tab and Excel, notifications. The plate is required when
a van is added or edited and must not be in the fleet twice; the model is a detail of the van, never its name. An
own name or fleet number is optional and shows small after the plate. Vans saved before without a plate keep their
name until a plate is added (their page asks for it). Records about a van show its current plate (looked up by
`vehicleId`); new records the server writes keep the plate in `vehicleName`. `src/lib/vans.ts` and
`functions/src/vans.ts` hold the rule.

The van page has four parts under the van's status and actions: **Damage**, **Details**, **Drivers** and, for
owners and the station's managers, **Service** (below). Details holds the record, in sections that are each edited
on their own.

### What everyone at the van's station sees

Stored on the van itself (`orgs/{org}/vehicles/{id}`). Owners and the station's managers fill it in.

| Section | Fields |
|---|---|
| Vehicle | VIN (17 characters), first registration, model year, fuel (diesel, electric, petrol, hybrid, gas), fuel tank in litres, battery and range for electric and hybrid vans, power, gearbox, colour, livery (Amazon or plain), number of keys |
| Size and load | height (for car parks and garages), length, gross weight, payload, cargo space, tyre size |
| If something happens | breakdown help number, accident claims number, insurer, policy number (drivers need these at the van) |

The van also says who has it, who took its last dashboard photo and who last did each check for drivers: by
account id only, never the name, since drivers read the van and don't see other drivers' names (ROLES.md). The
names are in `orgs/{org}/names/{uid}` (owners and managers read them; each person their own).

### What only owners and the station's managers see

Stored apart (`orgs/{org}/vehicleDetails/{vehicleId}`), readable and writable only by owners and the managers of
the van's station; the server moves it with the van when the van changes station.

| Section | Fields |
|---|---|
| Mileage | odometer and the day it was read (every dashboard photo updates it) |
| Contract | owned, leased, rented, financed or other; leasing company, landlord or seller; contract number; start and end; kilometres allowed a year; odometer at the start; what's included (maintenance, tyres, insurance, breakdown cover, replacement van); contact; return conditions |
| Insurance | cover (liability only, partial, full), renewal date |
| Deadlines | main inspection (HU, the month on the sticker), yearly safety check for company vehicles (UVV), service by date and by distance, tyre change, vehicle tax |
| Fuel card and notes | the fuel or charging card (provider and last digits only, never the full number or PIN), free notes |

### What only owners see

What a van costs, in `orgs/{org}/vehicleCosts/{vehicleId}`: monthly rate (without VAT), purchase price, price of
each kilometre over the allowance, insurance premium a year and deductible. Managers don't see it; the rules
refuse money in the record managers read. With it the app shows owners the extra cost of driving over the
allowance and what the monthly rate comes to per kilometre.

### What the app does with it

- **Coming up** on the van: every deadline soonest first, with the inspection sticker drawn in that year's colour.
  The insurance renewal and the end of a lease, rental or financing count too.
  - Overdue is red.
  - "Soon" is amber: within 30 days, tyres 21, insurance 45, contract end 90.
  - The service by distance turns amber 2,000 km before.
- **Fleet list**: the most pressing deadline on each van.
- **Review tab**: "Due soon" under "To do": what is overdue or due within a week (counted); what comes later is
  under "Later".
- **Mileage against the allowance**: from the contract start, the odometer at the start and the latest reading,
  the yearly pace and how far over or under the allowance it is (the estimated extra cost for owners).
- The page header shows fuel and height at a glance.

## Service history and the TÜV (built, product owner 2026-11-20)

Each van's **Service** tab, for owners and the managers of the van's station (drivers don't see it: costs are in it).

- **The TÜV** (Hauptuntersuchung, HU) at the top: the sticker drawn in its year's colour, the month it runs out and
  how far away that is. "TÜV done" records it in the history with the result (passed; passed with minor defects;
  failed) and the month on the new sticker, which becomes the van's TÜV date (`vehicleDetails.due.hu`). A failed TÜV
  leaves the date as it is. The date can also be set or changed by hand (the same field as under Details, Deadlines).
- **A reminder a month before the TÜV runs out**: the van's station managers (the owners where the station has
  none) get a phone notification, once per TÜV date, also when the date is entered late or has already passed
  (`serviceSweep`, daily at about 08:00 German time; `serviceNags` remembers what was sent, server only). Retired vans
  and demo companies get none. The TÜV is in Review's "Due soon" from 30 days before, as before.
- **Add service**: four common ones (service and oil change; tyres; brakes; repair) and Other, named by the person.
  The van's km are required; the day (today unless changed), the cost without VAT, the garage and notes go with it.
  A service can set the next service by date and km, tyres the next tyre change: they become the van's deadlines.
- **The history** (`orgs/{org}/services`), newest first, with what it cost this year and in total. Written only by
  the server (`service`), never deleted. A correction (day, km, cost, garage, notes, name, TÜV result) keeps what was
  there before, who changed it and when (`edits`); the entry shows what it said before. It moves with the van to
  another station (`moveVan`). A new entry more than 1,000 km below what the van already had on or before its day
  is refused as a typo (older entries may have fewer km).
- **The van's record follows**: the odometer when the km are higher, the last service (`lastService`, not the TÜV),
  and the next TÜV, service and tyre dates. The newest entry decides the next service (date and km together) and
  the next tyre change, also when its target is sooner than the old one (`dueFrom` remembers which entry set them);
  a TÜV date only moves later. Typing in an old invoice afterwards changes none of them.
- **Data tab, Service**: per van (TÜV, next service, next appointment, last service and its km, entries and cost in
  the period) and every entry (day, van, what, km, cost, TÜV result, garage, notes, by); both in the Excel file.
- **Appointments at the garage** (product owner, 2026-11-23): not every service is done on the spot. "Book an
  appointment" on the Service tab: what for (the four common ones, the TÜV or Other), the day and time (German
  time), the garage, notes, and when to be reminded (1 hour, 3 hours, 1 day (the default), 2 days or a week before,
  or not at all). The reminder goes to whoever booked it and the station's fleet managers (the owners where it has
  none), as a phone notification (`appointmentSweep`, every 15 minutes; none when its time has already passed when
  booking, none for demo companies). Booked ones show on the Service tab and in Review's "Due soon" (the next 7 days,
  and those whose time has come). They can be moved or changed (what it was before is kept with who changed it, and
  the reminder follows the new time) or cancelled (kept as cancelled, with who and why). "Fill in the service" opens
  the service form filled in from it (what, garage, notes; its day once it has come); saving it records the service
  as usual and marks the appointment done, linked both ways (`serviceId`, `appointmentId`). Records:
  `orgs/{org}/serviceAppointments`, written only by the server (`appointment`, and `service` for done), never
  deleted, read by owners and the van's station managers; they move with the van (`moveVan`).
- **Drivers see that a van is booked** (product owner, 2026-11-23, optional per appointment, on unless switched to
  "Only managers and owners"): a card on the van page and a "Garage: …" pill in the fleet list, with what for, when
  and the garage, never the notes. Drivers don't read the appointments: the server keeps the van's next such
  appointment on the van (`vehicles.garageVisit`) after every booking, move, cancel and done; shown until half a
  day after its time.

Not stored: invoice photos (the cost and the garage are typed in). Costs are euros without VAT.

## Filling in from a photo of a document

Most of this is on paper. On a van's Details and a driver's Record, owners and the station's managers photograph a
document (several pages if needed, from the camera or the photo library) and the AI (`readDocument`):

- says what it is: registration certificate (part I or II), lease, rental or financing contract, purchase invoice,
  insurance policy, inspection report (HU/AU), safety check (UVV), service or tyre invoice, vehicle tax notice,
  fuel card; for drivers a driving licence, employment contract or briefing record;
- reads only the details the record keeps, and returns them sorted into the record's sections (a registration
  certificate fills Vehicle, Size and load and the HU deadline; a lease contract fills Contract and, for owners,
  Costs). Millimetres become metres; the payload is worked out from the maximum mass and the mass in running order;
- shows each one ticked when it's new or different, with what's saved now and the words on the document it came
  from. Values the AI isn't sure of are marked. Nothing is saved until the person checks and taps Save.

Limits on purpose:

- Costs are only read when an owner photographs the document; for a manager they aren't even asked for.
- From a driving licence only the classes and the expiry date: never the licence number, date or place of birth or
  address, which aren't in what the AI is asked for. For drivers' documents the AI also says whether the name on it
  matches the person. After a licence photo, the manager can tick "I saw the original licence today" to record the
  licence check.
- The photos are deleted on the server straight after reading; no copy of a licence or contract is kept.
  `docReads` keeps only what kind of document it was, how many details, and the AI's speed and cost (app creator).

## Adding the whole fleet from a file (built, product owner 2026-11-20)

On Add vehicle, "Add the whole fleet at once": owners and fleet managers upload the fleet list they already have,
an Excel file (.xlsx), a CSV, a PDF, or up to 6 photos of a printed list (`readFleetFile`, functions/src/fleetfile.ts).

- Excel and CSV are opened on the server in code, so a list of 1,000 vans is read whole and exactly: the AI only
  sees the first rows and a few values of each column and says which column holds what (plate, own name or fleet
  number, station, make and model, and every field of the van's record). A PDF or photos go to the AI first, which
  copies the list into a table (up to 300 vans per file; longer lists as Excel or CSV).
- The van type (the walk-around frames) comes from the make and model: one AI question per model in the list.
  A model it can't place is left for the person to pick.
- Everything comes back for checking before anything is saved: each van with a tick, its plate and name (both can
  be corrected), the type per model, the station per station name in the file (matched by name or code). Then
  "Add N vans" (`addVans`).
- Product owner's decisions: a van already in the fleet (same plate) only gets the details it doesn't have yet,
  nothing is overwritten; vans aren't given to drivers from a file (a driver column is noted and left out); a
  station the file names that doesn't exist yet is created when an owner keeps "New station: …", a manager's vans
  go to their own station; more new vans than the plan has room for are shown before saving, and the person
  unticks some or takes a bigger plan (the server refuses the whole save otherwise).
- Same limits as a document photo: costs are only read for owners (a manager isn't even asked for them); a fuel
  card number is cut to its last 4 digits; PINs, bank details, drivers' birth dates and addresses aren't read.
- The file is deleted straight after reading. What was read is kept on the server for a day (`imports`, nobody
  reads it from the app), so the save takes exactly that: the phone only sends which vans, their type, station,
  and a corrected plate or name. The reading goes when it's saved, when the same person reads another file, or
  after a day (the nightly clean-up). `docReads` keeps the kind of file, how many vans and the AI's cost.
- Not read: old Excel files (.xls), LibreOffice (.ods) and Word files: the app says to save them as .xlsx, CSV or PDF.

## Drivers (built)

Each person's page has three parts under their details and the van they have now: **Record**, **Tours**, **Vans**.

### The record

`orgs/{org}/driverRecords/{uid}`. Owners and the managers of the driver's station keep it; the driver reads their
own (read only). It carries the driver's station and moves with them.

| Section | Fields | Why |
|---|---|---|
| Licence checks | day, who checked, fine or the problem; the next check is due after the company's interval (3, 6 or 12 months, set by the owner, 6 by default) | The vehicle keeper has to make sure drivers hold a valid licence; regular checks are the usual way, and the dates are the proof. Added only by the server, never changed; nobody checks their own. |
| Driving licence | classes (B, C1, ...), valid until | Who may drive which van; when it runs out. |
| Employment | contract (full-time, part-time, mini-job, student job), start, last working day | Planning, and who may still drive. |
| Briefings | first briefing on the vans, last yearly safety briefing | Proof that a driver was briefed; the yearly one shows as a deadline. |
| Emergency contact | name and phone | After an accident. |
| Notes | free text (not shown to the driver) | |

### Incidents

`orgs/{org}/incidents`: accidents (driver at fault or not), traffic fines (speeding, parking, red light, phone,
other), customer complaints and other incidents, with the day, time, van and what happened. Owners and the
station's managers add and correct them; corrections show who made them; nobody deletes them. The driver reads
their own. When adding one, the app checks the van history: it suggests the van the driver had then and warns if
the history says someone else had it.

### Checks for drivers

- What owners and fleet managers ask drivers to check on their van (oil level, cargo area, plugged in to charge…),
  how often and on which vans. Each check done is kept (`routineDone`): which check, van, who, when, fine or the
  problem they wrote, and the photo where the check asks for one. Never changed or deleted.
- Not kept: anything about the driver beyond who did it and when. A missed check isn't recorded as such; it shows
  in Review while it's due, and the reminders are only notifications.

### Tours from dashboard photos (the owner turns it on)

- The driver photographs the dashboard when a tour starts and when it ends. The AI reads the odometer, the fuel
  gauge (or the battery for electric vans), the range and lit warning lights. The driver checks the numbers,
  corrects them, and at the end says whether they refuelled (litres from the receipt) or charged.
- The server (`readDashboard`, `saveReading`) starts or ends the tour, works out the kilometres, hours and, when it
  can, the fuel or energy used, and updates the van's odometer. The odometer can't go down; a jump of thousands of
  kilometres needs a confirmation.
- Pick-up and drop-off: the tour card is on the van and on the Vans tab. Where drivers keep a van for days, they
  start and end each tour with the photo. A tour of the same driver older than 16 hours is ended by their next
  photo; a tour someone left open is ended by the next driver's start photo (its kilometres are then an estimate,
  without a fuel figure); the station's manager can end it with a photo when the van is back.
- The van's latest dashboard photo (a tour's, or the one at a refuel, wash or parts purchase) is on the van for
  everyone at its station: km, fuel or battery (after a refuel, worked out for the full tank from the litres and
  the tank size), range, warning lights, when and by whom. The fleet list shows the km and, for a week, the warning
  lights. Warning lights from tours also show in Review ("Follow up"). Tours without their start or end photo
  show in Review ("Dashboard photos").
- Each driver's time with a van shows the km from and to (on the van's and the person's history): the start is the
  van's last reading if it's from the 24 hours before the handover, else the driver's first; the end is the latest
  while they had it. Only dashboard photos count, so a driver without any has no km, and the end is their last
  photo, not the handover. Earlier assignments were filled in once from the photos (`functions/scripts/van-dash.cjs`).
- Records: `tours` and `readings` (written only by the server; owners and the station's managers read them, drivers
  their own), `dashReads` (what the AI read before the person confirmed it, with speed and cost: app creator only).
- Facts the numbers need: the tank size (diesel, petrol) or usable battery (electric) on the van.

How far to trust it (also on the screen):

- Kilometres come from the odometer: exact.
- A needle fuel gauge shows about a sixteenth of a tank (5 litres on an 80-litre tank). On one tour that is rough;
  over many tours it evens out. Electric vans show whole percent and are far more exact. Tours under 20 km get no
  fuel figure. Real litres come from the fuel card (later).
- Fuel use depends on route, load, weather and van as much as on the driver. A driver is compared only with the
  other drivers on the same van model, over the same kilometres, from 4 tours on. It shows who to talk to; it
  proves nothing.

### Walk-around photos: outline and photo check

Each walk-around (`orgs/{org}/walkarounds/{id}`) says which frames its photos were lined up with (`overlay: 6`:
drawn from the vehicle's own 3D model where it has one; 5: the same photos, but only the Vito and the Q3 Sportback drawn
from their models; with two close-ups of each mirror and large vans from closer since then; 4: the van's silhouette
from its model, corners taken sideways; 3: the same with every frame upright; 2: the first outlines in perspective; missing on older ones), so a damage spot in an older photo is still placed on
the van with the shapes of its time. Each photo can carry `q`: what the photo check on the phone warned about (too
dark, too bright, glare, blurred) and its three measures (brightness, edge strength, share of pure white). It's kept
when the driver used the photo anyway, and so the limits in `src/lib/quality.ts` can be set from real photos.
Nothing about the person is in it.

### The automatic damage comparison

Each walk-around taken with the camera carries `cmp`, written only by the server: how comparing its photos with the
van's earlier photos went (running, first, limit, done, failed), how many photos were compared, which weren't and
why, how many spots it found and the damage check it made. The check (`checks/cmp-{walkId}`) keeps, per spot, the
same part of the earlier photo (`beforePath`), which walk-around that was (`beforeWalkId`) and when it was taken
(`beforeAt`), and who took the new photos by account id only (`walkBy`). At a pick-up or drop-off it also keeps
the comparison's own answer per spot (`cmp`) apart from the close-ups' (`verdict`), the deadline for the close-ups
(`closeupBy`), who sent it on (`submittedBy`, null when it went by itself) and whether it went by itself (`sentLate`)
without any close-up (`noCloseups`). A check started by hand keeps the same four. `closeupDue/{org}__{checkId}` (server only, deleted when the check is sent)
holds the time it goes to the managers by itself. The app writes `forHandover` on photos taken for a pick-up or
drop-off, so the comparison waits for the server's `handover` mark. What the AI answered for every frame, with
time and cost, is in `orgs/{org}/compares/{walkId}`, read only by the app creator. Nothing about the person is in
the AI's answers.

### The damage log

`orgs/{org}/damageLog/{checkId}`, written by the server from every reviewed check (`logReview`; the Data tab fills
in missing ones with `syncDamageLog`): how many new damages the check found, and the drivers who had the van
between the walk-around before and the one it was found in. That is who had the van, not proof of who caused it.

### Refuels, washes and parts

`orgs/{org}/purchases/{id}`, written only by the server, one per attempt (finished, refused, cancelled or never
finished), never deleted. Kept: the van, who, when, the dashboard photo and what was read from it (odometer, fuel
gauge), the fuel card check (the result, the last 4 digits and the issuer; **never the card photo or the full
number**, since a driver might photograph their own bank card), the manager's answer when the card wasn't the
van's, the receipt photo and what was on it (station, date, items, litres, total, the card's last digits),
photos of parts and why they were needed, the confirmed numbers, which numbers were typed in by hand, and the
flags for the manager. The van's odometer in its record follows the confirmed reading (only ever up). A refuel
during a tour fills in the tour's "did you refuel" answer with the receipt's litres.

Who sees them: owners all, managers their station's (they see the amounts: they allow or refuse them), drivers
their own. Money on receipts is a running cost; the van's fixed costs stay in `vehicleCosts`, owners only.

### Follow-ups cleared in Review (product owner, 28 Dec 2026)

`orgs/{org}/reviewDone/{id}`: when an owner or the station's fleet manager taps "Done" on a follow-up (or "Undo"),
who did it and when, the van, and what the item said (the driver, the warning light, the km typed, the problem or
the refuel's flags). Only they read it; drivers never do. It only hides the item in Review; nothing is deleted. The
first "Done" stays: the one tapped first, also when it arrives later (a phone without a connection).

### The Data tab (owners and managers)

Drivers, tours and vans as tables for 7 days, 30 days, 90 days or this year, per station; sorted by any column,
with totals, and every refuel, wash and parts purchase. Download for Excel makes an .xlsx with the four sheets
(filters on the header row).

- Drivers: tours, days with a van, km, km and hours per tour, l/100 km and kWh/100 km, against the others on the
  same van, vans driven, new damage (and damage while nobody else had the van, per 10,000 km), tours without the
  end photo, handovers without video, accidents (at fault), fines, complaints, licence valid until, next check.
- Tours: driver, start, van, end, hours, km, odometer, fuel or energy used, per 100 km, refuelled, end photo,
  warning lights.
- Vans: plate (the van column), own name, model, fuel, odometer, km in the period, tours, drivers, per 100 km, against the same model (a van
  using more may need the workshop), new damage, warning lights, the next deadline; for owners the monthly rate
  and what it comes to per kilometre.
- Fuel, wash: when, what, van, by, status, litres, total, € per litre, odometer, the fuel card check, what to
  check, where, and why (parts). Totals count only finished ones.
- **Who was driving?** Pick a van, a day and a time: the van history says who had it (for traffic fines and
  complaints that arrive days later).

### On the phone (offline)

So the app opens and works without a connection, each phone keeps a copy of what its signed-in person may read
anyway: their company and role, and the lists the app had loaded (vans, people of their stations, history, records
they may see), plus changes and photos not sent yet. Only that person's copy, only on that phone (the app's own
storage; in the web app the browser's), and deleted when they sign out. Changes not sent yet stay on the phone until
the same person signs in again. Nothing more is read than without it: the rules decide what reaches the phone.

### Sign-up requests (the company's driver link)

A driver who signs up with the company's link leaves a request (`orgs/{org}/joinRequests/{uid}`): name, email, the
station picked, when, who decided, and when the welcome email was sent (`welcomeAt`, `welcomed`). Since 24 November
2026 the page asks for no mobile number or Transporter ID (requests from older app versions may still carry them). Owners and the managers of that station
read it; the person reads their own. Approved: the details move to their membership as with an invite link.
Rejected, taken back or expired after 14 days: phone, email and Transporter ID are removed, the name and dates stay.
A request still waiting is deleted with the person's account.

### Kept out on purpose (GDPR, data minimisation)

- licence numbers, copies of licences or IDs (the licence check keeps the result and date, not the document);
- date of birth;
- home address;
- health data.

Recording how employees drive is employee monitoring. Drivers see their own record, tours and numbers. Before an
owner turns dashboard photos on, the app says to tell the drivers what is recorded and why, and to agree it with
the works council where there is one. A deletion period for the records of people who left is still to be set
(the van history keeps their name).

Drivers never see another driver's name (product owner, 2026-11-20): the records a driver reads keep only account
ids where someone else did something, and the names are kept apart for owners and managers (`orgs/{org}/names`,
ROLES.md). This keeps one driver's activity (who had which van, who refuelled it, who took a photo) out of other
drivers' phones.

## The company's plan (payments, built)

- `orgs/{org}.billing` (everyone in the company reads it, only the server writes it): Stripe's status, the plan, monthly
  or yearly, the add-on, the vans it allows, whether a card is on file, the trial's and the period's end, a planned
  end, the sign-up link used, test mode. `orgs/{org}.fleetSize`: the vans in use, counted by the server.
- `payments/{org}` (server only): the Stripe customer and subscription ids, the sign-up link, when the order email
  went out. `offers/{code}` (the app creator reads them): sign-up links and how often each was used.
  `stripeEvents/{id}` (server only, 30 days): Stripe events already handled. `platform/stripe` (the app creator):
  what Deploy set up in Stripe, no secrets; `config/payments` (public): live, test or off, and the publishable key.
- Card numbers never reach Fratius: they go from Stripe's own fields straight to Stripe. Stripe keeps the company's
  billing name, address, VAT ID, email, the card's brand and last four digits, invoices and payments.

## Later

- **Fuel card import**: the provider's own list of transactions per card, to match against the receipts in the app
  (a fill-up that's on the card statement but not in the app is the one to ask about).
- **Consumption from receipts**: litres refuelled between two odometer readings, per van (more accurate than the
  gauge over a month); the receipts are now recorded, the calculation isn't built yet.
- **Amazon's own driving data**: where a DSP gets safety scores per driver, importing them measures driving
  behaviour directly (fuel use only hints at it).
- **Documents kept on the van** (registration certificate, insurance card) and PDFs: today a document photo only fills in the record and is deleted.
- **Service and repair log** with costs, and the cost per van per month (lease plus repairs plus fuel).
- **Reminders**: deadline notifications to the station's managers, by phone notification or email.
- **Deletion periods** for records of people who left. (Photos and videos already go on the 15th of the month after, never
  while the van is still with its driver, damage after 90 days: ROLES.md.)
