# Room Analyzer

A browser app that predicts a venue's sound problems and explains the fixes. Stage 1 (Predict) is built. Stage 2 (microphone) and stage 3 (compare) are described in `docs/superpowers/specs/`.

## Commands

- `npm run dev`: run it locally
- `npm test`: calculations, advice and components
- `npm run build`: type check and build
- `npm run e2e`: real browser, keyboard, accessibility and privacy

Run all three checks before calling a change done. `/check` does this.

## Layout

- `src/acoustics`, `src/advice`, `src/data`: plain functions and data. Never import React or touch the page here.
- `src/app`: the interface. It edits one `Venue` and shows `analyze(venue)`.
- Units inside the code are always meters, seconds, hertz and °C. x runs from the stage wall, y from the left wall, z from the floor.

## Rules

- **Privacy:** nothing leaves the device. No analytics, remote fonts, outside requests or accounts. Don't loosen the content security policy in `vite.config.ts` without the owner's agreement.
- **Sources:** never fill in an absorption value, decay target, panel angle or instrument range from memory. Cite a published source beside the data, or leave it out and say so.
- **Honest advice:** predictions are labeled estimates. EQ only cuts, never boosts, with at most six cuts. Cancelled pitches are never EQ'd. Anything hung overhead mentions a qualified rigger.
- **Accessibility:** WCAG 2.2 AA. Everything works by keyboard, color is never the only signal, and it stays usable at 360 px wide.
- **Tests first:** write a failing test before changing behavior.
- **Wording:** plain language, sentence case, no jargon without an explanation.
- **Dependencies:** ask before adding one. `.npmrc` blocks install scripts on purpose.
- Never commit secrets, or an exported project for a real venue.
