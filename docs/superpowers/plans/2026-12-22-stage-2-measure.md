# Room Analyzer Stage 2 (Measure) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure a real room with a laptop and a microphone, then say in plain language what needs EQ, delay, treatment, or nothing.

**Architecture:** Pure signal math lives in `src/measure` (no React, no browser APIs). `src/audio` is the only code that touches the microphone and speakers; it hands finished recordings to a Web Worker that runs the math. `src/advice/measured.ts` turns results into findings, and `src/app/measure` shows them in a new Measure view.

**Tech Stack:** The versions already pinned in `package.json`. No new dependencies. Browser APIs: `getUserMedia`, `AudioWorklet`, `AnalyserNode`, module workers.

**Spec:** `docs/superpowers/specs/2026-12-22-room-analyzer-design.md` (sections 6 to 9 and 11)

**Scope:** Spec stage 2. Comparing prediction with measurement ("Confirmed by both"), fix previews and the printed report are stage 3.

## Changes to the approved design

These need the owner's approval. Task 5 updates the spec to match.

1. **EQ advice needs at least 3 seats.** In simulated healthy rooms, one seat produced about 1 false EQ cut per test; three seats produced about 0.1.
2. **Narrow EQ cuts are allowed up to 200 Hz, or the Schroeder frequency if that is higher.** The design stopped at the Schroeder frequency (89 Hz in the sample venue), which missed a 120 Hz boom in 10 of 10 simulated tests. With this change it was found in 10 of 10.
3. **Subwoofers are not timed.** The first arrival of a sub limited to 100 Hz came out 4.6 ms wrong. The app says it can't time them.

## Global Constraints

- Everything in `CLAUDE.md` applies: privacy, sources, honest advice, accessibility, tests first, plain wording.
- The content security policy stays exactly as it is. Capture, the worklet and a worker were tested under it in Chromium.
- Audio is never saved, exported or sent. A recording is dropped as soon as it is analyzed; only results are kept.
- The microphone turns on only when the user presses a button. "Microphone is on" stays visible until it is off. Leaving the Measure view turns it off.
- Sweeps start at -40 dBFS peak, and only the user can raise the level, one 6 dB step at a time, up to -10 dBFS: `[-40, -34, -28, -22, -16, -10]`. Opening the Measure view always resets to -40.
- Stop and the Escape key silence playback within 50 ms. Sweeps fade in and out.
- Every result is labeled "Measured", or "Simulated" for sample data. Without a calibration file, results say "Uncalibrated microphone".
- Levels are relative. Never call them SPL.
- At most 8 seats. EQ: cuts only, up to 6, up to -12 dB, Q 1 to 10.
- Never use `exact` in microphone constraints. Safari can reject it.

## Evidence behind the numbers

Throwaway simulations and a Chromium test on 2026-12-22. They don't prove accuracy in a real room.

| Question | Result | Decision |
|---|---|---|
| Does clock drift matter? | 100 ppm drift moved a 9.9 ms offset to 9.1 ms. With two-chirp correction: 9.899 ms. | Always correct |
| How quiet is too quiet? | Sweep 23 dB above the noise: all bands usable. 13 dB: only 125 to 500 Hz. | Below 15 dB, ask for a repeat |
| Louder reflection after the direct sound? | First sample within 10 dB of the peak found the true arrival. | Use that rule |
| Analysis time | 1 to 4 seconds | Run it in a worker |
| Can browsers switch off processing? | [MDN data](https://github.com/mdn/browser-compat-data) 8.1.14: Safari supports the echo setting only, not noise suppression or automatic gain. | Read back the settings. Warn if on; say "can't confirm" if missing. |
| Safari with echo cancellation off | [Reported](https://bugs.webkit.org/show_bug.cgi?id=281978) to give left-channel audio only | Record channel 0 only |
| Decay fit ranges | T30 fits -5 to -35 dB, T20 fits -5 to -25 dB ([Siemens](https://community.sw.siemens.com/articles/en_US/Knowledge/T60-Reverberation-Times-in-Simcenter-Testlab), [AIJ](https://news-sv.aij.or.jp/kankyo/s24/benchmark/column1/column1.html)) | As the spec says: 45 dB range for T30, 35 dB for T20 |

## Review Focus

1. The mixer sums left and right to mono, so both sweeps come from the same speakers: warn that the sides sounded identical instead of reporting perfect timing. (Task 3)
2. Permission is refused, there is no microphone, or it is unplugged mid-sweep: stop the sound, say what happened and what to do, and keep earlier results. (Tasks 6, 7)
3. A Bluetooth or conferencing microphone records near-silence or heavily processed sound: refuse the result and say why. (Tasks 4, 6)
4. A Stage 1 project file is opened in Stage 2, or browser storage is full: the project opens, and a failed save is announced. (Task 5)
5. The user leaves the Measure view, or presses Escape, in the middle of a sweep: sound and microphone both stop, and no half result is saved. (Tasks 6, 7)

## File Structure

```
src/measure/types.ts            result types and constants
src/measure/fft.ts              forward and inverse FFT
src/measure/signals.ts          sweep, chirp, seat and pair playback timelines
src/measure/impulse.ts          deconvolution, first arrival, resampling
src/measure/curves.ts           level, phase, waterfall, seat averaging
src/measure/decay.ts            octave bands, T30 and T20
src/measure/timing.ts           offset between two speakers, with drift correction
src/measure/calibration.ts      calibration file parsing
src/measure/quality.ts          clipping, noise, silence
src/measure/analyze.ts          recording to SeatResult or PairResult
src/measure/simulate.ts         simulated rooms, for tests and sample data
src/advice/measured.ts          results to findings
src/audio/microphone.ts         permission, settings check, errors
src/audio/session.ts            plays a timeline while recording
src/audio/analysis.worker.ts    runs analyze.ts off the main thread
public/recorder.js              audio worklet, served as its own file
src/app/measure/*.tsx           Measure view
e2e/simulatedRoom.ts            routes the page's own sound back as a fake microphone
```

---

### Task 1: Sweeps, FFT and impulse response

**Files:** Create `src/measure/{types,fft,signals,impulse,simulate}.ts`. Test: `src/measure/impulse.test.ts`, `src/measure/signals.test.ts`

**Interfaces, produced:**

```ts
// types.ts
export type Recording = { samples: Float32Array; sampleRate: number };
export type Side = 'left' | 'right';
export type Output = Side | 'both';
export const LEVELS_DBFS = [-40, -34, -28, -22, -16, -10] as const;
export const SWEEP = { fromHz: 20, toHz: 20000, seconds: 6 };
export const CHIRP = { fromHz: 500, toHz: 8000, seconds: 0.25 };
// fft.ts: in place, length must be a power of 2
export function fft(re: Float64Array, im: Float64Array, inverse?: boolean): void;
// signals.ts
export function sweep(sampleRate: number, s: { fromHz: number; toHz: number; seconds: number }): Float64Array; // peak 1, faded ends
export type Timeline = { left: Float32Array; right: Float32Array; sampleRate: number; marks: Record<string, number> }; // marks are sample indexes
export function seatTimeline(sampleRate: number, output: Output, levelDb: number, tailS: number): Timeline; // marks: sweep
export function pairTimeline(sampleRate: number, levelDb: number): Timeline;  // marks: chirp1, left, right, chirp2
// impulse.ts
export function deconvolve(recorded: ArrayLike<number>, played: ArrayLike<number>, sampleRate: number): Float64Array; // 20 Hz to 20 kHz only
export function firstArrival(impulse: Float64Array): number;                  // fractional sample index
export function resample(x: ArrayLike<number>, ratio: number): Float64Array;  // windowed sinc
// simulate.ts
export type SimRoom = { delayMs: number; decayS: number; modes?: { hz: number; gainDb: number; decayS: number }[]; echo?: { ms: number; gainDb: number }; seed: number };
export function simulatedImpulse(room: SimRoom, sampleRate: number, seconds: number): Float64Array;
export function simulateRecording(t: Timeline, rooms: Record<Side, SimRoom>, o: { noise: number; driftPpm: number; seed: number }): Recording;
```

Seat timeline: 1 s of silence (for the noise reading), a 6 s sweep, then a tail of 1.5 × the predicted decay, kept between 2 and 6 s. Pair timeline: 0.5 s, chirp on the left, 2 s gap, left sweep, 2 s gap, right sweep, 2 s gap, chirp on the left, 2 s. `simulate.ts` uses a seeded generator so tests repeat exactly.

- [ ] **Step 1: Write the failing tests**

```ts
it('inverts itself', …)                    // fft then inverse returns a seeded 1024-sample signal within 1e-9
it('starts and ends silent', …)            // sweep first and last sample: |v| < 1e-3; max |v| between 0.99 and 1
it('reaches 632.5 Hz halfway', …)          // zero crossings in a 20 ms window at 3.0 s give 632.5 Hz ± 5%
it('plays only on the chosen side', …)     // seatTimeline('left').right is all zeros; 'both' has equal sides
it('never exceeds the chosen level', …)    // -40 dBFS: max |v| <= 0.01 in both timelines
it('recovers a pure delay', …)             // delay 20 ms, no tail: firstArrival / sampleRate = 0.02 ± 0.00002
it('finds the direct sound before a louder echo', …) // echo { ms: 8, gainDb: 3 }, noise 3e-3: 20 ms ± 0.05
it('undoes a small speed change', …)       // resample by 1.0001 then 1/1.0001 matches a 1 kHz sine within 1e-3 away from the ends
```

- [ ] **Step 2: Run** `npx vitest run src/measure`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** `deconvolve` divides spectra, `R·conj(P) / (|P|² + 1e-6·|P|²)` inside the sweep's range and zero outside it. `firstArrival` takes the first sample within 10 dB of the largest, climbs to that local peak, then refines it with a parabola.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: sweep signals and impulse response`

### Task 2: Frequency, phase, waterfall and decay

**Files:** Create `src/measure/{curves,decay,calibration}.ts`. Test: one test file for each.

**Interfaces, consumed:** Task 1. `Band` and `BandValues` from `src/acoustics/types.ts`.
**Produced:**

```ts
export const GRID: readonly number[];      // 240 points, 20 * 2 ** (i / 24)
export function levels(impulse: Float64Array, sampleRate: number): number[];            // dB on GRID, median 0
export function phase(impulse: Float64Array, arrival: number, sampleRate: number, levelDb: number[]): (number | null)[]; // -180 to 180
export type Waterfall = { stepMs: 50; hz: number[]; db: number[][] };                    // 16 slices, 60 points at 1/6 octave
export function waterfall(impulse: Float64Array, arrival: number, sampleRate: number): Waterfall;
export function averageLevels(seats: number[][]): number[];                              // power average
export type MeasuredDecay = { seconds: number; method: 'T30' | 'T20' } | null;           // null: not enough signal
export function measuredDecay(impulse: Float64Array, arrival: number, sampleRate: number): Record<Band, MeasuredDecay>;
export type Calibration = { name: string; points: { hz: number; db: number }[] };
export function parseCalibration(name: string, text: string): { ok: true; calibration: Calibration } | { ok: false; reason: string };
export function applyCalibration(levelDb: number[], c: Calibration): number[];           // subtracts the microphone's own response
```

- [ ] **Step 1: Write the failing tests**

```ts
it('shows a known peak and dip', …)        // peaking filters +6 dB 120 Hz Q 8 and -8 dB 2 kHz Q 4: 120 Hz +6 ± 0.5, 110 Hz +2.07 ± 0.5, 2 kHz -8 ± 1.2
it('reads flat phase after removing travel time', …) // pure 20 ms delay: every |phase| from 50 Hz to 10 kHz < 5°
it('hides phase where there is too little signal', …) // levels more than 20 dB below the median give null
it('shows a boom ringing on', …)           // mode 42.9 Hz +12 dB 2.0 s in a 0.4 s room: slice at 500 ms is 15 ± 2 dB below slice 0 at 42.9 Hz, and at least 30 dB down at 1 kHz
it.each([0.4, 1.2, 2.5])('recovers a %s s decay', …) // each band within 10%, 125 and 250 Hz within 20%, method T30
it('falls back to T20, then to nothing', …) // noise raised until the range is 35 to 45 dB gives T20; below 35 dB gives null
it('reads tab, space, comma and semicolon files with comments', …) // '* note', '"Sens Factor =-1.2dB"', '20\t-1.5', '1000, 0.0', '20000; 2.5 0'
it('subtracts the microphone response', …) // +2.5 dB at 20 kHz in the file lowers the 20 kHz level by 2.5; values between points use log frequency
it.each(['', 'hello', '20 -99\n1000 0'])('rejects %j', …) // fewer than 2 valid rows, or any value beyond ±30 dB
```

- [ ] **Step 2: Run** `npx vitest run src/measure`. Expected: FAIL.
- [ ] **Step 3: Implement.** Decay per octave band: filter in the frequency domain, estimate noise from the last 15%, stop integrating where the level is within 3 dB of the noise, subtract the noise, integrate backwards, fit a line. Range is the peak 20 ms block over the noise. Waterfall slice *k* is the spectrum of the impulse response from *k* × 50 ms to its end, relative to the loudest point of slice 0.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: measured response, phase, waterfall and decay`

### Task 3: Timing between two speakers

**Files:** Create `src/measure/timing.ts`. Test: `src/measure/timing.test.ts`

**Produced:**

```ts
export type PairTiming =
  | { ok: true; offsetMs: number; driftPpm: number; identical: boolean } // positive: the right speaker arrives later
  | { ok: false; reason: 'noChirp' | 'drift' | 'subwoofer' };
export function pairTiming(r: Recording, t: Timeline): PairTiming;
```

- [ ] **Step 1: Write the failing tests**

```ts
it.each([[0, 9.9], [100, 9.9], [-200, 9.9], [100, 0.35], [100, -4.2]])('at %s ppm drift recovers %s ms', …) // ± 0.05 ms, noise 1e-3, 1.2 s decay
it('does not depend on playback delay', …) // recording starting 40 or 400 ms late gives the same offset
it('notices when both sides are the same speaker', …) // identical rooms and seeds: identical true
it('does not call two aligned speakers identical', …) // same delay, different room seeds: identical false
it('refuses to time a subwoofer', …)       // one side low-passed at 100 Hz: reason 'subwoofer'
it('reports a missing chirp', …)           // noise only: reason 'noChirp'
it('rejects impossible drift', …)          // 800 ppm: reason 'drift'
```

- [ ] **Step 2: Run** `npx vitest run src/measure/timing.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Find both chirps by cross-correlation; a chirp counts only if its peak is 8 times the correlation's RMS. Their spacing gives the drift; reject beyond 500 ppm. Resample, deconvolve each side, subtract first arrivals. "Subwoofer": average level from 1 to 4 kHz more than 20 dB below that side's loudest. "Identical": offset under 0.02 ms and the first 200 ms of both impulse responses correlate above 0.99.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: drift-corrected speaker timing`

### Task 4: Quality checks and one-call analysis

**Files:** Create `src/measure/{quality,analyze}.ts`. Test: `src/measure/analyze.test.ts`

**Produced:**

```ts
export type QualityIssue = 'silent' | 'clipped' | 'noisy';
export type SeatResult = {
  id: string; name: string; output: Output; source: 'measured' | 'simulated'; calibrated: boolean; signalToNoiseDb: number;
  levelDb: number[]; phaseDeg: (number | null)[]; impulse: number[]; // impulse: 200 ms from 5 ms before arrival, peak per 0.5 ms, largest = 1
  waterfall: Waterfall; decay: Record<Band, MeasuredDecay>;
};
export type PairResult = { id: string; name: string; source: 'measured' | 'simulated'; timing: Extract<PairTiming, { ok: true }> };
export type Failure = { ok: false; reason: QualityIssue | 'noChirp' | 'drift' | 'subwoofer' };
export type Label = { id: string; name: string; source: 'measured' | 'simulated' };
export function analyzeSeat(r: Recording, t: Timeline, o: Label & { output: Output; calibration?: Calibration }): { ok: true; seat: SeatResult } | Failure;
export function analyzePair(r: Recording, t: Timeline, o: Label): { ok: true; pair: PairResult } | Failure;
```

- [ ] **Step 1: Write the failing tests:** all zeros gives `silent`; 3 samples in a row at |v| ≥ 0.99 gives `clipped`, 2 don't; a sweep 13 dB above the noise gives `noisy`, 23 dB passes; a good simulated seat has 240 levels, 400 impulse points, and every number finite and rounded to 2 decimals; a calibration file sets `calibrated`; clipping is checked before timing in `analyzePair`.
- [ ] **Step 2: Run** `npx vitest run src/measure/analyze.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Compare the sweep's RMS with the silent second before it. Under 15 dB is `noisy`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: measurement quality checks`

### Task 5: Findings and saving

**Files:** Create `src/advice/measured.ts`. Modify `src/app/storage.ts`, `src/app/App.tsx`, and the spec (sections 6 and 7, the three changes above). Test: `src/advice/measured.test.ts`, `src/app/storage.test.ts`

**Interfaces, consumed:** `DECAY_TARGET`, `absorptionNeededM2`, `volumeM3`, `schroederHz`, `PeakFilter`.
**Produced:**

```ts
export type Measurements = { seats: SeatResult[]; pairs: PairResult[] };
export type Verdict = 'EQ' | 'Delay' | 'Treatment' | 'Leave alone';
export type Finding = { id: string; verdict: Verdict; label: 'Measured' | 'Simulated'; title: string; why: string; action: string; limits: string; safety: string[]; eq?: PeakFilter; delay?: { side: Side; ms: number } };
export function measuredFindings(m: Measurements, venue: Venue): { findings: Finding[]; notes: string[] };
// storage.ts
export type Project = { venue: Venue; measurements: Measurements };
```

`exportProject`, `importProject`, `autosave` and `loadAutosave` now take and return `Project`. File version becomes 2. Version 1 files open with empty measurements. `App` keeps one `Project`, so "Go back to" restores measurements too.

**EQ rule, exact:** smooth each seat to 1/12 octave up to `max(schroeder, 200)` Hz and 1/3 octave above. A point's height is its level minus the median within one octave either side. A cut needs a local maximum of at least 4 dB in the seat average, and at least 3 dB within 1/12 octave in two thirds of seats. Gain is minus the height, at most 12 dB. Q is the center frequency over the width at half height, from 1 to 10, and at most 3 above the narrow limit. Keep the 6 largest.

- [ ] **Step 1: Write the failing tests**

```ts
it('cuts a boom every seat shares', …)     // 3 simulated seats, 42.9 Hz +12 dB 2 s mode: one EQ finding within 1/12 octave, gain -5 to -12
it('finds a 120 Hz boom', …)               // same at 120 Hz with 1.5 s
it('suggests nothing in a healthy room', …) // 10 sets of 3 seeded healthy seats: at most 3 EQ findings in total
it('will not suggest EQ from fewer than 3 seats', …) // note: 'Measure at least 3 seats before setting EQ. One seat can mislead.'
it('puts treatment before EQ when the boom also rings', …) // verdict order Treatment, EQ; the EQ text says it won't shorten the ringing
it('never boosts a dip', …)                // -12 dB dip in 1 of 3 seats: 'Leave alone', title starts 'Cancellation at', no eq
it('delays the side that arrives first', …) // offsetMs 9.9: { side: 'left', ms: 9.9 }
it('leaves aligned speakers alone', …)     // |offset| < 0.1: no finding, note says they are aligned
it('questions a very large offset', …)     // 60 ms: note to check the wiring and any delay already set
it('warns when both sides sounded identical', …) // note: 'Both sides sounded identical. Check that left and right go to different speakers.'
it('shows how one delay fits several seats', …) // offsets 9.9, 7.0, 12.1: delay is the median, limits give the 2.9 ms error at the worst seat
it('recommends absorption for a long decay', …) // 600 m³, 2.0 s: area from absorptionNeededM2 to 1.2 s; overhead panels mention a qualified rigger; notes say 600 m³ is outside the studied sizes
it('labels sample data Simulated', …)
it('opens a version 1 project', …)
it('round-trips 8 seats in under 500 KB', …)
it('rejects measurements with the wrong length or non-numbers', …) // reason: 'The measurements in this file are damaged.'
```

- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL and the existing 147 PASS.
- [ ] **Step 3: Implement,** then update the spec.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat: measured findings and project format 2`

### Task 6: Microphone and playback

**Files:** Create `src/audio/{microphone,session,analysis.worker}.ts`, `public/recorder.js`. Test: `src/audio/microphone.test.ts`

**Produced:**

```ts
export type Check = 'off' | 'on' | 'unknown';
export type Microphone = { stream: MediaStream; label: string; processing: { echo: Check; noise: Check; gain: Check }; stop(): void };
export type MicError = 'refused' | 'none' | 'busy' | 'unsupported' | 'unplugged' | 'sampleRate';
export function openMicrophone(deviceId?: string): Promise<{ ok: true; mic: Microphone } | { ok: false; reason: MicError }>;
export function canMeasure(): boolean;     // getUserMedia, AudioWorklet and a fine pointer
export type Run = { result: Promise<Recording>; stop(): void };
export function playAndRecord(mic: Microphone, timeline: Timeline, onProgress: (share: number) => void): Run; // rejects with MicError or 'stopped'
export function analyzeSeatInWorker(...input: Parameters<typeof analyzeSeat>): Promise<ReturnType<typeof analyzeSeat>>;
export function analyzePairInWorker(...input: Parameters<typeof analyzePair>): Promise<ReturnType<typeof analyzePair>>;
```

Decisions: use the audio context's own sample rate, because forcing one can fail in Firefox. The worklet sends channel 0 with its frame number, so a gap in the frames rejects the recording. `public/` keeps the worklet a separate file, which the policy requires. If the output has one channel, pair timing is unavailable and says why.

- [ ] **Step 1: Write the failing unit tests:** constraints ask for all three processors off and never contain `exact`; settings `true`, `false` and missing map to `on`, `off` and `unknown`; `NotAllowedError`, `NotFoundError`, `NotReadableError` and a missing API map to `refused`, `none`, `busy` and `unsupported`; `stop()` stops every track.
- [ ] **Step 2: Run** `npx vitest run src/audio`. Expected: FAIL.
- [ ] **Step 3: Implement.** Playback and recording themselves are tested in a real browser in Task 7, once there are buttons to press.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS, and `dist/` contains `recorder.js` and a separate worker file.
- [ ] **Step 5: Commit** `feat: microphone capture and sweep playback`

### Task 7: Measure view

**Files:** Create `src/app/measure/{MeasureView,SetUp,SeatList,TimingPanel,messages}.tsx`, `e2e/simulatedRoom.ts`. Modify `src/app/App.tsx`, `src/app/styles.css`. Test: `src/app/measure/MeasureView.test.tsx`, `e2e/measure.spec.ts`

Follow `frontend-design` and `design:ux-copy`, and keep Stage 1's look. Navigation is two links, `#predict` and `#measure`, with `aria-current`, so the back button works.

```
[1 Predict] [2 Measure]
Set up   Microphone is on · Built-in mic          [Turn off]
         Noise suppression: this browser can't confirm it's off
         Calibration: none                        [Load file]
         Level: 1 of 6, very quiet                [Quieter] [A little louder]
Seats    1 Front row   Measured    [Repeat] [Remove]
         Seat name [Mixing desk]   Speakers (Left / Right / Both)   [Measure this seat]
Timing   Compare left and right from one seat     [Check left] [Check right] [Compare timing]
Findings 3 to fix     EQ · Delay · Treatment · Leave alone
```

- [ ] **Step 1: Write the failing component tests** with a fake `src/audio`: nothing plays or asks for permission before a button press; the level starts at 1 and moves one step per press; Stop is visible and focused during a sweep; progress is a labeled `progressbar`; the finished result is announced; each failure below shows its message; the ninth seat can't be added and says why; unmounting stops the microphone; "Listen to this graph" is disabled during a sweep; when `canMeasure()` is false the view explains that measuring needs a laptop or desktop and still shows saved results.

| Reason | Message |
|---|---|
| refused | Microphone access is blocked. Allow it in your browser's site settings, then try again. |
| none | No microphone found. Plug one in, then try again. |
| busy | Another app is using the microphone. Close it, then try again. |
| unplugged | The microphone was disconnected, so this measurement wasn't saved. |
| sampleRate | This browser can't use this microphone with these speakers. Set both to 48 kHz in your computer's sound settings. |
| silent | The microphone recorded silence. Check that it isn't muted and that the right one is chosen. |
| clipped | Too loud for the microphone. Lower the level or the microphone gain, then repeat. |
| noisy | The room was too noisy for a clear result. Wait for quiet or go one step louder, then repeat. |
| noChirp | The test tone wasn't heard clearly. Check that the left speaker is on, then repeat. |
| drift | The timing between your microphone and speakers was unstable. Repeat, and use one audio interface for both if you can. |
| subwoofer | One side has no treble, so it looks like a subwoofer. This version can't time subwoofers reliably. |

Then write the browser helper and tests. `simulatedRoom.ts` uses `addInitScript` to copy whatever the page plays through one convolver per side into a `MediaStreamAudioDestinationNode`, which a replaced `getUserMedia` returns. Tests: a seat with a 42.9 Hz mode is recovered within 1/12 octave; a 9.9 ms pair is recovered within 0.1 ms; Escape mid-sweep leaves the output silent 100 ms later and saves nothing. Give these 60-second timeouts, because sweeps play in real time.

- [ ] **Step 2: Run** `npm test` and `npm run e2e -- --trace off e2e/measure.spec.ts` side by side. Expected: FAIL.
- [ ] **Step 3: Implement.** Before the first sweep, show: "Turn your system down first. Each sweep starts quietly. Protect your hearing, and stop if anything sounds strained."
- [ ] **Step 4: Run** the same two commands side by side. Expected: PASS.
- [ ] **Step 5: Commit** `feat: measure view`

### Task 8: Graphs

**Files:** Create `src/app/measure/{ResponseChart,PhaseChart,ImpulseChart,WaterfallChart,DecayTable,SeatResults}.tsx`, `src/app/chart.ts`. Modify `src/app/ResponseGraph.tsx` to share the axis helpers. Test: `src/app/measure/charts.test.tsx`

Read the `dataviz` skill first and validate any new colors with its script. Charts are SVG, like Stage 1.

- **Response:** 20 Hz to 20 kHz. Up to 8 thin seat lines in one muted color and a bold average, with a picker that highlights one seat by name. Marks each suggested cut.
- **Phase:** gaps where the signal is too weak, and a sentence saying why.
- **Impulse:** 200 ms, with the direct sound and strongest reflection labeled in ms.
- **Waterfall:** 16 stacked slices, newest at the back, one color from light to dark. The summary names the pitch that rings longest.
- **Decay:** a table of bands with seconds and method, or "Not enough signal".

- [ ] **Step 1: Write the failing tests:** each chart has a one-sentence summary, a `role="img"` name and a data table; the summary for a seat with a 42.9 Hz mode names a pitch within 1/6 octave; hidden phase values read "Too weak to show"; "Listen to this graph" works on the response chart; removing a seat updates the average.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Take screenshots at 1400, 900 and 360 px in light and dark, and look at them.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: measurement graphs`

### Task 9: Live analyzer and sample measurements

**Files:** Create `src/app/measure/LiveAnalyzer.tsx`, `src/data/sampleMeasurements.ts`. Modify `src/app/measure/MeasureView.tsx`. Test: beside each.

**Produced:** `export function sampleMeasurements(sampleRate?: number): Measurements` runs three simulated seats and one pair through the real analysis. `analysis.worker.ts` gains a job that calls it. The sample has a 42.9 Hz mode and a 9.9 ms offset, matching the design's examples.

- [ ] **Step 1: Write the failing tests:** the analyzer starts only on a button press; it always shows "This shows the room and the music together, so it can't tell you what to EQ"; smoothing offers Fast, Medium and Slow; with reduced motion it updates at most twice a second; the sample gives an EQ finding near 42.9 Hz and a left delay of 9.9 ± 0.1 ms, all labeled "Simulated"; loading the sample when real measurements exist offers the way back.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update the live summary text every 2 seconds, not every frame, and don't announce it automatically.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: live analyzer and sample measurements`

### Task 10: Whole-app checks and documents

**Files:** Modify `e2e/accessibility.spec.ts`, `e2e/measure.spec.ts`, `README.md`, `SECURITY.md`, `CLAUDE.md`

- [ ] **Step 1: Add browser tests:** the Measure view with sample data open passes the axe checks and has no sideways scroll at 1280 and 360 px in light and dark; a full measurement works by keyboard alone; nothing is requested from other sites during a measurement; the exported file contains no audio samples; blocked permission shows its message; leaving the view mid-sweep releases the microphone.
- [ ] **Step 2: Run** `npm test` and `npm run e2e -- --trace off` side by side. The second one builds the app first, so don't also run `npm run build` at the same time. Expected: all PASS. Fix what fails, with a failing unit test first where one is possible.
- [ ] **Step 3: Update the documents.** `SECURITY.md` replaces "No microphone access" with exactly when the microphone is on and what is kept. `README.md` adds how to measure, the browser table and the limits below. `CLAUDE.md` adds the new folders and the audio rules.
- [ ] **Step 4: Commit** `docs: measuring, microphone privacy and limits`

## What this plan can't prove

- **Accuracy in a real room.** That needs a trial beside an established tool such as Room EQ Wizard, with a calibrated measurement microphone. Ask the owner to run it.
- **Safari and Firefox.** Only Chromium is available here. The README lists the others as untested until someone tries them.
