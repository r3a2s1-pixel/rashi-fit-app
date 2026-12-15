# RashFit

Personal iPhone workout companion. Gym warmups, stretches and active recovery live alongside running intervals. All routines and coaching cues ship with the app. No account or external database is needed.

## Local preview

Use Node 24 and npm. Localhost or HTTPS is required for service workers. Offline caching is enabled in production builds only.

```sh
npm ci
npm test
npm run lint
npm run build
npm start
```

Use `npm run dev` for live edits. Use a fresh browser profile when switching between development and a production build with an active offline cache.

## What persists

- The original per-workout keys for gym sessions, interval sessions and completed runs are retained. The exercise IDs and original training plan in `data/workoutData.ts` and `components/intervalTimer.ts` are stable.
- Settings → Save backup exports gym records, including unfinished sessions, and completed runs to a local JSON file. Restore adds valid missing records by ID without replacing existing ones. Active clocks, sounds, auto-advance and favorites remain local to the browser.
- Storage belongs to the current website and browser. Changing hostnames or installing on an iPhone can start a separate storage context. Export before moving or clearing data. Keep backups private.
- A favorite exercise opens directly from Today. Holds use the session ID and exercise ID together to keep restored drafts separate. The loader also reads older exercise-only timers. Restart and reset ask before replacing a live or paused timer. A routine preview is saved only on starting a timer or recording an action. Completion and Skip have a one-step Undo in the current visit.
- Elapsed interval plans require confirmation before logging. Auto-advance is optional and applies to a visible gym timer only. The next timer always needs a tap.
- Rising notes signal a run, side change or reversal. Falling notes signal recovery or cool-down. Three notes signal completion. An iPhone can suspend audio, wake locks or scripts after interruptions or while locked. Keep the page visible, check Test sound, and use the on-screen clock as the source of truth.

## Assets and offline use

Settings → Save all illustrations caches the full WebP set plus thumbnails after initial setup. Service workers request a fresh HTML document while online and fall back to the cached production shell when offline. Offline access depends on available browser storage. External references need network access.

Three demonstrations have updated originals and thumbnails (single-arm bench stretch, pulldown and figure-four). The pre-redesign originals remain in the original repository backup. Run `node scripts/optimize-art.mjs` with Sharp available to regenerate the compressed copies. Individual crop bounds are in `data/art.ts`. Coaching text in `data/cuesA.ts` and `data/cuesB.ts` is keyed by exercise ID. Check the cited technique references and avoid changing existing prescriptions when editing cues.
