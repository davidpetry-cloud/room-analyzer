# Room Analyzer: design

Working title. Date: 2026-12-22. Status: concept approved, document awaiting approval.

Items marked **[call]** are choices made by Claude, not decisions made by the project owner.

## 1. What it is and why

A browser app for people who mix or set up sound in music venues. It finds what is wrong with the sound in a room and says which kind of fix it needs.

It works in three steps:

1. **Predict:** find likely problems from the room's dimensions, surfaces, stage, speakers and instruments. No microphone needed.
2. **Measure:** test the real room with a microphone and compare the result with the prediction.
3. **Fix:** rank the solutions: placement, materials, angles, delay, then EQ.

The gap it fills **[call]**: existing measurement tools show graphs and leave the diagnosis to an expert. This app explains the graph and names the fix.

## 2. Goals, non-goals and what failure looks like

**Goals**

- Show frequency response from 20 Hz to 20 kHz, phase and impulse response, and a waterfall plot with RT60.
- Predict standing waves and explain which instruments and notes set them off.
- Recommend physical fixes (placement, materials, angles) as well as delay and EQ.
- Be usable without seeing the screen, without hearing the output, and without a mouse.

**Non-goals for version 1**

- Processing live audio. The user enters fixes into their own mixer or processor.
- Audio restoration or spectral editing.
- Full 3D wave simulation, or accurate modeling of curved, sloped or L-shaped rooms.
- Calibrated loudness (SPL) readings. All levels are relative.
- Structural, rigging, electrical or fire-safety advice.

**It has failed if** it recommends EQ for a problem EQ cannot solve, presents an estimate as a measurement, or needs an expert to interpret it.

## 3. Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| A. Box-shaped room model | Fast, explainable, testable against known formulas. Less accurate for irregular rooms. | **Chosen** |
| B. Full 3D wave simulation | Handles odd shapes. Slow, hard to build, needs surface data most venues lack. | Rejected |
| C. Rules of thumb | Quick to build. Too vague to trust. | Rejected |

Platform: a browser app was chosen over a desktop app because there is nothing to install. The cost is less control over audio hardware, which section 6 works around.

## 4. What the user sees

```
+--------------------------------------------------------------+
| Room Analyzer     [1 Predict] [2 Measure] [3 Fix]   ft | m   |
+----------------------+---------------------------------------+
| ROOM                 |  TOP VIEW / SIDE VIEW                 |
| Length  49.2 ft      |  +-------+-------------------------+  |
| Width   32.8 ft      |  | stage |        audience         |  |
| Height  13.1 ft      |  | S   S |     1      2      3     |  |
| Temp    68 F         |  +-------+-------------------------+  |
| SURFACES             |  Pressure map: 42.9 Hz                |
| STAGE + INSTRUMENTS  +---------------------------------------+
| SPEAKERS             |  PROBLEMS (3)                         |
| AUDIENCE             |  1. HIGH  Boom at 42.9 Hz    ESTIMATE |
|                      |     Triggered by: bass guitar, low F  |
| [Load demo room]     |     Best fix: Placement  [See fixes]  |
+----------------------+---------------------------------------+
```

- The problem list is the main result. Graphs support it.
- Every problem shows a severity word, the cause, who will hear it and where, and a label: **Estimate**, **Measured**, or **Confirmed by both**.
  - **Confirmed by both** needs at least three measured seats with a position in the room, and predicted bass that follows the measured bass at those seats. Otherwise a match reads **Possible match**. (Approved 2026-12-22.)
  - Flutter echo, late echoes and missing sound near a wall stay **Estimate**, with a way to check them by ear. The microphone can't confirm them yet. (Approved 2026-12-22.)
  - Bass traps and angled panels get no predicted numbers, because the effect depends on the product. (Approved 2026-12-22.)
  - Simulated results read **Simulated** or **Simulated match**, and never confirm anything.
- Every graph has a one-sentence plain-language summary above it.
- A demo venue loads with one click and includes simulated measurements, so every screen can be explored without a microphone.

## 5. Predict

**Inputs**

- Length, width, height, and air temperature (default 20 °C / 68 °F).
- A material for each of the six surfaces, plus optional patches such as curtains or panels.
- Stage position and height; speaker and subwoofer positions; audience area and ear height (standing or seated).
- Instruments chosen from a list and placed on the stage.
- A "my room is not a simple box" checkbox. It keeps the app usable but lowers stated confidence and shows a warning.

**Calculations**

| Item | Method |
|---|---|
| Speed of sound | `331.3 * sqrt(1 + T/273.15)` m/s |
| Standing waves | Rectangular-room mode formula for axial, tangential and oblique modes |
| Pressure at a position | Product of cosines along each axis |
| Low-frequency response | Sum of modes, damped using RT60 (`Q = f * RT60 / 2.2`) |
| Upper limit for mode advice | Schroeder frequency, `2000 * sqrt(RT60 / V)` |
| RT60 | Sabine; Eyring when average absorption exceeds 0.2 **[call]**; per octave band, 125 Hz to 4 kHz |
| Early reflections and flutter echo | Image-source method |
| Speaker-to-wall cancellation | `c / (4 * d)`, where `d` is the speaker's distance to the wall |
| Speaker delay | Difference in path length divided by speed of sound |

**Matching instruments to standing waves.** Each instrument has a range of fundamental notes. A note matches a mode when it is within a quarter-tone or within half the mode's bandwidth (`1.1 / RT60`), whichever is wider **[call]**. The app names the note, not only the frequency.

**Severity** rises when a mode is axial, when several modes stack within one bandwidth, when an instrument matches it, when a speaker or instrument sits at a pressure peak, and when the audience area hears it strongly.

## 6. Measure

- **Test signal:** an exponential sine sweep. Deconvolution gives the impulse response; frequency, phase, waterfall and RT60 all come from it.
- **Microphone:** request echo cancellation, noise suppression and automatic gain **off**, then check what the browser actually applied and warn if any stayed on.
- **Calibration:** load a plain-text file of frequency and dB pairs. Without one, results carry an "uncalibrated microphone" note.
- **Several seats:** measure and name up to 8 positions **[call]**, then compare or average them.
- **Quality checks:** detect clipping, low signal and background noise, and ask for a repeat instead of showing a poor result.

**Timing between speakers.** Browser playback and recording delays are unknown, and separate audio devices drift apart. The app therefore never reports absolute arrival time. It compares speakers inside one continuous recording:

1. The reference speaker is on the left output and the speaker under test is on the right.
2. The app sweeps each side in turn, with a reference chirp before, between and after.
3. The chirps reveal clock drift, which is corrected before the difference is calculated. If they aren't evenly spaced, the sound jumped, and the app asks for a repeat.

Systems with more than two speakers are measured one pair at a time against the same reference. Subwoofers can't be timed this way, because a first arrival without treble is off by several milliseconds. The app says so instead of giving a number.

**Live analyzer.** A real-time spectrum with adjustable smoothing. It cannot separate the room from the music, so it does not produce EQ advice.

**Phase trace.** Travel delay is removed first. Regions with too little signal are hidden.

**RT60.** Backward integration of the impulse response, reported as T30 when the signal has at least 45 dB of range, T20 with at least 35 dB, and otherwise "not enough signal".

## 7. Fix

Fixes are ranked in the order below unless the cause rules one out. Each shows what to do, the expected effect, its limits, and a preview marked as an estimate.

| Fix | Used for | Rules |
|---|---|---|
| **Placement** | Standing waves, wall cancellation | Suggest speaker, subwoofer or listener positions that excite or hear the mode less |
| **Materials** | Long decay, standing waves | State type, area and location. Porous absorbers are recommended only where thickness plus air gap is useful at that wavelength. Low modes get tuned bass traps at pressure peaks. |
| **Angles** | Flutter echo, strong reflections | Suggest splayed or angled panels. State that angles shift a bass standing wave but do not remove it. |
| **Delay** | Misaligned speakers | Delay the closer speaker. Show how alignment changes across seats. |
| **EQ** | Peaks shared across seats | Cuts only |

**EQ rules [call]:** up to 6 parametric cuts, up to -12 dB each, Q from 1 to 10. Cuts come only from peaks shared by at least two thirds of 3 or more seats, because one seat alone produced false peaks in simulated healthy rooms. Narrow cuts are limited to below 200 Hz, or the Schroeder frequency if that is higher. Nothing is boosted. A dip that is narrow and changes between seats is labeled "cancellation: don't EQ this". Long decay never receives EQ as its only fix.

**Safety notes** appear with the relevant fix: overhead items need a qualified rigger, and materials in a public venue must meet local fire rules.

## 8. Accessibility and safety

Target: WCAG 2.2 AA.

- **Sight:** full screen-reader labels, a data table for every graph, color always paired with text or shape, light and dark themes, 200% zoom.
- **Hearing:** every result exists as text and graphics. No information is given by sound alone.
- **Sound as an alternative:** an optional "listen to this graph" mode plays the curve as changing pitch. It is disabled during measurement.
- **Touch and movement:** complete keyboard operation, drag actions with typed equivalents, main controls at least 44 px, reduced-motion support.
- Smell and taste have no useful role here.

**Hearing and equipment protection:** sweeps start quietly and step up only when the user confirms. A visible Stop button and the Escape key end playback at once. Sweeps fade in and out.

## 9. Data and privacy

- Audio and room data stay on the device. No account, server or analytics.
- Projects autosave in the browser and can be exported and re-imported as a file.
- A printable report lists problems, fixes and EQ/delay settings.

## 10. How it is built [call]

- TypeScript, Vite and React. Graphs are drawn on canvas with accessible text alternatives.
- The acoustics and signal math is a separate module with no interface code, so it can be tested alone.
- Current desktop versions of Chrome, Edge, Firefox and Safari. Phones can use Predict; Measure is supported on desktop only.
- Static hosting over HTTPS, which browsers require for microphone access. Netlify is the suggested host.
- Units follow the browser's region, with a feet/meters switch.

## 11. Testing

Reference values below were calculated in Wolfram on 2026-12-22 and are fixed test cases.

**Sample venue:** 15 x 10 x 4 m, speed of sound 343.2 m/s, RT60 1.2 s.

| Check | Expected |
|---|---|
| Height mode | 42.9 Hz |
| Length mode 3 and width mode 2 | both 34.3 Hz |
| Modes at or below 60 Hz (rounded to 0.1 Hz) | 30 |
| Pressure at 1.6 m ear height, 42.9 Hz | -10.2 dB relative to floor |
| Schroeder frequency | 89.4 Hz |
| Absorption at RT60 1.2 s / 0.8 s | 80.5 / 120.75 m² |

| Other checks | Expected |
|---|---|
| Speed of sound at 20 °C | 343.21 m/s |
| Travel time per meter at 20 °C | 2.914 ms |
| 120 Hz, -6 dB, Q 8 at 48 kHz: gain at 110 / 120 / 130 Hz | -2.07 / -6.00 / -2.30 dB |
| First cancellations for 1 ms offset | 500, 1500, 2500 Hz |

Measurement is tested by running sweeps through simulated rooms with known decay, delay, clock drift and noise, and confirming the app recovers those values. Simulated tests do not prove accuracy in a real room; that needs a trial in a venue, ideally beside an established tool such as Room EQ Wizard.

## 12. Build stages

1. **Predict and its fixes.** Done when the sample venue reproduces section 11 and lists the 42.9 Hz problem with ranked fixes.
2. **Measure.** Done when simulated rooms are recovered correctly and a real sweep works on a laptop.
3. **Compare, previews and report.** Done when a problem can move from Estimate to Confirmed by both, and the report prints.

Each stage is usable by itself and includes its own accessibility check.

## 13. To verify while building

These need a published source before they ship. They must not be filled in from memory.

- Absorption coefficients for each surface material.
- Recommended RT60 ranges for speech and amplified music by room size.
- Minimum panel angles for controlling flutter echo.
- Fundamental ranges for each instrument.
- Current browser behavior for turning off microphone processing.
