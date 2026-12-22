# Room Analyzer

A browser app that predicts and measures a venue's sound problems and explains the fixes. All three stages are built: Predict, Measure and Compare (the Fix page). The design is in `docs/superpowers/specs/`.

## Commands

- `npm run dev`: run it locally
- `npm test`: calculations, advice and components
- `npm run build`: type check and build
- `npm run e2e`: real browser, keyboard, accessibility and privacy

Run all three checks before calling a change done. `/check` does this.

## Layout

- `src/acoustics`, `src/measure`, `src/advice`, `src/data`: plain functions and data. `src/measure` is the signal math. Never import React or touch the page here.
- `src/audio`: the only code that touches the microphone, plus the test sounds. The math runs in a worker. `public/recorder.js` runs on the audio thread.
- `src/app`: the interface. It edits one `Venue` and shows `analyze(venue)`. `src/app/measure` is the Measure view, and `src/app/plan` is the Fix view.
- `e2e/simulatedRoom.ts`: plays the page's own sound through a pretend room, so measuring can be tested without a microphone.
- Units inside the code are always meters, seconds, hertz and °C. x runs from the stage wall, y from the left wall, z from the floor.

## Rules

- **Privacy:** nothing leaves the device. No analytics, remote fonts, outside requests or accounts. Don't loosen the content security policy in `vite.config.ts` without the owner's agreement.
- **Sources:** never fill in an absorption value, decay target, panel angle or instrument range from memory. Cite a published source beside the data, or leave it out and say so.
- **Formulas:** `src/advice/formulas.ts` explains each calculation. When you change one, update its entry and source, then run `npx vitest run src/advice/formulas.test.ts -u` to rewrite `docs/FORMULAS.md`.
- **Honest advice:** predictions are labeled estimates. EQ only cuts, never boosts, with at most six cuts. Canceled pitches are never EQ'd. Anything hung overhead mentions a qualified rigger.
- **Microphone and sound:** the microphone turns on only from a button press and turns off when the view closes. Never save, export or log audio. Sweeps start at -40 dBFS, only the user raises the level, and Stop and Escape always work.
- **Measured advice:** EQ needs at least 3 seats measured with the same speakers. Never average simulated and real results. The live view never suggests EQ.
- **Compared advice:** say "Confirmed by both" only with at least 3 placed seats, 1 m or more apart, a predicted size close to the measured one, and a room fit of 0.6 or more. Every preview is an estimate, and it says so when a change wouldn't help. Bass traps and angled panels get no numbers.
- **Accessibility:** WCAG 2.2 AA. Everything works by keyboard, color is never the only signal, and it stays usable at 360 px wide.
- **Tests first:** write a failing test before changing behavior.
- **Wording:** American English spelling, plain language, sentence case, no jargon without an explanation.
- **Publishing:** merging into `main` publishes the app, so never merge or push to `main` without the owner's permission for that change. Never start the Publish workflow by hand, or put the app on any other host, unless the owner asks. Before suggesting a host, state its cost and free plan limits.
- **Dependencies:** ask before adding one. `.npmrc` blocks install scripts on purpose.
- Never commit secrets, or an exported project for a real venue.
