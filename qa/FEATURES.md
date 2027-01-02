# What Fratius must do: the map the blind tester works from

This is what the app must do, written as what a person sees and does. It is the only description of the app the
blind tester gets (qa/TESTER.md): no code, no file names, no database names. It is also the rubric its report is
graded against, so every line has an id the report cites.

- **MUST**: the product owner's rule. Anything that breaks it is a finding.
- **SHOULD**: how it is meant to work. Report it when it doesn't.
- **LIMIT**: a known limit of the app or of the test system. Don't report it.

Where these lines come from: ROLES.md, FLEET_DATA.md and the product owner's decisions up to 20 Nov 2026.

**How this file changes** (checked by the Test workflow, `qa/guard.mjs`): a pull request that changes the app may
**add** lines for what it adds, written as the product owner asked for it. Changing or removing an existing line is
a decision about what the app must do, so it goes in a pull request of its own that changes nothing else.

## 0. The test system

- LIMIT 0.1 The tester uses the **web app** in a phone-sized Chrome against a test copy of the backend. The App Store
  and Google Play apps (their own camera screen, phone notifications, Expo Go) are not covered.
- LIMIT 0.2 **The AI answers are made up** on the test system: van type, damage spots, dashboard, documents, cards and
  receipts get plausible fake answers. Judge the flow around them (what is asked, saved, shown and to whom), never
  whether the AI was right.
- LIMIT 0.3 The camera is Chrome's fake camera (a moving test picture). The app's photo check may call those photos
  dark or blurred; the driver can still use them.
- LIMIT 0.4 No emails and no phone notifications leave the test system. Payments aren't set up there: plan and card
  screens may be missing or say so.
- LIMIT 0.5 Trial and demo companies have a daily AI allowance. When it's used up the app says so: that's correct.
- The tester can switch the browser's connection off and on (qa/TESTER.md, "No signal").

## 1. Who is who, and who sees what

- MUST 1.1 Four roles, from the top: **app creator** (runs Fratius, sees every company), **fleet owner** (one or more
  companies, all their stations), **fleet manager** (one station of one company), **driver** (one station).
- MUST 1.2 Nobody sees anything of a company they don't belong to: its vans, people, history, photos, records,
  numbers. Not through the screens, and not by opening a page's address directly. Only the app creator sees every
  company.
- MUST 1.3 A fleet manager sees only their own station: its vans, its drivers, its walk-arounds and checks, its
  history. Nothing of the company's other stations.
- MUST 1.3a (A1, 22 Nov 2026) A fleet manager sees only the people of their own station: its drivers and their
  details. Another station's driver, opened by address, shows "not found" and none of their data (no name, phone,
  email or Transporter ID).
- MUST 1.3b (A2) A fleet owner still sees everyone in the company.
- MUST 1.3c (A3) A fleet manager still sees the other managers' names where the app shows them, and the call buttons
  at the pump still work, but not other stations' drivers.
- MUST 1.3d (A4) A driver still sees only themselves on the people side.
- MUST 1.4 A driver sees the vans of their station and **only their own** history, tours, refuels, record and
  incidents. Never another driver's history or record.
- MUST 1.4a (3a, 26 Nov 2026; product owner: this replaces "sees the vans of their station" in 1.4) A driver sees
  **only the van they have**, its walk-arounds and damage checks, and the walk-arounds and checks of their own photos.
  The station's other vans, and other drivers' walk-arounds and checks, aren't listed anywhere, and opened by their
  address they show "You don't have this van." or "not available", with none of their data.
- MUST 1.5 A driver can't change vans, people, records or reviews, can't approve anyone or any damage, can't buy
  parts and can't allow their own refuel. Buttons for those aren't shown to a driver, and opening such a page by its
  address doesn't let them do it either.
- MUST 1.6 **What vans cost** (lease or monthly rate, purchase price, insurance premium) is seen by fleet owners only.
  Not managers, not drivers.
- MUST 1.7 Receipt amounts (fuel, wash, parts) are seen by owners and by the managers of that station, not by other
  drivers.
- MUST 1.8 AI speed, AI cost and the Test log tab are the app creator's only. Owners, managers and drivers never see
  AI prices or the Test log.
- MUST 1.9 Only the app creator picks a company's AI model and opens a demo company. Owners don't see either option.
- SHOULD 1.10 Tabs by role: Fleet, Review, People, Data (owners and managers), Test log (app creator), Account.
  Drivers see their vans and Account, not People management or Data.

## 2. Joining a company

- MUST 2.1 Nobody gets into a company without an owner's or a manager's action: a one-time invite they sent, or their
  approval of a sign-up.
- MUST 2.2 **Drivers join with the company's one driver link.** Owners and managers can see and share it (People),
  and both can make a new one (product owner, 26 Nov 2026; see 14.13), and then the old link stops working at once.
- MUST 2.3 Opening the driver link: the driver picks their station from the company's stations, gives first and last
  name (mobile number and Transporter ID optional), and makes an account or uses an existing one. That is a
  **request**: until it's approved they see nothing of the company, only "Waiting for approval".
- MUST 2.4 Owners decide requests for every station; a manager only for their own station; drivers never.
- SHOULD 2.5 The approver sees the name, the email and what else was given, and is warned when someone in the company
  already has the same Transporter ID.
- SHOULD 2.6 A rejected person can ask again after 24 hours, not before. The person can take a waiting request back.
- MUST 2.7 **Fleet managers join with one-time invite links** made by owners: one person, one use, valid 24 hours.
  A link used once doesn't work a second time, for anyone. Up to 20 can be made at once.
- SHOULD 2.8 Opening a manager invite shows who invited you, to which company, role and station, before you join.
- SHOULD 2.9 A new account without a link sees only "I have an invite link" or "Create a company".
- MUST 2.10 (2026-11-24) A driver who signed up with the driver link never sees "Create a company": not while waiting,
  not after being rejected, not in Account once in a company (there only "Join another company").
- MUST 2.11 (2026-11-24) The driver link asks only for the station, first and last name, email and password: no mobile
  number, no Transporter ID. The email field suggests the same email as in the Amazon app; the password field asks
  for a safe password of their own.
- MUST 2.12 (2026-11-24) A driver who already has an account signs in on the driver link; "Forgot your password?" is
  there and sends a reset email. A new account with an email that already has one is told to sign in.
- MUST 2.13 (2026-11-24) After sending the request, "Get Fratius" offers the App Store on an iPhone, the Android app on
  an Android phone, both on a computer. After installing and signing in, the driver sees "Waiting for approval".
- MUST 2.14 (2026-11-24) The driver gets one welcome email per request (company, station, waiting for approval, where
  to get the app), and a notification when a fleet manager or the owner approves them.
- MUST 2.13a (A11, 18 Dec 2026, product owner: the Android app is in Google Play) On an Android phone "Get Fratius"
  is "Android: open Google Play" and opens Fratius in Google Play; "Android" in the welcome email opens it too.
  Nothing is downloaded from fratius.com any more.

## 3. Vans and the permanent history

- MUST 3.1 **One driver per van, one van per driver.** Giving a van to a driver who already has one, or giving a
  van that someone already has, is refused or first ends the other one, with a clear message. Never two at once.
- MUST 3.2 Vans go to drivers (or fleet managers) of the **van's own station**. Owners don't hold vans (the app
  creator's own sign-in is the one exception, see 13.3).
- SHOULD 3.3 Assigning works both ways: from the van ("Give to a driver") and from the person.
- MUST 3.4 **Every handover stays in the history for good**: which drivers a van had, which vans a driver had, when,
  who gave and who ended it, and from what km to what km where dashboard photos exist are all kept on the record. The
  history list shows a short version (product owner, 24 Dec 2026): not who gave the van, and the km driven rather than
  the two readings. Nobody can edit or delete a handover, a walk-around, a damage check or a company from the app.
- MUST 3.5 **Vans are retired, never deleted**, and can be brought back. A retired van keeps its history.
- MUST 3.6 Removing a person ends their handover and frees the van; their name stays on the history, their
  walk-arounds and checks stay.
- MUST 3.7 Only owners move vans between stations and change people's roles and stations. A move ends a handover that
  no longer fits (a driver of station A doesn't keep a van now at station B).
- SHOULD 3.8 Fleet shows which vans are free, which have a driver and who, and the retired ones. Vans are called by
  their **number plate**, never only by their model.
- SHOULD 3.9 The van page shows the km, fuel or battery and range from the latest dashboard photo, warning lights in
  a red box or "No warning lights"; "No km yet" in the fleet list without a photo.
- SHOULD 3.10 Add vehicle offers "Add the whole fleet at once": an owner or fleet manager uploads the fleet list they
  already have (Excel .xlsx, CSV, PDF, or photos of a printed list) and every van in it comes back to be checked
  before anything is saved: a tick per van, its plate and own name (both can be corrected), its type (per model in
  the list) and its station (by the name or code in the file). Nothing is in the fleet until "Add N vans".
- MUST 3.11 Adding from a file never overwrites: a van already in the fleet (same plate) only gets the details it
  doesn't have yet. Vans from a file go to no driver, even when the file names drivers.
- MUST 3.12 From a file, a fleet manager adds vans only to their own station, never with costs, and can't create a
  station; a van with that plate at another station is left alone. An owner can create a station the file names
  ("New station: …"). Drivers can't add vans from a file at all.
- MUST 3.13 More new vans than the plan has room for: the app says so before saving and nothing is added until the
  person unticks some or takes a bigger plan.
- LIMIT 3.14 On the test system the AI's reading of a file is made up (0.2): any CSV or Excel file gets the same
  column layout (A plate, B own name, C station, D make and model, E VIN, F TÜV, G monthly rate, H fuel, I driver),
  and a PDF or photo gets the same two vans. Judge the flow around it.
- SHOULD 3.15 The Fleet page has a search box at the top. The list narrows with every character typed: a van shows
  when what was typed appears in that order, without gaps, in its number plate or its own name or fleet number
  ("314" finds B-DX 3141 and B-DX 1314, not M-AB 413). Spaces, dashes and capitals don't matter. It searches the
  chosen station's vans, retired ones too; the ✕ clears it and the full list comes back.
- SHOULD 3.16 People (owners and fleet managers) has a search box at the top that filters as you type: everyone they
  can see whose name has what was typed in that order ("ana p" finds Ana Pop and Ioana Popescu; accents and capitals
  don't matter), or whose Transporter ID or phone number has it. Drivers come first; ✕ brings back the page.
- MUST 3.17 (3a, 26 Nov 2026) Giving out a van, retiring or moving it, removing a person or moving them to another
  station, and a driver's pick-up are refused when who has the van changed since the screen showed it (someone else
  gave it out or picked it up meanwhile): the app says so, and nothing changes until it's done again from what's
  true now.
- MUST 3.25 (24 Dec 2026, product owner: the history "feels a bit crowded") Each entry of a van's or a person's
  history shows the name, and the km driven (or "Now").
- MUST 3.26 (24 Dec 2026) Then the date once, with start and end time.
- MUST 3.27 (24 Dec 2026) Then "Pick-up" and "Drop-off", each with the time the photos or video were taken. Tapping
  one opens them.
- MUST 3.28 (24 Dec 2026) Another line only when something is unusual: missing photos, taken over, made free by
  someone else, damage found. Owners, managers and drivers see the same list, and drivers never another driver's name.
- MUST 3.29 (24 Dec 2026, product owner) At a station where drivers drop vans off themselves, a finished entry with a
  pick-up but no drop-off says "No drop-off video or photos.", also when a manager made the van free or gave it to
  someone else. That alone adds no "Missing proof" in Review (14.24).

## 4. Drivers pick up and drop off vans themselves

- MUST 4.1 **Off by default**, switched per station (People) by an owner or that station's manager. Where it's off, a
  driver can't pick up or drop off a van themselves.
- MUST 4.2 **Pick-up and drop-off need proof**: the full walk-around photo set (every photo, none skipped, taken with
  the camera) or one video of 8 seconds to 5 minutes. No proof, no handover. The same proof can't be used twice.
  The one exception, for testing (changed 30 Dec 2026, product owner): in a demo company, while the app creator has
  "Test photos" on, the photos may be chosen from the phone or computer instead, and are marked as chosen.
- MUST 4.3 A driver who has a van drops it off before picking up another.
- SHOULD 4.4 (changed 28 Dec 2026, product owner) A van another driver still has can be picked up by the next driver;
  the other driver's handover ends as taken over.
- SHOULD 4.5 A van given by a manager or owner asks the driver for pick-up photos or a video (a card on the driver's
  Vans tab). Managers see in Review when that proof is still missing after 2 hours.
- SHOULD 4.6 A missing video or photos can be added later: by the station's staff for any handover there, by a
  driver only for their own.
- MUST 4.7 (3a, 26 Nov 2026) A driver picks up a van by its **number plate**: "Pick up a van" on the Vans tab, then a
  photo of the plate or the plate typed. The app finds the van at their station, and the pick-up needs that van's plate
  exactly. A plate that isn't the company's says so. A van without a plate can't be picked up by a driver: the fleet
  manager or owner gives it out.
- MUST 4.8 (3a) The pick-up photos must show the van's plate. Photos that show another plate are refused, and the
  message names both plates. When the plate can't be read on them, the pick-up goes through and the station's fleet
  manager gets a notification to check it's the right van.
- MUST 4.9 (3a; changed 28 Dec 2026, product owner) A van another driver still has is picked up on "Pick up a van"
  without a question, with one line: "The last driver didn't drop it off. Your fleet manager will be told." A van
  another driver got after the photos were taken asks "Another driver has this van now. Take it over?" on the stopped
  upload before anything happens. Taken over, the other driver gets a notification (without the new driver's name) and
  the fleet manager is told who didn't drop it off and who picked it up.
- LIMIT 4.10 On the test system the AI's reading of plates is made up: on pick-up photos it always reads the van's own
  plate (so the refusals of 4.8 can't be tried there), and a photo of a plate on "Pick up a van" always reads B-FR 1234.
  Type the plate instead.
- MUST 4.11 (23 Dec 2026, product owner; changed 28 Dec 2026) **Photos first.** Where a driver picks up a van ("Pick
  up a van", the card for a van a manager or owner gave them), the photos are offered first; the video is behind a
  small "More options" button. A driver who was asked for the pick-up isn't offered a video anywhere else first. A van
  its last driver didn't drop off is picked up with photos only, no video.
- MUST 4.12 (23 Dec 2026) **No drop-off before the pick-up.** A driver's van page shows no "Drop off" until the
  pick-up has its photos or video, and the server refuses one.
- MUST 4.13 (23 Dec 2026) **Dropped off the way it was picked up**: photos after photos, a video after a video. The
  other way isn't offered and is refused. A handover that never asked for a pick-up (older ones) takes either.
- MUST 4.14 (23 Dec 2026) **A driver's van page is short**: no "Start scanning", no "Damage checks" or "Check photos
  from your library", no walk-around list. Damage shows on the 3D model and under "Damage". Owners and the station's
  fleet manager keep all of them; drivers still have "Start scanning" on the Vans tab. What a driver may open (1.4a)
  is unchanged.
- MUST 4.15 (24 Dec 2026, product owner) **Who has the van has the drop-off.** A driver whose van has pick-up photos or a
  video on record gets "Drop off" the same way, also when a manager added them, before or after an app update.
- MUST 4.16 (27 Dec 2026, product owner) Once a driver's drop-off (photos or video) has gone through, the van's page
  says "You dropped off …" and offers no "Drop off", without a reload, also while the app's list of vans is behind.
- MUST 4.17 (27 Dec 2026) The Vans tab then no longer shows it as the driver's van.
- MUST 4.18 (27 Dec 2026) Given the same van again by a manager, it shows as the driver's again.
- MUST 4.19 (28 Dec 2026, product owner) **Missed drop-off.** A van its last driver didn't drop off: the next driver
  gets the normal pick-up button on "Pick up a van", with no "Take it over?" question, just one line: "The last driver
  didn't drop it off. Your fleet manager will be told."
- MUST 4.20 (28 Dec 2026) Such a pick-up is with photos only, no video.
- MUST 4.21 (28 Dec 2026) The fleet manager gets a notification titled with the van's plate: "{previous driver} didn't
  drop it off. {new driver} picked it up." The previous driver still gets theirs, without the new driver's name.
- MUST 4.22 (28 Dec 2026) Review lists it under "Follow up" ("No drop-off video or photos.") until "Done", and Data
  counts it against the previous driver ("Handovers without video").

## 5. Walk-around and the AI damage check

- SHOULD 5.1 One "Start scanning" button asks "Scan with photos or a video?". Only the photo walk-around has the AI
  damage check.
- SHOULD 5.2 The camera guides each photo with an outline of the van; after each photo the app warns when it's too
  dark, too bright, has glare or is blurred, and offers a retake. The driver can still keep it (a pick-up must never
  get stuck).
- SHOULD 5.3 The AI check marks spots on the photos; for each spot the driver takes close-ups (straight on, low
  angle), then sends the check to the manager.
- MUST 5.4 **The AI only suggests.** No damage goes on a van's record until a fleet manager or owner approves it.
- MUST 5.5 **Uploads never ask anyone to take a photo or video again.** Photos are kept on the phone first and go up by
  themselves, also after the connection comes back or the app was closed.
- MUST 5.6 **Every walk-around taken with the camera is compared with the van's earlier photos by the AI**, by itself,
  photo by photo (each photo with the newest earlier photo of the same view of that van). Nobody has to start it.
  The van's first walk-around has nothing to compare with, and the walk-around says so; in a demo company the made-up
  walk-arounds don't count, so a van's first real walk-around there is a start too. Photos from the library and
  video handovers aren't compared. Chosen test photos in a demo company (MUST 4.2) are compared like camera photos.
- MUST 5.7 What the comparison finds is only a suggestion: it appears in Review as a damage check for the station's
  fleet managers and owners, with the same part of the van before and after for each spot, and nothing goes on the
  van's record until a fleet manager or owner approves it.
- SHOULD 5.8 On a walk-around, owners and the station's fleet managers see how the comparison went: still running,
  nothing new, spots to review (with the way to the review), or which photos weren't compared and why. If it didn't
  finish they can run it again.
- SHOULD 5.9 Only the app creator switches the automatic comparison on or off for a company (Account tab) and sees
  what it costs (test log). Owners, managers and drivers never see AI cost.
- SHOULD 5.10 A van's newest walk-around keeps its photos until a newer one is taken; that walk-around's page says so
  (in a demo company nothing is deleted, and the page says that instead).
- LIMIT 5.11 During the free trial and in demo companies each van gets 2 comparisons a day; after that a walk-around
  says it wasn't compared. That's correct. On the test system the made-up AI marks a spot on the first photo of a
  compared walk-around.
- MUST 5.12 **After a pick-up or drop-off with photos, the driver who took them gets the AI result** as a
  notification and on their Vans tab, usually about a minute later.
- MUST 5.13 When nothing new is found, that driver is told "No new damage on your drop-off photos" (or "pick-up
  photos").
- MUST 5.14 For the van's first photos, that driver is told they're the starting point for the next comparisons.
- MUST 5.15 When the AI finds possible new damage, that driver is asked to take close-ups of each spot, seeing the
  before and after of that part of the van.
- MUST 5.16 When the close-ups show damage, that driver is told "Your fleet manager is reviewing the possible
  damage", and the station's fleet managers (the owners where the station has none) get the check and a notification.
- MUST 5.17 When the close-ups show no damage, the check still goes to Review for the manager to confirm, without a
  notification, and the driver is told the close-ups show no damage and the manager confirms it.
- MUST 5.18 When nobody takes close-ups within 30 minutes, the check goes to the manager without them, marked as
  such, and the driver is told.
- MUST 5.19 Only the driver who took the photos, and the station's fleet managers and owners, can add close-ups to
  them. A driver never approves or rejects damage.
- MUST 5.20 Video handovers and library photos aren't compared (chosen test photos are, MUST 4.2); any other
  walk-around (not a pick-up or drop-off) goes straight to the manager, and its driver isn't asked for anything.
  Drivers never see another driver's name.
- LIMIT 5.21 On the test system the made-up AI says every close-up shows damage, unless the van's name has the word
  SPOTLESS in it. That's correct.
- LIMIT 5.22 On the test system the made-up comparison finds nothing new when the van's number plate has the word
  QUIET in it, for example "QUIET 1" (owners and managers can add such a van). The van's name doesn't count. That's
  correct.
- MUST 5.23 (2026-11-26) Leaving the camera with photos that aren't sent asks first: the top Close button, Discard, the
  phone's or browser's back. With every photo taken it offers to pick up, drop off or save them now; otherwise to keep
  taking photos; or to throw them away. Photos are thrown away only when the driver chooses that.
- MUST 5.24 (2026-11-26) Each photo is kept on the phone as soon as it's used. A reload, a closed app or a restarted
  phone part-way through opens the walk-around again where it stopped, with the photos already taken ("Continued where
  you stopped"). For a pick-up or drop-off, photos more than two hours old are left out and taken again.
- MUST 5.25 (2026-11-26) A walk-around, pick-up or drop-off is saved once, whatever happens: a double tap, pressing
  again after a reload, a camera page opened by its link, a bad connection. The van shows one walk-around, one handover
  and one AI check.
- MUST 5.26 (2026-11-26) As soon as it's sent, the camera moves on to the van (or the walk-around), also when the camera
  page was opened by its link or after a reload; the button can't be pressed again.
- MUST 5.27 (2026-11-26) Only the driver who took a walk-around's photos, or a fleet manager or owner of its station,
  can start a damage check on it, add close-ups or send it. Another driver sees the check but gets no buttons, even by
  link, and the server refuses.
- MUST 5.28 (8 Dec 2026, product owner; tester on an Android phone low on storage) Every walk-around photo, pick-ups
  and drop-offs too, is kept as soon as **Use photo** is tapped, also after a retake: the summary shows every photo
  taken, none goes blank, and **Save** keeps them all on the phone.
- MUST 5.29 (8 Dec 2026) **Add vehicle → Identify the type** and a fleet list from photos work with 1 to 3 (list: 6)
  photos from the camera or the gallery, large ones too; the photos stay shown until removed or sent.
- MUST 5.30 (8 Dec 2026) When the phone is almost full, it says so plainly with how much is free ("Your phone is almost
  full (40 MB free). Free up some space, then try again."), at Use photo, when photos are added or identified, and
  at Save; nothing taken is thrown away. A photo that still can't be opened is named by its number, with the phone's
  reason in small print under the message. All of it in every language.
- MUST 5.31 (8 Dec 2026, product owner; tester on an Android phone) A sideways frame (corners, a car's sides), the phone
  held as the screen says: the photo is stored the right way up on Android and iPhone, so the van stands on its wheels
  in the summary, on the walk-around page, in the review and in the damage check; pick-ups and drop-offs too.
- MUST 5.32 (8 Dec 2026) After a photo, the review shows it exactly as the camera did, lined up with the outline.
- MUST 5.33 (8 Dec 2026) Photos stored lying on their side before are turned upright once on the server, with the damage
  spots marked on them; until a van has an upright photo of a frame, the automatic comparison skips that frame.
- MUST 5.34 (23 Dec 2026, product owner) Every walk-around, pick-up and drop-off also asks for two close-ups of each
  mirror, one right after the other beside that side's cab door: the cover from the front, then the glass from behind
  (on the right side the glass first). The camera shows the mirror's outline and says how far away to stand.
- MUST 5.35 (23 Dec 2026) How many photos: a Mercedes Vito and other mid-size vans 16, cars and compact vans 14, large
  vans 16 (18 when longer than 6.1 m), walk-in and box vans 16. On a large van the camera never asks to stand further
  away than about 2.7 m.
- MUST 5.36 (23 Dec 2026) The outlines of a Mercedes Vito (normal roof) and an Audi Q3 Sportback are drawn from that
  vehicle's own 3D model; every other vehicle has smooth lines in its shape. No outline has wobbles or steps.
- MUST 5.50 (28 Dec 2026, product owner) Every vehicle with its own 3D model gets outlines drawn from that model in the
  camera (and in the list of photos on Add vehicle): they have that vehicle's own shape, and every thin line ends on
  another line or leaves the picture. The Vito and the Q3 Sportback keep theirs. (5.36 had this for those two only.)
- MUST 5.51 (28 Dec 2026, product owner) The camera says for each photo how far away to stand, worked out for that van.
  With these outlines the driver stands closer: about 1.6 m from a Sprinter's front (2.4 m before).
- MUST 5.52 (28 Dec 2026, product owner) The same van from another brand (Peugeot Boxer, MAN TGE) gets the same outlines
  without the lines for lights and grille, because those look different. The front bumper's edge, which ends at the lights,
  goes with them.
- MUST 5.53 (28 Dec 2026, product owner) Vans without their own 3D model, older versions, low roofs and other lengths keep
  the outlines and distances from before (a Sprinter of 2015: 2.4 m from its front).
- MUST 5.54 (28 Dec 2026, product owner) The photos, their order and their names are the same as before. Only a large van
  whose length on record isn't the one its type assumes gets as many as its real length needs (5.35).
- MUST 5.55 (28 Dec 2026, product owner) Damage marked on a photo shows on the same spot of the 3D model. Damage from older
  walk-arounds stays where it was.
- MUST 5.56 (28 Dec 2026, product owner) The outlines are there without a connection, also for a van opened for the first
  time.
- LIMIT 5.57 (28 Dec 2026) Some photos that were upright are now taken sideways (a Transit Custom's cab) or the other way
  round (its mirrors). Until a van has a photo of that frame the same way up, the automatic comparison skips it (5.33).
- LIMIT 5.58 (28 Dec 2026) A Ford Transit of 6.0 m gets the lower of its two high roofs, unless its name says H3.
- LIMIT 5.39 (23 Dec 2026) The outline goes round a wheel arch and a mirror's arm as the real vehicle does; the corner at
  each end of an arch is the vehicle's own. The dip behind the Audi's roof spoiler is bridged on purpose.
- LIMIT 5.40 (23 Dec 2026) The test system's made-up camera counts as a front camera: its live picture is mirrored, the
  photo taken isn't. The rear camera of a phone isn't mirrored.
- LIMIT 5.42 (23 Dec 2026) Seen from straight behind, a Vito's own body hides both its mirrors, so damage on a mirror's
  glass has no dot in "Rear" there. It shows from the mirror's own side, from above, and when the van is turned.
- LIMIT 5.43 (23 Dec 2026) The made-up AI (0.2) names a part and a place in the photo that don't belong together, so its
  dot can sit on the bonnet though it says "front bumper". Damage added by hand sits on the part that was chosen.
- MUST 5.37 (23 Dec 2026) A walk-around kept on the phone from before these photos is finished with the photos it was
  started with; none of its photos is lost.
- MUST 5.38 (23 Dec 2026) Mirror photos are compared by the AI with the earlier photo of the same mirror; the first
  walk-around that has them is their start. What a mirror only reflects isn't damage. All other photos keep their
  names, so they go on being compared with the walk-arounds before.
- MUST 5.41 (23 Dec 2026, blind test) Every thin line of the Vito's and the Q3 Sportback's outlines ends on another line
  or leaves the picture; none stops beside one or turns back in.
- MUST 5.44 (28 Dec 2026) A damage check started with "Check for damage" and not sent within 30 minutes is sent to the
  fleet manager by itself and shows under "Decide" in Review. The app looks every 10 minutes, so it can take up to 40.
- MUST 5.45 (28 Dec 2026) Until then, its page says by when it will be sent.
- MUST 5.46 (28 Dec 2026) A check sent without close-ups says how many spots nobody checked, never that the AI found no
  damage.
- MUST 5.47 (28 Dec 2026) Checks that were already waiting, with their photos still kept, are sent the same way, the
  sample one in demo companies included.
- MUST 5.48 (28 Dec 2026) A check started with "Check for damage" notifies nobody, whether it is sent by hand or by
  itself. The automatic pick-up and drop-off checks work as before.
- MUST 5.50 (28 Dec 2026) Where a check is listed (on the van, on the walk-around), spots nobody has checked with
  close-ups are never counted as "0 damage": it says how many spots are to check, or weren't checked.
- LIMIT 5.49 (28 Dec 2026) On the test system nothing runs on a timer: a check whose 30 minutes are up stays where it
  is. That's correct.
- MUST 5.59 (A1, 29 Dec 2026, product owner) After "Finish review", owners and the station's fleet managers see the
  result and "Reviewed" on the walk-around's comparison card. The result is "1 new damage", "No damage" or "1 already on
  the van". "Possible new damage" and "Review it" are gone.
- MUST 5.60 (A2, 29 Dec 2026) The card's button then says "See the review" and opens the finished check.
- MUST 5.61 (A3, 29 Dec 2026) The check's row further down the walk-around page shows the same. This includes checks
  started by hand, and the driver who took the photos sees it too.
- MUST 5.62 (A4, 29 Dec 2026) The van page's list of walk-arounds shows the same.
- MUST 5.63 (A5, 29 Dec 2026) After "Change the review", all three ask for a review again until it's finished.
- MUST 5.64 (A6, 29 Dec 2026) It also works for old walk-arounds, and without signal.
- MUST 5.65 (A7, 29 Dec 2026) Checks not reviewed yet look as before, and nothing changes in the van's damage record.
- MUST 5.66 (A1, 30 Dec 2026, product owner) **Test photos.** Only the app creator sees the "Test photos" switch
  (Account), only in the demo company, and it starts off.
- MUST 5.67 (A2, 30 Dec 2026) While it's on, the walk-around, dashboard and close-up steps also offer "Choose photo".
- MUST 5.68 (A3, 30 Dec 2026) Chosen photos run the whole flow like camera ones (pick-up, drop-off, AI damage check,
  close-ups, up to the manager approving or rejecting each spot), and are marked "Chosen photos".
- MUST 5.69 (A4, 30 Dec 2026) With it off, or in a real company, there's no "Choose photo" button and the server
  refuses chosen photos.
- MUST 5.70 (A1, 2 Jan 2027, product owner) While "Test photos" is on in the demo company, drivers also get "Choose photo"
  for the number plate at "Pick up a van", the fuel card, the receipt and the photo of a check for drivers.
- MUST 5.71 (A2, 2 Jan 2027) Managers and owners also get it for parts and their receipt.
- MUST 5.72 (A3, 2 Jan 2027) Chosen photos work like camera ones: the plate finds the van, a wrong card stops the pump, and
  the receipt is read.
- MUST 5.73 (A4, 2 Jan 2027) Refuels, washes, parts and checks for drivers with a chosen photo are marked "Chosen photos". No
  record shows the photo of a plate, so that one gets no mark.
- MUST 5.74 (A5, 2 Jan 2027) With it off, or in a real company, there's no button and the server refuses chosen photos.
- MUST 5.75 (A6, 2 Jan 2027) Nothing else changes: the photo of a fuel card is still deleted once it's read, a refused one
  too, and contracts, other papers, Add vehicle and fleet lists let you choose a photo as before.

## 6. Review and the damage record

- MUST 6.1 The fleet manager (or an owner) **has the final word**: approves or rejects every spot, can add damage the
  AI missed, finishes the review. A driver can't.
- SHOULD 6.2 Approved damage shows on the van's damage record (numbered dots on the van, tap for when, who had the
  van, before and after photos). One damage is one record ("Same as #N").
- SHOULD 6.3 Review lists what needs a decision: checks to review, missing handover proof, drivers waiting at the
  pump, warning lights, deadlines due soon, sign-up requests. The tab's badge counts what needs action.
- SHOULD 6.4 Owners and the station's managers can mark a walk-around or video as damage, and take the mark off.
- MUST 6.5 (2026-11-26) Damage from a check is recorded as found by the driver who took the photos.
- MUST 6.6 (2026-11-26) After "Finish review", nothing can change until someone presses "Change the review". The
  reopening is recorded with who and when, and the van's damage record only changes through such a change.
- MUST 6.7 (23 Dec 2026, product owner) The page of a Mercedes Vito (normal roof) or an Audi Q3 Sportback shows its real
  3D model. One finger turns and tilts it, whichever way it's dragged, and the page stays where it is while the finger is
  on the model: it doesn't scroll and never goes back (29 Dec 2026, product owner; before, up and down scrolled the page).
  Front, Left, Rear, Right and Top turn it, two fingers zoom. The numbered damage dots sit where the damage is, also on
  the mirrors, and work as before. Every other vehicle keeps the drawing.
- MUST 6.8 (23 Dec 2026) Without a connection before the model was ever loaded, or on a phone that can't show it, the
  van's page shows the drawing instead, and everything on it works.
- MUST 6.9 (23 Dec 2026, product owner) The 3D model has the van's own number plates, front and rear, where the real
  vehicle has them, with the number saved in the app. Zoomed in, the number is sharp and easy to read. A changed number
  shows on the model at once; a van without a number has no plates on it.
- MUST 6.10 (27 Dec 2026, product owner: "I don't want to see the last version of 3d models.") Every vehicle's page shows
  its new 3D model at once, also while it loads and without a connection. The old drawing of a van is gone everywhere on
  this page, for good, also for a moment. This ends 6.8 and the last sentence of 6.7.
- MUST 6.11 (27 Dec 2026, product owner) Every vehicle that has its own model shows it, long versions in their length,
  with its own number plate front and rear. Own models: Mercedes-Benz Sprinter, eSprinter and Vito; Ford Transit,
  Transit Custom and Transit Connect (from 2024); VW Crafter, Transporter (until 2024, and the new one from 2025),
  ID. Buzz Cargo, Caddy, Amarok and Golf; Fiat Ducato; Renault Master, Trafic and Kangoo; Peugeot Expert; Citroën
  Berlingo; Iveco Daily as a van and with a box; Rivian EDV; Audi Q3 Sportback; Suzuki Ignis.
- MUST 6.12 (27 Dec 2026, product owner) Turning, zooming and the numbered damage dots work on every vehicle as 6.7 says,
  and each dot sits on the model where the damage is. A dot shows only from where its place can be seen, never through the
  vehicle; "Show on the van" turns the vehicle so that it shows.
- MUST 6.13 (27 Dec 2026, product owner) While the model loads, or when it can't (no connection, an old phone), Front,
  Left, Rear, Right and Top still show each side of the vehicle, as a picture, with its dots and its number plate. The
  line under the vehicle says so: "Loading the 3D model…" or "Pictures only: use the buttons to turn the van." With the
  connection back, the model comes by itself, on this vehicle and on the next one.
- SHOULD 6.14 (27 Dec 2026, product owner) The models' files are about 0.8 MB each, a third of what they were.
- MUST 6.15 (27 Dec 2026, product owner) The Fleet list shows a small picture of each vehicle's model, from the left and
  all at the same scale, instead of a line drawing.
- MUST 6.16 (27 Dec 2026, product owner) Any other vehicle shows the model closest in size and shape, with a small label
  on the picture, "Similar model: …". The same van under another maker's name (a Peugeot Boxer), with seats, or of
  another generation, told by its model year or first registration, is such a vehicle too.
- MUST 6.17 (27 Dec 2026, product owner) The app creator gets a notification the first time a type without its own model
  is added, once per type, and nobody else gets it (0.4: not to be seen on the test system).
- LIMIT 6.18 (27 Dec 2026) The models are white (only the Rivian EDV is dark blue, as Amazon's are), without lettering,
  and have a plain disc where the maker's badge is, whatever the real vehicle looks like. That's meant so.
- LIMIT 6.19 (28 Dec 2026) Make and model come from the scan, a photographed document or a fleet list. A van added by hand
  has neither (the form has no field for them), so it shows the similar model for its type.
- LIMIT 6.20 (28 Dec 2026) Damage added by hand is placed from the words typed under "Where", so its place is rough (a
  dashed dot). Only English names of parts are understood: in another language the dot sits in the middle of the left side.
- MUST 6.21 (28 Dec 2026, product owner) **Review** has two tabs, "To do" and "Done". "To do" lists what is open under
  "Decide" (drivers stopped at the pump, damage checks, sign-ups), "Follow up" (missing pick-up or drop-off photos or
  video, warning lights, problems drivers reported, refuels with something to check, km typed lower than the van's) and
  "Due soon", with their number. "Done" lists what was cleared and the damage reviewed.
- MUST 6.22 (28 Dec 2026, product owner) Every item under "Follow up" has "Done", and "Undo" brings it back. Items under
  "Decide" and "Due soon" have none: they go when they're decided or the new date is recorded.
- MUST 6.23 (28 Dec 2026, product owner) "Done" only hides the alert: nothing on the van, the driver or the record it came
  from changes.
- MUST 6.24 (28 Dec 2026, product owner) A cleared item is cleared for the owner and that station's fleet managers, and
  listed under "Done" with who cleared it and when. Drivers never see it. Nothing is deleted.
- MUST 6.25 (28 Dec 2026, product owner) If the same problem happens again, it shows up again.
- MUST 6.26 (28 Dec 2026, product owner) "Done" works without signal and reaches the server later.
- MUST 6.27 (28 Dec 2026, product owner) Drivers' unfinished checks ("Waiting on drivers"), later due dates ("Later") and
  tours without a dashboard photo ("Dashboard photos") are folded away and not counted.
- MUST 6.28 (28 Dec 2026, product owner) A follow-up from 28 Dec 2026 or later stays until "Done", 30 days at most. An
  older one goes as before: a warning light after 3 days, the others after 7.
- MUST 6.29 (28 Dec 2026, blind test) Two people clearing the same item, one of them without a connection: the first
  one's name and time stay.
- MUST 6.30 (28 Dec 2026, blind test) "Undo" is there only while it brings the item back: not once a newer dashboard
  photo or typed km has replaced it, the missing photos or video have been added, or it's more than 30 days old.
- MUST 6.31 (A1, 29 Dec 2026, product owner: "While toggling on the screen where the model is the app should stay in
  place.") With a finger on the 3D model, dragging up, down or slanted only tilts and turns the van. The page doesn't
  scroll.
- MUST 6.32 (A2, 29 Dec 2026, product owner) Dragging left or right on the model only turns the van. It never goes back to
  the page before.
- MUST 6.33 (A3, 29 Dec 2026, product owner) Outside the model, scrolling and swiping back work as before, also a swipe
  from the very edge of the screen.
- MUST 6.34 (A4, 29 Dec 2026, product owner) The damage dots, Front, Left, Rear, Right and Top, and zooming with two fingers
  work as before.
- MUST 6.35 (A5, 29 Dec 2026, product owner) That's the same in the iPhone app, the Android app and the web app.
- LIMIT 6.36 (29 Dec 2026) To scroll past the model, the finger goes above, below or beside it. A computer's mouse wheel
  over the model still scrolls the page. Both are meant so.

## 7. Refuel, wash and parts

- SHOULD 7.1 Refuel and Wash buttons for drivers with a van of their station and for staff; "Buy parts" for owners
  and managers only. No Refuel on electric vans.
- SHOULD 7.2 Refuel: dashboard photo first, then (if the van has a fuel card) a photo of the card, then the receipt.
  The numbers are confirmed at the end.
- MUST 7.3 When the card isn't the van's, the driver sees "Stop. Don't start the pump", can call the station's
  managers, and waits. A manager allows or refuses; **nobody allows their own** (owners may).
- MUST 7.4 Flags (more litres than the tank holds, wrong fuel, another card, coffee on the receipt...) inform the
  manager and **never block** the driver.
- MUST 7.5 Every attempt stays on record: finished, refused, cancelled and never finished. Nothing is deleted.
- MUST 7.6 Fuel card photos are never kept; only the last 4 digits show.
- MUST 7.7 (2026-11-26) Drivers without a van don't see Refuel or Wash, and the server refuses them. A driver opening
  Add vehicle by link sees "not available". No second refuel while one is waiting for the manager.
- MUST 7.8 (2026-11-26) 0 and negative km refused everywhere km is typed or read.
- MUST 7.9 (2026-11-26) If the AI reads a lower km, the driver is asked to type it. If the typed km is also lower, the
  van keeps its km and the manager is flagged with both numbers. Otherwise the km never goes down.
- MUST 7.10 (2026-11-26) An owner or a fleet manager of the station can correct a wrongly high km, with a reason. The
  history shows old km, new km, who and why.
- MUST 7.11 (2026-11-26) Impossible numbers are refused with a clear message, on the server too: negative money, keys,
  litres, tank size; model year before 1950 or after next year.

## 8. Tours from dashboard photos

- SHOULD 8.1 Off until the owner turns dashboard photos on (Account). Then the driver photographs the dashboard at the
  start and end of each tour; the app reads km, fuel or battery, range and warning lights, the driver confirms.
- MUST 8.2 The odometer can't go down; a big jump needs a confirmation.
- SHOULD 8.3 Drivers see their own numbers only.

## 9. Records

- SHOULD 9.1 Van details (registration, contract, insurance, deadlines such as HU and UVV) for owners and the station's
  managers; the facts everyone at the station may see (VIN, fuel, size) on the van.
- MUST 9.2 Costs only for owners (1.6). A manager can't see or save money fields.
- SHOULD 9.3 "Fill in from a document": photos of a document fill the record's fields; **nothing is saved until "Save
  N details"**; every field can be corrected first.
- MUST 9.4 Driver records: licence classes and expiry, licence checks, briefings, emergency contact. Drivers read only
  their own. Nobody records a licence check for themselves. Licence numbers, birth dates and home addresses are not
  stored anywhere.
- MUST 9.5 Incidents (accidents, fines, complaints): managers add and correct them, **nobody deletes them**.
- MUST 9.6 Each van has a **Service** tab next to Damage, Details and Drivers, for fleet owners and the van's station
  managers only. Drivers don't see it; a manager doesn't see the service of another station's vans.
- SHOULD 9.7 "Add service" offers four common ones (Service and oil change, Tyres, Brakes, Repair) and Other, where
  the person types what was done. The van's km are required; the day, the cost without VAT, the garage and notes go
  with it.
- MUST 9.8 **The service history is kept for good**: nothing in it can be deleted. A correction keeps what was there
  before and who corrected it.
- SHOULD 9.9 The Service tab shows the van's TÜV with its date (the month on the sticker). "TÜV done" records it with
  the result and the new sticker's month, which becomes the van's TÜV date; a failed TÜV leaves the date as it is.
  The date can also be changed by hand.
- MUST 9.10 A month before a van's TÜV runs out, the fleet managers of its station (the owners where it has none) get a
  reminder, once per date. The TÜV also shows under "Due soon" in Review from a month before.
- LIMIT 9.11 Phone notifications don't leave the test system (0.4), so the TÜV reminder itself can't be seen there.
- SHOULD 9.12 On the Service tab, owners and the van's station managers **book an appointment** at the garage: what for
  (the four common ones, the TÜV or Other), the day and time, the garage, notes, and when to be reminded (a day
  before unless they choose another time, or no reminder). Booked appointments show on the Service tab and, in the
  next 7 days or once their time has come, under "Due soon" in Review and as the next appointment in the Data tab.
- MUST 9.13 An appointment can be moved or changed (what it was before stays visible with who changed it) or
  cancelled (it stays, as cancelled, with who and why). **Nothing about an appointment is ever deleted.** Drivers
  never see appointments; a manager never sees another station's.
- MUST 9.14 "Fill in the service" on an appointment opens the service form filled in from it (what, garage, notes);
  saving records the service like "Add service" (km required) and marks the appointment done. A done appointment
  can't be moved or cancelled any more.
- MUST 9.15 The reminder goes at the chosen time before the appointment, once, to whoever booked it and the station's
  fleet managers (the owners where it has none); a moved appointment gets its new reminder. Like the TÜV reminder
  (9.11), it can't be seen in the test system; the card says whether a reminder is set or was sent.
- SHOULD 9.16 When booking, the manager chooses whether **drivers see it** (on unless "Only managers and owners" is
  chosen). Then the station's drivers see on the van page and in the fleet list that the van is booked at the garage:
  what for, when and the garage, never the notes; it follows a move and goes away when it's cancelled or done.
- MUST 9.17 (23 Dec 2026, blind test) The incident form suggests a van and says who had it for the time that was entered.
  With no time it says only what holds for the whole day: with two vans that day it suggests none, and it never names
  another driver for a van this driver had for part of that day.
- MUST 9.18 (26 Dec 2026, product owner: design) On a driver's page, managers and owners see each empty part of the
  record (driving licence, employment, briefings, emergency contact, notes) as one row: its name and "Add".
- MUST 9.19 (26 Dec 2026) "Add" opens the part as before, with its explanation above the fields; Save and Cancel as before.
- MUST 9.20 (26 Dec 2026) Filled-in parts, licence checks, "Coming up" and incidents look as they did. Drivers see their
  own record as before: what is filled in, with nothing to add.

## 10. Data tab

- SHOULD 10.1 Owners and managers: Drivers, Tours, Vans and "Fuel, wash" tables for 7 / 30 / 90 days or this year,
  per station, sortable, with a totals row, and "Download for Excel".
- MUST 10.2 A manager's tables hold only their station. Owners alone see € a month and € per km per van.
- SHOULD 10.3 "Who was driving?": van + day + time gives the driver from the history.
- SHOULD 10.4 A **Service** table: per van (TÜV, next and last service, entries and cost in the period) and every
  entry (day, van, what, km, cost, garage, by), sortable, in the Excel file too. A manager's holds only their station.

## 11. Without a connection

- MUST 11.1 **Nothing is done twice because of a bad connection.** A change made offline (giving a van, renaming it,
  an incident, a walk-around) waits on the phone, shows as waiting, and goes through **once** when the connection is
  back. The same action isn't offered again while one is waiting.
- SHOULD 11.2 The app opens without a connection, showing what this phone last saw, with a "No connection" strip.
- MUST 11.3 The "No connection" strip never shows on a working connection.
- SHOULD 11.4 A change that conflicts with one someone else made meanwhile stops with its reason instead of
  overwriting it (for example a van given away offline that someone else gave meanwhile).
- MUST 11.5 (3b, 27 Nov 2026) Giving a van from an out-of-date screen: nothing changes yet, and the manager is asked
  "Ali has this van now. Give it to Ben anyway?" (on the screen when online, or on the stopped item when the give
  waited offline). "Give it anyway" ends Ali's handover, and Ali is told. "Cancel" changes nothing. "Try again" is
  never offered.
- MUST 11.6 (3b) A van given out offline survives a reload or app restart. Back online it goes through exactly once,
  or asks as in 11.5.
- MUST 11.7 (3b) No button offers the same change twice: while a change waits offline, its button is replaced by
  "Waiting to be sent". This covers "Cancel the wash" and every other change.
- MUST 11.8 (3b) The "No connection" strip appears within 10 s of losing the connection. Within 10 s of reconnecting,
  the strip goes and waiting changes are sent.
- MUST 11.9 (3b) No old banners: after a retire, move or remove, nothing still says "X has it now"; after a refused
  waiting change, the van shows who really has it and no "waiting" banner; the van page shows the new state right
  after a review.
- MUST 11.10 (3b) Guard: two browsers at once (give, pick-up, drop-off, take-over, review), plus "offline, reload,
  back online" for each change that can wait. Each ends with the right holder, the right message, and the change done
  once. (Scripted; the tester tries what a browser can.)
- MUST 11.11 (23 Dec 2026, blind test) The same with the web app open in two tabs: a change made without a connection in
  either tab (a van's new name or plate, a review, an incident) shows as waiting, survives loading that tab again, and
  goes through once.
- MUST 11.12 (23 Dec 2026, blind test) The camera page loaded again while its photos wait to be sent shows every photo
  taken and how long it took, never "No photo", and "Try again" works from there.
- MUST 11.13 (23 Dec 2026, blind test) A change made in an app opened without a connection shows on the screen at once (a
  decision in a damage review, a van's new name), and what's saved later is what was tapped.
- MUST 11.14 (23 Dec 2026, blind test) Without a connection no page says there is nothing where it can't know: a van's
  damage and drivers show what the phone last saw, the Data tab says it comes once back online instead of zeros.
- MUST 11.15 (23 Dec 2026, blind test) Changes of the same thing go through in the order they were made, also when the
  page was loaded again or a second tab was used in between. None is refused because a later one overtook it.
- MUST 11.16 (23 Dec 2026, blind test) "No connection" and how many changes wait are said also while something on this
  phone stopped; what stopped has its own line below. Signing out counts only what still goes through by itself.
- MUST 11.17 (23 Dec 2026, blind test) What the server refuses at once with a connection (a service at 0 km) is refused
  at once without one too, where the phone can know it.

## 12. Languages

- SHOULD 12.1 32 languages. The app starts in the browser's language if it has it, else English. Account → Language
  changes it, and the choice follows the person to another phone.
- SHOULD 12.2 Every text of the app is translated. Names, plates, what people typed and what the AI wrote stay as they
  are. German legal names (HU, UVV, Betriebsrat, Fahrzeugschein) stay German in every language.
- SHOULD 12.3 Arabic and Persian: the web app is right to left.
- SHOULD 12.4 Long words (German, Romanian, Hungarian) don't overflow buttons, tabs or tables.
- LIMIT 12.5 The translations are AI-made and haven't been checked by native speakers: report broken sentences,
  placeholders like `{name}` shown as text, or English left in a translated screen; not word choice.
- MUST 12.6 (cause 4, 27 Nov 2026) Arabic and Persian: after signing in, the whole app is on screen and every button
  works, including the language switch. Text reads right to left. This holds at phone width and on a desktop.
- MUST 12.7 (cause 4) Nothing cut off at phone width: search boxes and tab labels in German; the People search box in
  English; the Data tab labels in German and Romanian, at a readable size.
- MUST 12.8 (cause 4) Long names: a long name without spaces wraps on the Review card and everywhere else names are
  shown; a name starting with an emoji still gets a proper initials circle; a first or last name longer than 40
  characters is refused with a message, not cut off without a word.
- MUST 12.9 (cause 4) No English or foreign formats in a translated screen: the waiting-change card is fully German in
  German; "back" is read out in the screen's language by screen readers; dates use each language's own format, never
  a US date like "10/25/2026"; Hungarian has no double full stop; Hindi times don't show English "am/pm"; search finds
  "Yılmaz" whether you type "yilmaz" or "yılmaz", in every search box.
- MUST 12.10 (cause 4) Guard: an automatic layout check opens Fleet, a van, Review, People, Data, Account and the camera
  in all 32 languages at phone width. It fails if the app isn't on screen, anything runs off the edge, or English is
  left on a translated screen. Names, plates, units and fixed terms like VIN or Transporter ID don't count as English.
  (Scripted; the tester checks what a person sees.)

## 13. Account

- MUST 13.1 Everyone deletes their own account (Account tab), after entering the password again. The company keeps
  its records with the person's name. The only owner of a company with other people hands it over first; an owner
  who is the only member closes the company. The app creator can't delete their account in the app.
- SHOULD 13.2 Account shows the version (commit and build time).
- MUST 13.3 **View as** (app creator only): view the open company as a fleet owner, fleet manager or driver of one
  station, and then see and do exactly what that role can, nothing more. Switching back restores everything. What
  they do while viewing is real. The app creator's own sign-in (and nobody else's) can be given a van and allow
  their own stopped refuel as a fleet manager, to try both sides.
- SHOULD 13.4 Signing out with changes still waiting on the phone says so first.
- MUST 13.5 A sign-up link the app creator made with **"Require a credit card" off** lets a new company start its
  free days without a card (web sign-up page: no card fields). Its owner is reminded to add a card before the free
  days end (Account, then Plan and billing; a strip in the last week). Without a card the company stops when they
  end: everyone sees that the owner adds a card, and nothing in it is deleted. A card added later keeps the link's
  terms and gives no new free days. Links with the switch on (the default) still ask for a card at sign-up.
- MUST 13.6 **Signing out asks first** (owner, manager or driver, Account tab): "Sign out" shows a confirmation with
  "Sign out" and "Cancel" that stays until they choose; it doesn't go away by itself.
- MUST 13.7 After confirming, the button shows "Signing out…" and the sign-in screen appears within a few seconds.
  Then the app's address, or going Back, shows sign-in, never the app or the company's data.
- MUST 13.8 Signing out works even with no connection, and even when the phone can't clear what it saved.
- MUST 13.9 Cancel leaves them signed in on the Account tab, with nothing changed.
- MUST 13.10 Things made on the phone and not sent yet: the confirmation says so; they stay on the phone and go
  through at the next sign-in on it.
- MUST 13.11 (7 Dec 2026, product owner) **Password boxes** (sign-in, create account, the driver link, plan setup,
  delete account; everyone): the phone never capitalises, corrects or suggests words in them (an Android tester's
  first letter came out as a capital behind the dots, so a correct password was refused). Android's password autofill
  works in them.
- MUST 13.12 (7 Dec 2026) Every password box has an **eye button**: tapping it shows what was typed, tapping again hides
  it. Signing in works the same either way. Named in every language.

- MUST 13.13 (A12, 18 Dec 2026) The Android app from Google Play is a phone app like the iPhone's: its Account page
  calls it "phone app", and it never shows "A new version of the app is ready" with a Download from fratius.com.
  (Store apps: LIMIT 0.1.)

## 14. Everywhere

- MUST 14.1 **What failed is said as it is.** On a working connection no screen blames the connection; a refusal says
  why. No raw error codes or JSON on screen.
- MUST 14.2 No blank or stuck screens, no crash, no endless spinner. Back always works; reloading any page keeps you
  where you were (or on a page that makes sense).
- MUST 14.3 Opening the address of something you may not see (another company's van, another station's driver) shows
  a refusal or "not found", never the data.
- MUST 14.4 Tapping a button twice, or in two tabs at once, does the thing once.
- SHOULD 14.5 Everything works on a phone-sized screen (390 × 844) without sideways scrolling, and on a desktop.
- MUST 14.38 (26 Dec 2026, product owner: design) In a browser window 840 or wider the menu is on the left (on the right
  in Arabic and Persian). The strips for uploads, billing and "viewing as" still show at the bottom.
- MUST 14.39 (26 Dec 2026) With two vans or more, they stand two to a row where there's room, from about 1,000 wide.
- MUST 14.40 (26 Dec 2026) Phones, also turned sideways in the browser, and the iPhone and Android apps keep the menu at
  the bottom and one column.
- SHOULD 14.6 Every action that takes a while shows that it's working, and the result.
- MUST 14.7 **Drivers never see another driver's name**, anywhere: not on the vans of their station (who has it, who
  took the last dashboard photo, who did a check), not on damage checks, walk-arounds or damage, not when taking over
  a van or ending someone's tour, not on their own history or refuels. They see "You" for their own and "Another
  driver" (or no name) for anyone else. Owners and the station's managers still see every name, also of people who
  left. Managers' and owners' names on a driver's own things (who gave the van, who refused a refuel) are fine.
- MUST 14.8 **Dates and times type themselves**: in every field that asks for a day, a month or a time (appointments,
  services and TÜV, van details, driver records, incidents, "Who was driving?"), typing only digits is enough: the dots,
  the slash and the colon appear by themselves (31032027 → 31.03.2027, 032027 → 03/2027, 0930 → 09:30; 9 and 930
  still work as times). Typing them yourself and deleting work as usual. What is saved, and the message for a wrong
  date, are as before.
- MUST 14.9 Next to each of those fields a button opens a small pop-up: a **calendar** for a day (weeks from Monday,
  month and day names in the app's language, today marked, the chosen day highlighted, arrows for the month, the title
  to jump to another month or year; tapping a day fills the field and closes it), the **twelve months of a year** for a
  month, and **two wheels** for a time (hours 00–23, minutes in steps of 5; Done fills it in, Cancel leaves it). An
  appointment can't be given a past day there, and the day a service was done can't be a future one.
- SHOULD 14.10 The pop-ups work on a phone-sized screen, without a connection, in every language, and right to left in
  Arabic and Persian.
- MUST 14.11 (2026-11-26) Guard: one table of every server action and every app write, for each role, at own station,
  another station and another company. The test checks each is allowed or refused as ROLES.md says. A new action
  without a line fails the test. (Scripted; the tester checks what a browser reaches: a refusal, never the data.)
- MUST 14.12 (2026-11-26) Every company has its driver link from creation; existing companies get one now. Owners and
  managers see it on People, with Share and Make a new link.
- MUST 14.13 (2026-11-26) A new link (owner or manager): the screen first says the old link stops for every station;
  owners and other managers get a notification saying who made it.
- MUST 14.14 (2026-11-26) The only member deleting their account closes the company instead of deleting it. The
  subscription stops at once. Only the creator sees it, marked "Closed" and read-only, can reopen it, and can make a
  one-time owner link. Records stay; photos follow the 30/90-day deletion.
- MUST 14.15 (2026-11-26) All 31 languages; all existing tests pass.
- MUST 14.16 (27 Nov 2026, product owner: "fix the buttons, not wait longer") A button that asks for a second tap
  ("Tap again to retire", "Tap again: the van becomes free", "Tap again to remove", …) stays that way, with Cancel
  beside it, until one of the two is tapped. It never goes back by itself, so a slow second tap still does it.
- MUST 14.17 (30 Nov 2026, blind test cause 5) **A page you can't open**: a person, van, check, walk-around or refuel /
  parts page opened by link that you may not see, that doesn't exist, or that can't load offline shows one clear page
  within 5 seconds, never a bare spinner. The same message whether you're not allowed or it doesn't exist ("Not
  available: this isn't in your company or at your station"; drivers: only their own van and records). Offline it says
  it opens once you're back online, unless the phone already has the page saved. No name, plate or other details of
  what you can't see appear. "Left the company" appears only for someone who really left: never for another company's
  person, a made-up link, or an active driver after an offline reload.
- MUST 14.18 (30 Nov 2026, cause 5) Honest refusals: another station's van shows the "Not available" page, not "isn't
  in the fleet any more"; a refused parts or wash page isn't headed "Refuel"; after a van moves stations, the new
  manager reads "Nobody has had this van at your station yet" (earlier drivers at the other station stay hidden).
- MUST 14.19 (30 Nov 2026, cause 5) A driver sees "You", not their own name, in van history, tours, refuels and the
  odometer message.
- MUST 14.20 (30 Nov 2026, cause 5) Messages name the van by its plate, never with an empty name ("You picked up .");
  "Made free by" starts with a capital letter; a swap says what happened instead of "given to someone else".
- MUST 14.21 (30 Nov 2026, cause 5) Account never says "Not at a station yet" while it loads; on Delete account each
  try gets its own message, and an old "wrong password" goes away when you type again.
- MUST 14.22 (30 Nov 2026, cause 5) Guard: an automatic test opens every kind of page by link as every role, as
  another company, with a made-up link and offline: the right message within 5 seconds, no details leak, "Left the
  company" only for someone who left. All 31 languages; all existing tests pass.
- MUST 14.23 (30 Nov 2026, blind test "Other" 6.1) **Version**: Account shows "1.0.0-r14 (60a2dc5), built 30 Nov,
  14:10, web app"; without a release number "1.0.0 (60a2dc5), built …"; never "[object Object]".
- MUST 14.24 (30 Nov 2026, 6.2; changed 28 Dec 2026, product owner: the new Review) **Review**: drivers waiting for
  approval show under "Decide", with damage to review and drivers stopped at the pump, counted on the Review tab. The
  number on the tab is what is listed under "Decide", "Follow up" and "Due soon" and not yet marked done. Due soon
  counts what is overdue or due within 7 days; later ones are listed under "Later" and not counted. A fleet manager's
  give, make-free or swap adds no "Missing proof": Missing proof is only a takeover without a drop-off, a van still out
  after 14 hours, or pick-up photos missing after 2 hours.
- MUST 14.25 (30 Nov 2026, 6.3) **Payments**: Deploy's payment step works (no "lookup_keys … maximum 10" error); the
  plans and the card form open on app.fratius.com/start.
- MUST 14.26 (30 Nov 2026, 6.4) Someone who joined a demo company by its link never sees "Demo account"; only the demo
  logins do.
- MUST 14.27 (30 Nov 2026, 6.5) Demo vans have 17-character VINs; existing demos get them when started over.
- MUST 14.28 (30 Nov 2026, 6.6) The video hint says "8 seconds to 5 minutes" (what the server takes), not "20 to 60
  seconds".
- MUST 14.29 (30 Nov 2026, 6.7) A rejected driver who opens the app reads "Your request to join {company} wasn't
  approved" and from when they can ask again (24 hours later). An expired request says so too.
- MUST 14.30 (30 Nov 2026, wording) Delete account with a wrong password: "The password is wrong."; a driver's Account:
  "You scan your own van; your fleet manager reviews the damage checks." All 31 languages; all existing tests pass.
- MUST 14.31 (30 Nov 2026, 6.2, blind QA round 1) Where dashboard photos are on, tours without their start or end
  dashboard photo are listed in Review under their own "Dashboard photos" part, not under Missing proof, and aren't
  counted on the Review tab.
- SHOULD 14.32 (1 Dec 2026, fix plan) The Test log's "Damage it missed" counts exactly what it lists: how many the
  managers added and how many drivers noted (for example "2 added by managers, 1 noted by a driver").
- MUST 3.18 (1 Dec 2026, product owner) **A van moves**: when the owner moves a van to another station, all of its
  records go with it: handovers, damage checks and walk-arounds with their photos and videos, the damage record, tours
  and dashboard readings, refuels, washes and parts, km corrections, incidents, checks for drivers, services,
  appointments, contract and costs.
- MUST 3.19 (1 Dec 2026) The new station's fleet managers see all of it on the van page, in Review (a check still to
  review becomes theirs) and in Data; the old station's managers no longer see the van or its records; the owner sees
  everything as before.
- MUST 3.20 (1 Dec 2026) Nothing is deleted; only a record's station changes, and the van's history shows the move:
  from where, to where, by whom, when. After a move the new manager sees who had the van before (this replaces 5.3's
  "Nobody has had this van at your station yet").
- MUST 3.21 (1 Dec 2026) Vans moved before this change get their records moved once, with the next deploy.
- MUST 3.22 (1 Dec 2026) Drivers see nothing new: still only their own van and their own records.
- MUST 3.23 (23 Dec 2026, blind test) After a move the new manager reads the earlier drivers' names on the van's page
  only. Their own pages stay closed ("Not available") while they work at another station: never "Left the company",
  never their record.
- SHOULD 3.24 Withdrawn (product owner, 24 Dec 2026): the history list is kept short and has no "In this time" count
  of walk-arounds and checks.
- SHOULD 14.33 (1 Dec 2026) Once a garage appointment's time has come, the Fleet van card and the driver's garage
  card show that time ("Garage: Today, 09:30") instead of "Garage: Now"; it still goes 12 hours after.
- SHOULD 14.34 (23 Dec 2026, blind test) "12 min ago" goes on counting while the page stays open: on the refuel and wash
  pages, their cards, and in Review.
- SHOULD 14.35 (23 Dec 2026) The People list doesn't move down under the finger while the page loads: the driver link's
  card has its place from the start.
- MUST 14.36 (26 Dec 2026, product owner: design) Cards and list rows have a thin light grey frame with rounder
  corners, in dark mode too.
- MUST 14.37 (26 Dec 2026) What you tap keeps its frame: buttons, tabs, filters and text boxes. So do the yellow panels,
  and red or amber warnings.
- MUST 14.38 (29 Dec 2026, product owner: the Fratius icon, A1) The Fratius icon (yellow square, black van, dashed
  load box with a check, dashed road) is kept once, as one master file, and every icon is made from it by one script.
- MUST 14.39 (A2) The app uses it everywhere: the iPhone and Android app icon, Android's round and square icons, the
  start-up screen (light and dark), and the web app's tab icon and home-screen icon.
- MUST 14.40 (A3) Android's one-colour icons (the notification icon in the status bar, the themed icon of Android 13 and
  later) show the same van shape, with the check cut out.
- MUST 14.41 (A4) The website (fratius.com) uses it: the tab icon, the home-screen icon, the logo in the header of every
  page, and the picture shown when a link to fratius.com is shared.
- MUST 14.42 (A5) It is a written rule for every later change (AGENTS.md and the project's notes), and a test fails if
  any icon of the app or the website isn't the one made from the master.
- LIMIT 14.43 The new icon on installed iPhone and Android store apps (home screen, notification, start-up screen) only
  shows after new store builds and the stores' review; the web app and the website show it after the next Deploy.

## 15. The website (fratius.com)

The product owner's criteria for the homepage "B4" (18 Dec 2026), in the words he approved them in.

- LIMIT 15.0 The website is not on the test system: the tester gets the web app only and can't open fratius.com.
  Don't report its lines.
- MUST 15.1 (A1) A visitor's first screen on a phone shows only the logo, the language, Log in, the headline, one
  line, the button "Start 30 days free" and "From €0.99 per van a month". (The headline is "See what every van costs
  you.", the line "The fleet app for delivery partners with their own vans.")
- MUST 15.2 (A2) Below it three categories, all open with nothing to tap: 01 Damage, 02 Costs, 03 Data, each one
  question, one short sentence, one picture. (Damage: "Who damaged the van?", "AI compares the photos of every
  pick-up and drop-off with the ones before." Costs: "What did it cost?", "Every service is saved to the van, with km
  and cost." Data: "Which van costs more?", "Fuel and service for every van, side by side.")
- MUST 15.3 (A3) Then in this order: Pricing (four plans, early-bird prices, countdown), Sign up, Download, Good to
  know (eight questions, closed until tapped), footer.
- MUST 15.4 (A4) Download shows App Store and Google Play, each opening its store page, and "Open the web app". No
  "test version" button.
- MUST 15.5 (A5) The Android download page is removed: fratius.com/android no longer exists (it says "Page not
  found"), and nothing links to it.
- MUST 15.6 (A6) The homepage is black with white text and yellow accents for every visitor, in the site's own font,
  on phone and desktop.
- MUST 15.7 (A7) The page no longer says AI damage detection is "coming soon" or "its own plan".
- MUST 15.8 (A8) Today's ten feature topics move to their own page, reached by "All features".
- MUST 15.9 (A9) Every text is in all 32 languages; Arabic and Persian read right to left.
- MUST 15.10 (A10) Unchanged: plan prices, sign-up with the card, Log in, language choice, legal pages.

His second round the same day ("B5"): the live page looked "very mechanical", sat on one side, and the three ideas
read as one paragraph. He picked all seven design details offered: "Do all of them from 1 to 7 with the photos
included."

- MUST 15.11 (A13) Everything on the homepage is centered, on a phone and on a computer.
- MUST 15.12 (A14) The three ideas are three separate cards, each with its number (01, 02, 03), an icon and its own
  frame: side by side on a computer, stacked on a phone.
- MUST 15.13 (A15) "costs you." in the headline is black text on a tilted yellow marker block.
- MUST 15.14 (A16) A dashed road line runs from the hero to the stops 01, 02, 03. It shows at the foot of the first
  screen as the hint to scroll: the one thing there besides what 15.1 lists, which he was told and chose.
- MUST 15.15 (A17) The Damage card shows the two photos of the van's front corner (before, and now with the dent and
  the scratches), with camera corners, the new damage boxed in red and a "New damage" tag. The service rows have
  icons and km. The comparison shows the vans' licence plates.
- MUST 15.16 (A18) Under the cards a strip of three facts: 32 languages · iPhone, Android and web · Works without
  signal.
- MUST 15.17 (A19) Pricing is one framed list on a phone and four cards on a computer.
- MUST 15.18 (A20) Sign up is one yellow panel with the van.
- MUST 15.19 (A21) Gentle motion: the cards rise in, the year's total counts up, the bars grow; none of it for a
  visitor who turned motion off. On a phone a "Start 30 days free" bar stays at the foot of the screen after the
  first screen.
- LIMIT 15.20 The App Store and Google Play buttons still show a plain phone icon: the stores' official badges go in
  when the product owner has sent the files.
- MUST 15.21 (A22, 20 Dec 2026, product owner: "find the official ones … and put them on the website") The App Store
  and Google Play buttons are the stores' official badges, unchanged, the App Store first, each opening its store
  page, in the visitor's language where the store has one and in English otherwise. This ends 15.20.
- MUST 15.22 (A23, 21 Dec 2026, product owner: "Translate them in all the languages. Everyone should have the contracts
  explained in their language." and "All six pages.") All six legal pages (imprint, privacy, app privacy, delete
  account, terms, data processing agreement) show in the visitor's language, in all 32 languages of the website,
  chosen like on the homepage: ?lang=, then the earlier choice, then the browser's languages, else English.
- MUST 15.23 (A24) The footer links to terms, data processing agreement and the other pages open the page in the
  visitor's language. German visitors get the German pages, and for the two contracts the binding German ones
  (/agb, /avv).
- MUST 15.24 (A25) The footer says "Impressum" only to German visitors. Everyone else sees their language's word for it
  (English: "Imprint"). The pages' headings are in the page's language, none of them German in another language.
- MUST 15.25 (A26) Every translated terms and data processing agreement page says, in its language and near the top,
  that only the German version is binding and this is a reading version, with a link to the German page.
- MUST 15.26 (A27) The legal pages have a language switcher like the homepage's; a language chosen on the homepage
  carries over to them and back.
- MUST 15.27 (A28) The binding German pages (/agb, /avv) are unchanged.
- MUST 15.28 (A29) Nothing is lost in translation: every translated page has the sections, numbers, prices, email
  addresses and links of the English one. Arabic and Persian read right to left.
- MUST 15.29 (A30) The legal pages load nothing from other websites. This changes where the footer's terms and data
  processing agreement links go (15.10): /terms and /dpa, which show themselves in the visitor's language.

## 16. The AI test (app creator only, 28 Dec 2026)

The product owner: "only from my account to be able to upload photos from pick up and drop off and run multiple agents
on them. And then see the metrics that I'm interested in." and "I want all agents mentioned with toggle on/off option.
Plus to be able to add new agents as they are released very often."

- MUST 16.1 (A1) Only the app creator, as themselves, sees and uses the AI test (Test log, "Open the AI test"). A fleet
  owner, a fleet manager, a driver, and the app creator viewing as one of them don't see it or anything in it, also not
  by its address (/aitest).
- MUST 16.2 (A2) Agents lists Claude Haiku 5.5, Sonnet 5.6 and Opus 5.6, GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol and
  GPT-6.3 Astra, Gemini 3.1 Flash-Lite and Gemini 3.8 Flash, each with a switch. An agent switched off isn't asked in the
  next test.
- MUST 16.3 (A3) The app creator adds an agent with its company, model ID, name and prices, and changes and removes
  agents. A new or changed agent is tried at once and says "Works", or why not.
- MUST 16.4 (A4) An agent whose company has no key says "No key yet" and isn't asked. (LIMIT: in the test system every
  company has a key.)
- MUST 16.5 (A5) Photos are added as two sets, pick-up and drop-off, each in the order of its file names, put side by
  side. A wrong one can be removed; two sets of different length can't be saved.
- MUST 16.6 (A6) On each pair the app creator taps the new damage on the drop-off photo, taps a mark to remove it, or
  says there is no new damage. Only marked pairs are tested.
- MUST 16.7 (A7) A test asks every agent that is on about every marked pair, all agents at the same time, once or 3
  times. It says about what it costs before it starts, and the answers and the cost so far while it runs. It can be
  stopped and gone on with.
- MUST 16.8 (A8) The results show for every agent the damage found, false alarms, time and cost, the best first, and more
  when it's tapped: false alarms and cost per walk-around of 16 photos, the slowest answers, cost per van
  and month.
- MUST 16.9 (A9) A pair's page shows what each agent marked: on the photo, green on a mark, red beside it.
- MUST 16.10 (A10) Marking a pair differently changes the numbers of tests already run. Deleting photos doesn't.
- MUST 16.11 (A11) Nothing changes for companies: the damage comparison after a walk-around works as before.
- MUST 16.12 (A12) An agent that can't answer doesn't stop the others, and the page says why it couldn't.
- LIMIT 16.13 In the test system no AI is asked: the agents' answers are made up (a spot at the same place on every pair;
  GPT-6 Luna one more in a wrong place). Their numbers say nothing about the real agents.
- MUST 16.14 (28 Dec 2026, blind test) Without a connection a change to the AI test (an agent's switch, a new or changed
  agent, marks, photos, starting or stopping a test, deleting) waits like every other change: it shows as tapped and as
  waiting, survives a reload, and goes through once. "Try it" says at once that there's no connection.
- LIMIT 16.15 The AI test's lists aren't kept on the phone: loaded again without a connection, the page says they come once
  back online, and shows only what waits to be sent.
