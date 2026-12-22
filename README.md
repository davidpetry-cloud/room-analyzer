# Room Analyzer

**Find out why a room booms before you load in the PA.**

### [Open Room Analyzer](https://davidpetry-cloud.github.io/room-analyzer/)

It's free and runs in your browser, with nothing to install.

Describe a venue, and Room Analyzer predicts the sound problems it is likely to have. Then measure the real room with a microphone. For each problem it explains what to do: placement, materials, angles, delay, EQ, or nothing at all. You don't need an account, and you can predict without a microphone.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/room-analyzer-dark.png">
  <img alt="Room Analyzer showing a sample club. A pressure map from above and from the side shows a 42.9 Hz standing wave that is loud at the floor and ceiling and quiet halfway up. A list of likely problems is on the right." src="docs/images/room-analyzer-light.png">
</picture>

New here? Open **How to use** at the top of the app for step-by-step directions.

## What it finds

- **Standing waves:** which notes boom, where they are loud, and which instruments set them off
- **Missing sound:** pitches canceled by a wall near a speaker
- **Echoes:** flutter between hard walls, and late echoes from far ones
- **Lingering sound:** a room, or just its bass, that takes too long to go quiet
- **Timing:** speakers that reach the audience at different times, and the delay to add

You can also look at the predicted bass as a graph, read it as a table, or listen to it as a tone.

## Measure a room

You need a laptop or desktop, a microphone, and speakers connected to it. A measurement microphone with its own calibration file gives the most trustworthy results.

1. Turn your system down, open **Measure**, and turn on the microphone.
2. Put the microphone at ear height and press **Measure this seat**. Repeat in at least three seats.
3. Press **Compare timing** to see which speaker arrives first.
4. Read **What to fix**. Each item is marked Treatment, Delay, EQ or Leave alone.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/what-to-fix-dark.png">
  <img alt="Sample results, marked as simulated. Three things to fix, in order: 42 hertz keeps ringing, so fit tuned bass traps; the left speaker arrives 9.9 milliseconds early, so delay it; and a boom at 42 hertz, so cut 9.5 decibels." src="docs/images/what-to-fix-light.png">
</picture>

You also get graphs of frequency response, fading sound (a waterfall plot), decay time, reflections and phase. Every graph has a summary in words and a table. No microphone? Press **Load sample measurements**.

## Decide what to fix

Open **Fix** to see one plan, with the best supported problems first. Each one says how sure the app is:

- **Estimate:** predicted only
- **Measured:** found by the microphone only
- **Possible match:** both point to it, but the app can't check how well the prediction fits your room, or the fit is poor
- **Confirmed by both:** both point to it, and the prediction fits your room at three or more seats, each at least 1 m (3.3 ft) apart

To let the app check that fit, add each seat's distance from the upstage wall and the house left wall on **Measure**.

Previews estimate what a change would do before you move or buy anything, and say so when it wouldn't help or would make another pitch louder. Bass traps and angled panels get no numbers, because the result depends on the product. Press **Print plan** to take it with you on paper or save it as a PDF.

| Browser | Measuring |
|---|---|
| Chrome and Edge on a computer | Tested automatically in Chromium with a simulated room |
| Firefox on a computer | Not tested yet |
| Safari on a Mac | Not tested yet. It can't confirm that noise suppression and automatic gain are off, so the app warns you. |
| Phones and tablets | Can't measure. Predict and saved results still work. |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
npm ci
```

```bash
npm run dev
```

Then open the address it prints.

## What it can't do

- **Predictions are estimates.** Measure before you buy treatment or set EQ.
- **Measuring has been tested only on simulated rooms.** Before you rely on it, compare it with an established tool such as Room EQ Wizard.
- **"Confirmed by both" hasn't been tried in a real room yet.** Its cutoff comes from simulated box-shaped rooms.
- EQ advice needs at least three seats, because one seat can mislead.
- It can't time subwoofers, and one delay setting is exact at only one spot.
- Built-in and headset microphones misjudge bass and treble. Without a calibration file, results say "Uncalibrated microphone".
- It treats the room as a box. Curved, sloped or L-shaped rooms get rough guidance only.
- Standing waves near each other blend, so the real peak can sit a few Hz from the prediction.
- Levels are relative. They aren't loudness (SPL) readings.
- It gives no structural, rigging, electrical or fire-safety advice. Use a qualified rigger for anything overhead.

## Your privacy

Rooms and results are saved only in your browser, and in files you choose to export. The microphone turns on only when you press the button, and turns off when you press **Turn off** or leave the Measure page. Recordings are never saved. The built app has no tracking, and the browser blocks it from sending anything anywhere. If you open the app on GitHub Pages, GitHub [logs visitors' IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) for security. See [SECURITY.md](SECURITY.md).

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

## Update the live app

Merging a change into `main` publishes it. The unit and browser checks run first, and the live app changes only if they pass. The owner can also publish by hand: open **Actions > Publish** and press **Run workflow** on the `main` branch.

To publish your own copy, set **Settings > Pages > Source** to **GitHub Actions** first. On GitHub's free plan, the repository must be public.

To take the app offline, open **Settings > Pages** and choose **Unpublish site** from the menu beside the address.

## What's next

1. **Predict:** done
2. **Measure:** done, waiting for a trial in a real room
3. **Compare:** done, waiting for the same trial

The design and build plans are in [`docs/superpowers`](docs/superpowers).

## The math

Every formula, with plain words, a worked example and its source, is in [docs/FORMULAS.md](docs/FORMULAS.md). In the app, open [The math](https://davidpetry-cloud.github.io/room-analyzer/#math) at the bottom of any page to see the examples worked with your own room.

## Sources

- **Absorption values:** the [pyroomacoustics](https://github.com/LCAV/pyroomacoustics) materials table, taken from Michael Vorländer, *Auralization*
- **Decay target, 0.6 to 1.2 seconds for 1000 to 6000 m³:** abstract of Adelman-Larsen, Thompson and Gade, "Suitable reverberation times for halls for rock and pop music", *J. Acoust. Soc. Am.* 127(1), 2010
- **Decay time from a recording (T20 and T30):** fitting ranges from [Siemens](https://community.sw.siemens.com/articles/en_US/Knowledge/T60-Reverberation-Times-in-Simcenter-Testlab) and the [Architectural Institute of Japan](https://news-sv.aij.or.jp/kankyo/s24/benchmark/column1/column1.html)
- **Browser microphone settings:** [MDN browser compatibility data](https://github.com/mdn/browser-compat-data)
- **Formulas:** each one's source is in [docs/FORMULAS.md](docs/FORMULAS.md). They were checked against reference values calculated separately in Wolfram
- **Left out:** a recommended panel angle and a floor tom range, because no reliable published figure was found

## License

[MIT](LICENSE). Bundled work by others keeps its own license, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
