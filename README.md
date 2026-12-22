# Room Analyzer

**Find out why a room booms before you load in the PA.**

Describe a venue, and Room Analyzer predicts the sound problems it is likely to have. For each one it explains what to do, in the order worth trying: placement, materials, angles, delay, then EQ. You don't need a microphone or an account.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/room-analyzer-dark.png">
  <img alt="Room Analyzer showing a sample club. A pressure map from above and from the side shows a 42.9 Hz standing wave that is loud at the floor and ceiling and quiet halfway up. A list of likely problems is on the right." src="docs/images/room-analyzer-light.png">
</picture>

## What it finds

- **Standing waves:** which notes boom, where they are loud, and which instruments set them off
- **Missing sound:** pitches cancelled by a wall near a speaker
- **Echoes:** flutter between hard walls, and late echoes from far ones
- **Lingering sound:** a room, or just its bass, that takes too long to go quiet
- **Timing:** speakers that reach the audience at different times, and the delay to add

You can also look at the predicted bass as a graph, read it as a table, or listen to it as a tone.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
npm ci
```

```bash
npm run dev
```

Then open the address it prints.

## What it can't do

- **Everything here is an estimate.** It hasn't been compared with a real room yet. Measure before you buy treatment or set EQ.
- It treats the room as a box. Curved, sloped or L-shaped rooms get rough guidance only.
- Standing waves near each other blend, so the real peak can sit a few Hz from the prediction.
- Levels are relative. They aren't loudness (SPL) readings.
- It gives no structural, rigging, electrical or fire-safety advice. Use a qualified rigger for anything overhead.

## Your privacy

Rooms are saved only in your browser, and in files you choose to export. The built app has no tracking, and the browser blocks it from sending anything anywhere. See [SECURITY.md](SECURITY.md).

## Accessibility

It is built to work by keyboard and screen reader, never relies on color alone, follows your light or dark setting, and uses [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), a typeface made for low-vision readers. Automated WCAG 2.2 A and AA checks run on every change. They can't catch everything, and it hasn't been tested with screen reader users yet.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Checks the calculations, advice and interface |
| `npm run build` | Checks types and builds the app into `dist/` |
| `npm run e2e` | Checks it in a real browser, including keyboard, accessibility and privacy. Run `npx playwright install chromium` once first. |

With [Claude Code](https://code.claude.com/docs), open this folder and try:

- `/check` to run every check and get a plain-language result
- `/add-material` to add a wall or absorber material with sourced data

`CLAUDE.md` holds the project's rules. `.claude/settings.json` only tightens permissions: it keeps Claude away from secret files and makes it ask before pushing, installing or publishing.

## What's next

1. **Predict:** done
2. **Measure:** test a real room with a microphone
3. **Compare:** see the prediction beside the measurement, preview fixes and print a report

The design and build plan are in [`docs/superpowers`](docs/superpowers).

## Sources

- **Absorption values:** the [pyroomacoustics](https://github.com/LCAV/pyroomacoustics) materials table, taken from Michael Vorländer, *Auralization*
- **Decay target, 0.6 to 1.2 seconds for 1000 to 6000 m³:** abstract of Adelman-Larsen, Thompson and Gade, "Suitable reverberation times for halls for rock and pop music", *J. Acoust. Soc. Am.* 127(1), 2010
- **Formulas:** checked against reference values calculated separately in Wolfram
- **Left out:** a recommended panel angle and a floor tom range, because no reliable published figure was found

## License

[MIT](LICENSE). Bundled work by others keeps its own license, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
