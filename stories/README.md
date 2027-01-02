# The story tester

An AI plays whole days at a delivery company in the real Android app, on a simulated phone, in the app creator's demo
company on the live project (real AI answers, real notifications). Where the blind tester (`qa/`) checks one change
against its criteria, this one covers every process, from a new car to the accountant's file, by role and in order.

| Who | Knows | Doesn't know |
|---|---|---|
| The tester | The person it plays, what that person wants, its photos ([TESTER.md](TESTER.md), `tell` in [stories.json](stories.json)) | The rules, the code, what should happen |
| The checker | The rules (`qa/FEATURES.md`), what each story should show (`must`), the tester's report, notes and taps ([CHECKER.md](CHECKER.md)) | The app: it judges only what the tester wrote down |

## A run

Actions > Story tester > Run workflow, from main: which stories (`1-5`, `14`, `1-50`), the branch with the closed photos,
and how many runs of up to 5 hours, one after the other. Each goes on where the last one stopped (the state is kept,
closed, in the Actions cache); *Start over* forgets that. Story 0 tries out the phone itself in about ten minutes.

1. **The app**: built from this code for the simulator (once; kept until its native packages change), then it takes the
   newest update from Deploy, like a phone that has it from Google Play.
2. **The people** ([setup.mjs](setup.mjs)): the demo company's own driver and manager, whose passwords are never
   changed (the manager's sign-in is the one the app stores' reviewers use), an owner made for this, and three who join
   during the stories. "Test photos" must be on in the demo company.
3. **The papers** ([papers.py](papers.py)): contracts, receipts, cards, a fleet list, made new each time with the day's
   date, marked as samples, with invented companies.
4. **The photos** ([photos.py](photos.py)): changed copies of a few real ones (another plate, a scratch, mud, a warning
   light, other km).
5. **The stories** ([run.py](run.py), [phone.py](phone.py)): one after the other. Claude Code runs with no tools of its
   own, only the phone: look, tap, type, scroll, photos, notifications, losing the signal, handing the phone over.
6. **The comparison**, and every button with a text that was never pressed ([buttons.json](buttons.json)).

It uses the product owner's Claude plan (secret `CLAUDE_CODE_OAUTH_TOKEN`), not API credits; the app's own photo
reading is paid as for any company. At the plan's usage limit it waits and goes on.

## This repository is public

- Real photos arrive closed, on a branch of their own, and only a run can open them (its deploy key's private half;
  the run prints the public half). They're deleted with the run. Nobody's plate or face belongs in them.
- The public report is text only, without names, emails or links. Pictures, notes and transcripts are in
  `story-report.sealed`, which only the holder of `reports.pub.pem`'s private half can open ([seal.py](seal.py)).
- Before the tester starts, the deploy key is taken off the machine; it never sees a password either.

## Limits

Android only; no videos chosen from the gallery; the camera shows the simulator's made-up room. Two comparisons a van a
day, 20 damage checks and 100 readings a day. Demo companies get no reminders. So all fifty stories take several runs.
