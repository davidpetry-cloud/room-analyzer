# Room Analyzer

Predicts the sound problems a venue is likely to have, and explains how to fix each one: placement, materials, angles, delay, then EQ. Enter the room's size, surfaces, stage, speakers and instruments. No microphone is needed.

This is stage 1 of 3. Measuring a real room with a microphone, and comparing the result with the prediction, come next.

## Run it

Needs Node 22.12 or later.

```bash
npm install
npm run dev
```

## Check it

```bash
npm test              # calculations, advice and components
npm run e2e           # real browser, keyboard and accessibility (run `npx playwright install chromium` once first)
npm run build         # type check and production build in dist/
```

## What it finds

- Standing waves, which instruments set them off, and where they are loud
- Pitches cancelled by a nearby wall
- Flutter echo and late echoes
- Sound or bass that lingers too long
- Speakers that reach the audience at different times

## What it can't do

- **Everything here is an estimate.** Measure the room before buying treatment or setting EQ.
- It treats the room as a box. Curved, sloped or L-shaped rooms get rough guidance only.
- Standing waves near each other blend, so the real peak can sit a few Hz from the prediction.
- Levels are relative. They aren't loudness (SPL) readings.
- It doesn't process live audio, and it gives no structural, rigging, electrical or fire-safety advice.

## Your data

Rooms are saved in your browser. Nothing is sent anywhere.

## Sources

- **Absorption:** [pyroomacoustics](https://github.com/LCAV/pyroomacoustics) materials table (MIT), with values from Michael Vorländer, *Auralization*. See `THIRD_PARTY_NOTICES.md`.
- **Decay target (0.6 to 1.2 seconds, 1000 to 6000 m³):** abstract of Adelman-Larsen, Thompson and Gade, "Suitable reverberation times for halls for rock and pop music", *J. Acoust. Soc. Am.* 127(1), 2010.
- **Formulas:** reference values were calculated separately in Wolfram and are part of the tests.
- **Not included:** a recommended panel angle and a floor tom range, because no reliable published figure was found.

## Design

The design and build plan are in `docs/superpowers/`.
