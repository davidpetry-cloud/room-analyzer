# Room Analyzer Stage 1 (Predict and its fixes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser app that takes a venue's dimensions, surfaces, stage, speakers and instruments, then lists likely sound problems with ranked fixes, with no microphone needed.

**Architecture:** Pure TypeScript modules do the acoustics (`src/acoustics`) and turn results into problems and fixes (`src/advice`). A React layer (`src/app`) edits one `Venue` object and renders `analyze(venue)`. The pure modules never import React or touch the DOM.

**Tech Stack:** Node 22, TypeScript 7.1.2, Vite 8.4.5, React 19.3.1, @vitejs/plugin-react 6.3.1, Vitest 5.1.2, @testing-library/react 16.3.3, @playwright/test 1.63.0 (matches the installed browser), @axe-core/playwright 4.14.1.

**Spec:** `docs/superpowers/specs/2026-12-22-room-analyzer-design.md`

**Scope:** Spec stage 1 only. Measure (stage 2) and compare, fix previews and the printed report (stage 3) get their own plans. Navigation shows only what works: Predict and Fix.

## Global Constraints

- Internal units are meters, seconds, hertz and °C. Convert only at the edges of the interface.
- Axes: `x` runs along the length from the stage wall, `y` across the width from the left wall, `z` up from the floor.
- Speed of sound: `331.3 * sqrt(1 + T/273.15)` m/s.
- Bands: 125, 250, 500, 1000, 2000, 4000 Hz.
- EQ: cuts only, up to 6 filters, up to -12 dB each, Q from 1 to 10.
- Every stage 1 result carries the label "Estimate".
- WCAG 2.2 AA. Main controls at least 44 px. Color is never the only signal. Everything works by keyboard. Respect reduced motion.
- No server, account, analytics or third-party requests at runtime. Fonts are system fonts or bundled.
- Published numbers must carry a source in the code. A number without a source is not shown to users.

## Sourced data

| Data | Source | Decision |
|---|---|---|
| Absorption coefficients | `pyroomacoustics/data/materials.json` (MIT), whose values come from the annex of Vorländer, *Auralization* | Use. Ship the MIT notice and book citation. |
| Decay target for amplified music | Adelman-Larsen, Thompson, Gade, *JASA* 127(1), 2010, abstract: best-rated halls 0.6 to 1.2 s for 1000 to 6000 m³ | Use the range only. The volume formula was seen second-hand and not confirmed, so leave it out. Outside 1000 to 6000 m³, say the study did not cover this size. |
| Panel angles | Only forum rules of thumb found | Give no degree figure. |
| Instrument ranges | Pitched: lowest and highest notes. Kick drum: published charts disagree. | Kick 60 to 100 Hz, marked approximate. No floor tom, because no reliable figure was found. |

## Review Focus

1. Shrinking the room leaves a speaker or instrument outside it: flag that item by name and leave it out of the calculation. (Task 5)
2. A dimension field is empty, half-typed or not a number: show an inline message and keep the last valid prediction on screen. (Task 7)
3. A project file is damaged or from another app: explain why it can't open and leave the current project untouched. (Task 7)
4. No speakers or instruments have been placed yet: still list standing waves, without crashing. (Task 5)
5. A very large room (60 x 40 x 15 m): results in under 200 ms, with no flood of problems. (Task 5)

## File Structure

```
src/acoustics/types.ts        shared types
src/acoustics/modes.ts        speed of sound, modes, pressure, null positions
src/acoustics/decay.ts        absorption, RT60, Schroeder frequency, panel area
src/acoustics/response.ts     low-frequency response curve
src/acoustics/paths.ts        distances, delay, reflections, wall cancellation
src/acoustics/eq.ts           peaking filter gain
src/data/materials.ts         materials with sources
src/data/instruments.ts       instrument ranges
src/data/demoVenue.ts         sample venue
src/advice/notes.ts           frequency to note name
src/advice/problems.ts        analyze(venue)
src/advice/fixes.ts           fixesFor(problem, venue)
src/app/units.ts              feet/meters parsing and formatting
src/app/storage.ts            autosave, export, import
src/app/*.tsx                 interface
e2e/*.spec.ts                 browser and accessibility tests
```

---

### Task 1: Project setup and standing waves

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/acoustics/types.ts`, `src/acoustics/modes.ts`
- Test: `src/acoustics/modes.test.ts`

**Interfaces:**
- Produces, in `types.ts`:

```ts
export type Vec3 = { x: number; y: number; z: number };
export type Room = { lengthM: number; widthM: number; heightM: number };
export type Band = 125 | 250 | 500 | 1000 | 2000 | 4000;
export type BandValues = Record<Band, number>;
export type SurfaceId = 'floor' | 'ceiling' | 'stageWall' | 'backWall' | 'leftWall' | 'rightWall';
export type Rect = { x0: number; x1: number; y0: number; y1: number };
export type Patch = { id: string; surface: SurfaceId; materialId: string; areaM2: number };
export type Speaker = { id: string; name: string; kind: 'main' | 'sub' | 'monitor'; pos: Vec3 };
export type PlacedInstrument = { id: string; instrumentId: string; pos: Vec3 };
export type Venue = {
  name: string; room: Room; irregular: boolean; temperatureC: number;
  surfaces: Record<SurfaceId, string>; patches: Patch[];
  stage: Rect & { heightM: number };
  audience: Rect & { earHeightM: number; materialId: string };
  speakers: Speaker[]; instruments: PlacedInstrument[];
  knownDecayS?: number; // user already knows the room's RT60
};
```

- Produces, in `modes.ts`:

```ts
export type Mode = { hz: number; n: [number, number, number]; kind: 'axial' | 'tangential' | 'oblique' };
export function speedOfSound(temperatureC: number): number;
export function roomModes(room: Room, c: number, maxHz: number): Mode[]; // ascending
export function modePressure(mode: Mode, room: Room, p: Vec3): number;   // 0..1
export function nullPositions(dimensionM: number, order: number): number[];
```

- [ ] **Step 1: Scaffold.** Run `git init`, add the pinned versions above, and define the scripts `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`) and `e2e` (`playwright test`). Turn on TypeScript `strict`.
- [ ] **Step 2: Write the failing tests** (room 15 x 10 x 4, `c = 343.2`)

```ts
expect(speedOfSound(20)).toBeCloseTo(343.21, 2);
const modes = roomModes(room, 343.2, 60.04);
expect(modes).toHaveLength(30);
const find = (n: number[]) => modes.find(m => m.n.join() === n.join())!;
expect(find([0,0,1]).hz).toBeCloseTo(42.9, 1);
expect(find([3,0,0]).hz).toBeCloseTo(34.32, 2);
expect(find([0,2,0]).hz).toBeCloseTo(34.32, 2);
expect(find([0,0,1]).kind).toBe('axial');
expect(20 * Math.log10(modePressure(find([0,0,1]), room, {x:5,y:5,z:1.6}))).toBeCloseTo(-10.2, 1);
expect(nullPositions(15, 3)).toEqual([2.5, 7.5, 12.5]);
expect(nullPositions(4, 1)).toEqual([2]);
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, functions not defined.
- [ ] **Step 4: Implement `modes.ts`.** `hz = c/2 * sqrt((nx/L)² + (ny/W)² + (nz/H)²)`; leave out (0,0,0). Null positions are `(2k+1) * D / (2n)`.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: project setup and room mode calculations`

### Task 2: Materials and decay time

**Files:**
- Create: `src/data/materials.ts`, `src/acoustics/decay.ts`, `THIRD_PARTY_NOTICES.md`
- Test: `src/acoustics/decay.test.ts`

**Interfaces:**
- Consumes: `Venue`, `Room`, `BandValues`, `SurfaceId`
- Produces:

```ts
// materials.ts
export type Material = { id: string; label: string; group: string; alpha: BandValues };
export const MATERIALS: Record<string, Material>;
// decay.ts
export const BANDS: readonly Band[];
export function surfaceAreaM2(room: Room, s: SurfaceId): number;
export function surfaceAlpha(venue: Venue, s: SurfaceId): BandValues; // average including patches
export function decayTimes(venue: Venue): BandValues;                 // seconds
export function midDecay(venue: Venue): number;                       // mean of 500 and 1000 Hz
export function schroederHz(decayS: number, volumeM3: number): number;
export function absorptionNeededM2(volumeM3: number, nowS: number, targetS: number): number;
export function panelAreaM2(extraAbsorptionM2: number, panelAlpha: number, replacedAlpha: number): number;
```

- [ ] **Step 1: Write the failing tests.** Venue A is 15 x 10 x 4 with every surface `hard_surface` and no audience area. Venue B adds a 72 m² audience of `audience_2_m2`.

```ts
expect(decayTimes(venueA)[125]).toBeCloseTo(9.66, 2);
expect(decayTimes(venueA)[1000]).toBeCloseTo(6.44, 2);
expect(decayTimes(venueB)[1000]).toBeCloseTo(1.148, 3);            // Sabine: average absorption 0.168
expect(decayTimes({ ...venueB, knownDecayS: 1.2 })[125]).toBe(1.2);
expect(schroederHz(1.2, 600)).toBeCloseTo(89.4, 1);
expect(absorptionNeededM2(600, 1.2, 0.8)).toBeCloseTo(40.25, 2);
expect(panelAreaM2(40.25, 0.9, 0)).toBeCloseTo(44.7, 1);
```

Also test a room whose average absorption is above 0.2, asserting the result equals `0.161V / (-S ln(1 - average))`, and that patches larger than their surface are limited to its area.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Create `materials.ts`** from `https://raw.githubusercontent.com/LCAV/pyroomacoustics/master/pyroomacoustics/data/materials.json`, dropping the 8 kHz column. Include these ids: `hard_surface`, `brickwork`, `unpainted_concrete`, `concrete_floor`, `plasterboard`, `wooden_lining`, `glass_window`, `stage_floor`, `audience_floor`, `carpet_thin`, `curtains_cotton_0.5`, `curtains_velvet`, `chairs_wooden`, `audience_1_m2`, `audience_2_m2`, `ceiling_plasterboard`, `ceiling_fissured_tile`, `rockwool_50mm_40kgm3`, `mineral_wool_50mm_70kgm3`, `panel_fabric_covered_6pcf`. Record the source in a header comment. Put the MIT notice and the Vorländer citation in `THIRD_PARTY_NOTICES.md`.
- [ ] **Step 4: Implement `decay.ts`.** Treat the audience as a floor patch. Use Sabine, or Eyring when average absorption is above 0.2. `knownDecayS` overrides every band.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: sourced materials and decay time`

### Task 3: Response, reflections, delay and EQ math

**Files:**
- Create: `src/acoustics/response.ts`, `src/acoustics/paths.ts`, `src/acoustics/eq.ts`
- Test: one `.test.ts` beside each

**Interfaces:**
- Consumes: `roomModes`, `modePressure`, `Venue`, `SurfaceId`
- Produces:

```ts
// response.ts
export type Point = { hz: number; db: number };
export function lowResponse(room: Room, c: number, decayS: number, source: Vec3, listener: Vec3, maxHz: number): Point[];
// paths.ts
export function distance(a: Vec3, b: Vec3): number;
export function delayMs(nearM: number, farM: number, c: number): number;
export type Reflection = { surface: SurfaceId; extraMs: number; relativeDb: number };
export function firstReflections(room: Room, c: number, source: Vec3, listener: Vec3): Reflection[];
export function wallCancellationHz(distanceM: number, c: number): number;
export function combNulls(offsetMs: number, count: number): number[];
// eq.ts
export type PeakFilter = { hz: number; gainDb: number; q: number };
export function peakGainDb(f: PeakFilter, atHz: number, sampleRate: number): number;
```

- [ ] **Step 1: Write the failing tests**

```ts
const cut = { hz: 120, gainDb: -6, q: 8 };
expect(peakGainDb(cut, 110, 48000)).toBeCloseTo(-2.07, 2);
expect(peakGainDb(cut, 120, 48000)).toBeCloseTo(-6, 2);
expect(peakGainDb(cut, 130, 48000)).toBeCloseTo(-2.30, 2);
expect(delayMs(0, 1, 343.2146)).toBeCloseTo(2.914, 3);
expect(combNulls(1, 3)).toEqual([500, 1500, 2500]);
expect(wallCancellationHz(1, 343.2)).toBeCloseTo(85.8, 1);
const back = firstReflections(room, 343.2, {x:3,y:1.5,z:2.5}, {x:9.5,y:5,z:1.6}).find(r => r.surface === 'backWall')!;
expect(back.extraMs).toBeCloseTo(30.4, 1);
expect(back.relativeDb).toBeCloseTo(-7.6, 1);
```

For `lowResponse`, in the 15 x 10 x 4 room with decay 1.2 s: swapping source and listener gives the same curve within 1e-6 dB; the power average over the curve is 0 dB. In a 4 x 3.1 x 2.4 m room with decay 1.2 s, `maxHz` 80 and both points at (0,0,0), there is a local maximum within 0.5 Hz of 42.9. (The larger venue can't be used for this: its overlapping modes shift the visible peaks.)

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The filter is the standard RBJ peaking biquad, evaluated on the unit circle. Reflections mirror the source across each surface; level is the distance ratio only. The response is:

```ts
// 20 Hz to maxHz in 0.25 Hz steps; modes up to 1.5 * maxHz, plus (0,0,0) with resonance 0
// weight = 2^(number of nonzero orders); psi = signed product of cosines
// sum += weight * psi(source) * psi(listener) / complex(fn² - f², f * fn / Q), with Q = fn * decayS / 2.2
// db = 20*log10(|sum|), then shift the curve so its power average is 0 dB
```

- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: response, reflection, delay and EQ math`

### Task 4: Instruments, notes and the sample venue

**Files:**
- Create: `src/data/instruments.ts`, `src/data/demoVenue.ts`, `src/advice/notes.ts`
- Test: `src/advice/notes.test.ts`

**Interfaces:**
- Produces:

```ts
export type Instrument = { id: string; label: string; lowHz: number; highHz: number; approximate: boolean };
export const INSTRUMENTS: Record<string, Instrument>;
export const demoVenue: Venue;
export function nearestNote(hz: number): { name: string; hz: number }; // A4 = 440
export function instrumentsAt(hz: number, venue: Venue): Instrument[];
```

The spec's quarter-tone rule always finds a note, because notes sit a half-tone apart. The real test is therefore whether the **nearest note** lies inside the instrument's range.

- [ ] **Step 1: Write the failing tests**

```ts
expect(nearestNote(42.9).name).toBe('F1');
expect(nearestNote(42.9).hz).toBeCloseTo(43.65, 2);
expect(instrumentsAt(42.9, demoVenue).map(i => i.id)).toEqual(['bass4']);
expect(instrumentsAt(34.3, demoVenue)).toEqual([]);
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Ranges in Hz: `bass4` 41.2 to 261.6, `bass5` 30.9 to 261.6, `doubleBass` 41.2 to 261.6, `kick` 60 to 100 (approximate), `guitar` 82.4 to 1318.5, `piano` 27.5 to 4186, `cello` 65.4 to 698.5, `lowVoice` 85 to 500 (approximate), `highVoice` 165 to 1000 (approximate). Allow 0.1 Hz at range edges for rounding.

Sample venue: 15 x 10 x 4 m, 20 °C, `knownDecayS` 1.2, walls `brickwork`, floor `concrete_floor`, ceiling `ceiling_plasterboard`. Stage x 0 to 4, y 1 to 9, height 1. Audience x 5 to 14, y 1 to 9, ear height 1.6, `audience_2_m2`. Mains at (3, 1.5, 2.5) and (3, 8.5, 2.5). Subs at (2, 3.5, 0.3) and (2, 6.5, 0.3). `bass4` at (1.5, 3, 1.5), `kick` at (1.5, 5, 1.2), `guitar` at (1.5, 7, 1.5), `lowVoice` at (3, 5, 2.6).

- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: instruments and sample venue`

### Task 5: Find and rank problems

**Files:**
- Create: `src/advice/problems.ts`
- Test: `src/advice/problems.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1 to 4
- Produces:

```ts
export type Severity = 'High' | 'Medium' | 'Low';
export type ProblemKind = 'standingWave' | 'wallCancellation' | 'flutter' | 'lateEcho' | 'longDecay' | 'timing';
export type Problem = {
  id: string; kind: ProblemKind; severity: Severity; title: string; cause: string; who: string;
  confidence: 'Estimate'; hz?: number; modes?: Mode[]; note?: string; instruments: string[];
  surfaces: SurfaceId[]; itemIds: string[]; values: Record<string, number>;
};
export type Analysis = { problems: Problem[]; warnings: string[]; decay: BandValues; schroederHz: number; c: number };
export function analyze(venue: Venue): Analysis;
```

**Rules**

| Kind | Reported when | Severity |
|---|---|---|
| `standingWave` | Axial modes from 20 Hz to the Schroeder frequency. Merge modes within 0.1 Hz. | Score, below |
| `wallCancellation` | For each main, nearest wall gives 40 to 300 Hz | Medium |
| `flutter` | Two opposite surfaces both average under 0.1 absorption at 1 and 2 kHz | Medium |
| `lateEcho` | A main's first reflection reaches the audience center over 50 ms late and within 10 dB | High |
| `longDecay` | Mid decay above 1.2 s, or 125 Hz above 1.2 times mid | High above 1.8 s, otherwise Medium |
| `timing` | A main and any other main or sub differ by over 1 ms at the audience center | Medium |

Standing-wave score: start at 1; add 2 if an instrument matches; add 1 if another axial mode lies within one bandwidth (`2.2 / decay`); add 1 if any speaker or instrument sits where pressure is 0.7 or more; add 1 if at least half of a 6 x 4 grid of audience positions is within 3 dB of the maximum. High is 4 or more, Medium 2 to 3, Low 1. Sort by severity, then score, then frequency. Mode bandwidth uses the 125 Hz decay time.

Clip the stage and audience areas to the room and warn when that happens. If no audience area is left, use the center of the room at ear height as the only listening position.

- [ ] **Step 1: Write the failing tests**

```ts
const result = analyze(demoVenue);
const waves = result.problems.filter(p => p.kind === 'standingWave');
expect(waves.map(p => Math.round(p.hz! * 10) / 10).sort((a, b) => a - b))
  .toEqual([22.9, 34.3, 42.9, 45.8, 51.5, 57.2, 68.6, 80.1, 85.8]);
const boom = waves.find(p => Math.abs(p.hz! - 42.9) < 0.1)!;
expect(boom).toMatchObject({ severity: 'High', note: 'F1', instruments: ['bass4'], confidence: 'Estimate' });
expect(boom.values.audienceDb).toBeCloseTo(-10.2, 1);
expect(waves.find(p => Math.abs(p.hz! - 34.3) < 0.1)!.modes).toHaveLength(2);
```

Add one test per remaining rule, using a venue that triggers it and one that does not. Then the Review Focus tests:

```ts
// item outside the room
const small = { ...demoVenue, room: { ...demoVenue.room, lengthM: 2.5 } };
expect(analyze(small).warnings.some(w => w.includes('Left main'))).toBe(true);
// nothing placed
expect(analyze({ ...demoVenue, speakers: [], instruments: [] }).problems.length).toBeGreaterThan(0);
// very large room
const t = performance.now();
const big = analyze({ ...demoVenue, room: { lengthM: 60, widthM: 40, heightM: 15 } });
expect(performance.now() - t).toBeLessThan(200);
expect(big.problems.length).toBeLessThanOrEqual(40);
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `analyze`.** Name speakers "Left main", "Right main", "Left sub" and "Right sub" in the sample venue. An irregular room adds the warning "This room isn't a simple box, so treat these results as rough guidance."
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: problem detection and ranking`

### Task 6: Ranked fixes

**Files:**
- Create: `src/advice/fixes.ts`
- Test: `src/advice/fixes.test.ts`

**Interfaces:**
- Consumes: `Problem`, `analyze`, `nullPositions`, `absorptionNeededM2`, `panelAreaM2`, `MATERIALS`
- Produces:

```ts
export type FixKind = 'placement' | 'materials' | 'angles' | 'delay' | 'eq';
export type Fix = {
  kind: FixKind; recommended: boolean; action: string; effect: string; limits: string;
  safety: string[]; eq?: PeakFilter; delayMs?: number; panelAreaM2?: number;
};
export function fixesFor(problem: Problem, venue: Venue, analysis: Analysis): Fix[];
```

**Rules.** Always return fixes in `FixKind` order.

| Problem | Fixes |
|---|---|
| `standingWave` | placement, materials, angles (`recommended: false`), eq |
| `wallCancellation` | placement, materials. Text includes "Don't EQ this". |
| `flutter` | materials, angles |
| `lateEcho` | materials, angles |
| `longDecay` | materials |
| `timing` | placement, delay (on the closer speaker) |

- Standing-wave placement gives null positions inside the room, in the user's units, for the mode's axis. For height modes it says moving the speaker up is rarely practical and points to materials.
- Materials for a mode: recommend porous absorption only when a quarter wavelength is 0.6 m or less. Otherwise recommend bass traps tuned to that frequency, at the two surfaces that create it.
- Standing-wave EQ: gain is minus the predicted peak at the audience center, limited to -3 to -12 dB; Q is `hz * decay / 2.2`, limited to 1 to 10. Its limits text says nearby standing waves can shift the real peak by a few Hz, that the cut also thins the bass where it wasn't booming, and that it should be measured before use.
- Angle text gives no degree figure.
- Long-decay materials give panel area for the published target range, using `panel_fabric_covered_6pcf`, less the absorption of the surface being covered.
- Safety text: "Have a qualified rigger install anything overhead." for ceiling work, and "Check that materials meet local fire rules for public venues." for all materials.

- [ ] **Step 1: Write the failing tests**

```ts
const fixes = fixesFor(boom, demoVenue, result);
expect(fixes.map(f => f.kind)).toEqual(['placement', 'materials', 'angles', 'eq']);
expect(fixes[1].action).toMatch(/tuned/i);
expect(fixes[1].safety).toContain('Have a qualified rigger install anything overhead.');
expect(fixes[2].recommended).toBe(false);
expect(fixes[3].eq!.q).toBe(10);
expect(fixes[3].eq!.gainDb).toBeLessThanOrEqual(-3);
expect(fixes[3].eq!.gainDb).toBeGreaterThanOrEqual(-12);
```

Also assert, over every problem in the sample venue and in each Task 5 trigger venue: no `eq.gainDb` is above 0; `longDecay` and `wallCancellation` have no `eq` fix; no text matches `/\d+\s*(°|degrees)/`; and a timing fix delays the closer speaker by the calculated difference.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `fixesFor`.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: ranked fixes`

### Task 7: App shell, room form, units and saving

**Files:**
- Create: `src/app/main.tsx`, `src/app/App.tsx`, `src/app/RoomForm.tsx`, `src/app/PlacementTable.tsx`, `src/app/units.ts`, `src/app/storage.ts`, `src/app/styles.css`
- Test: `src/app/units.test.ts`, `src/app/storage.test.ts`, `src/app/RoomForm.test.tsx`

**Interfaces:**
- Consumes: `Venue`, `analyze`, `demoVenue`, `MATERIALS`, `INSTRUMENTS`
- Produces:

```ts
export type Units = 'm' | 'ft';
export function defaultUnits(locale: string): Units;                    // 'ft' for en-US, otherwise 'm'
export function parseLength(text: string, units: Units): number | null; // meters
export function formatLength(m: number, units: Units): string;
export function exportProject(v: Venue): string;                        // JSON with { app: 'room-analyzer', version: 1, venue }
export function importProject(text: string): { ok: true; venue: Venue } | { ok: false; reason: string };
```

- [ ] **Step 1: Write the failing tests**

```ts
expect(parseLength("49' 2\"", 'ft')).toBeCloseTo(14.99, 2);
expect(parseLength('49.2', 'ft')).toBeCloseTo(15, 1);
expect(parseLength('4,5', 'm')).toBeCloseTo(4.5, 3);
expect(parseLength('', 'm')).toBeNull();
expect(parseLength('abc', 'm')).toBeNull();
expect(importProject(exportProject(demoVenue))).toEqual({ ok: true, venue: demoVenue });
expect(importProject('{broken').ok).toBe(false);
expect(importProject('{"app":"other"}').ok).toBe(false);
```

`RoomForm` tests: clearing Length shows "Enter a length between 2 and 60 m (6.6 and 197 ft)." tied to the field with `aria-describedby`, and the problem count on screen does not change. A failed import shows the reason and keeps the current venue name.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Length and width accept 2 to 60 m, height 2 to 20 m, temperature 0 to 45 °C, known decay 0.2 to 10 s or blank. `importProject` checks every field and these ranges. Autosave to `localStorage` 500 ms after a change; if storage is unavailable, show "Autosave is off in this browser. Export your project to keep it." `PlacementTable` lets speakers and instruments be added, named, removed and positioned by typed values.
- [ ] **Step 4: Visual design.** Use the `frontend-design` skill. Requirements: the layout in spec section 4, light and dark themes, usable at 200% zoom and at 360 px width.
- [ ] **Step 5: Run `npm test && npm run build`.** Expected: PASS and a clean build.
- [ ] **Step 6: Commit** `feat: room form, units and saving`

### Task 8: Problem list and fixes

**Files:**
- Create: `src/app/ProblemList.tsx`, `src/app/FixPanel.tsx`
- Modify: `src/app/App.tsx`
- Test: `src/app/ProblemList.test.tsx`

**Interfaces:**
- Consumes: `Analysis`, `Problem`, `fixesFor`
- Produces: `<ProblemList analysis selectedId onSelect />`, `<FixPanel problem venue analysis units />`

- [ ] **Step 1: Write the failing tests.** With the sample venue: each item shows its severity word, "Estimate", cause and who hears it; choosing the 42.9 Hz problem moves focus to a heading naming it; fixes appear as an ordered list with placement first; the angles entry reads "Won't solve this"; Low problems sit behind a "Show low-priority problems" button with `aria-expanded`; changing the room announces the new problem count through a polite live region.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement both components.** An empty list reads "No likely problems found. Measure the room to be sure."
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: problem list and fixes`

### Task 9: Room views, response graph and listening mode

**Files:**
- Create: `src/app/RoomView.tsx`, `src/app/ResponseGraph.tsx`, `src/app/sonify.ts`
- Modify: `src/app/App.tsx`
- Test: `src/app/sonify.test.ts`, `src/app/ResponseGraph.test.tsx`

**Interfaces:**
- Consumes: `modePressure`, `lowResponse`, `Point`
- Produces:

```ts
export function curveToTones(points: Point[], seconds: number): { t: number; pitchHz: number }[];
```

`<RoomView venue selectedProblem onMove />` draws top and side views, with a pressure map for the selected standing wave. `<ResponseGraph points problems summary />` draws the curve, a one-sentence summary and a data table.

- [ ] **Step 1: Write the failing tests.** `curveToTones`: the lowest level maps to 220 Hz, the highest to 880 Hz, and times run from 0 to `seconds`. `ResponseGraph`: the summary names the largest peak in Hz, and the table is reachable by keyboard and has one row per third-octave step.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the `dataviz` skill for graph color and marks. The pressure map uses a sequential color scale plus labeled contour lines. Items can be dragged, moved with arrow keys in 0.1 m steps, or edited in `PlacementTable`. The curve uses the first subwoofer, or else the first main, and the audience center; with no speakers, show "Add a speaker to see this graph." Playback starts only on a button press, at a peak level of 0.1, fades in and out over 50 ms, and stops with the Stop button or Escape.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: room views and response graph`

### Task 10: Full check in a real browser

**Files:**
- Create: `playwright.config.ts`, `e2e/predict.spec.ts`, `e2e/accessibility.spec.ts`, `README.md`

- [ ] **Step 1: Write the browser tests**
  - Load the sample room, open the 42.9 Hz problem, and see placement, materials and EQ advice.
  - Do the same using only the keyboard.
  - Switch to meters: the height reads "4 m". Switch to feet: "13.1 ft".
  - Export, reload with storage cleared, import, and see the same problems.
  - No request leaves the app's own origin.
  - axe reports no WCAG A or AA violations in light and dark themes, at 1280 px and 360 px widths.
- [ ] **Step 2: Run `npm run e2e -- --trace off`.** Fix any failure in the task that owns the code. Expected: PASS.
- [ ] **Step 3: Review by hand** with screenshots in both themes and widths: no overlap, clipped text or invisible focus ring.
- [ ] **Step 4: Write `README.md`:** what it does, how to run it, what it can't do, and data sources.
- [ ] **Step 5: Run `npm test && npm run build && npm run e2e -- --trace off`.** Expected: all PASS.
- [ ] **Step 6: Commit** `test: browser and accessibility checks`
