# Screen preview

Pictures of the app's screens before a change is built, for the product owner: the real app code, at phone size, with a
made-up company (`world.mjs`: an owner, a fleet manager, drivers, vans and a few days of history).

The app is built as it is, with Firebase swapped for the stand-ins in `fakes/`. Nothing live is touched (the app
in the picture can't reach any other address), nothing is saved, and no server code or security rules run.

## Use

```bash
npm ci && npm ci --prefix tests      # once
node preview/preview.mjs --as manager "/vehicle/v1?tab=history"
```

Pictures land in `/tmp/fratius-preview/shots` (or `--out DIR`). A build takes about a minute; `--no-build` reuses
the last one.

| Option | What it does |
| --- | --- |
| `--as owner\|manager\|driver\|creator` | Who is signed in (default `manager`; `marta`, `jonas`, `priya` are other drivers, `creator` is the app creator) |
| `--tap "text"` | Tap this text before the picture (repeatable) |
| `--from "text"`, `--to "text"` | Cut the picture to the part between these texts |
| `--lang de-DE` | Another language |

Some pages: `/` (fleet), `/review`, `/people`, `/data`, `/account`, `/vehicle/v1`, `/person/u-marta`,
`/walk/w2-on`, `/video/x3-on`. The camera and anything that needs a server answer can't be previewed; if a screen
asks the server for something, add a sample answer under `calls` in `world.mjs`.

## Showing a change before it's built

1. Sketch the change in a throwaway copy, never on a branch that becomes a pull request:

   ```bash
   git worktree add --detach /tmp/mock origin/main
   ln -s "$PWD/node_modules" /tmp/mock/node_modules && ln -s "$PWD/tests/node_modules" /tmp/mock/tests/node_modules
   ```

2. Edit the screens there (rough is fine: no translations, no tests), add the records it needs to its `preview/world.mjs`,
   and run `node preview/preview.mjs …` in `/tmp/mock`.
3. Send him the pictures with the acceptance criteria. Build only after his yes.
4. `git worktree remove --force /tmp/mock`.
