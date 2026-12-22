# Room Analyzer Stage 3 (Compare) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the prediction beside the measurement, show what each fix should do before anyone buys or moves anything, and print a one-document plan for the venue.

**Architecture:** `src/advice/compare.ts` joins `analyze(venue)` with the stored measurements and labels every problem. `src/advice/preview.ts` works out before-and-after numbers. A new page, `src/app/plan/PlanView.tsx`, shows both, and printing that page is the report.

**Tech Stack:** The versions already in `package.json`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-room-analyzer-design.md` (sections 4, 7, 9 and 12)

## Changes to the approved design

These need the owner's approval. Task 1 updates the spec.

1. **Seats can have a position.** Matching by pitch alone isn't trustworthy: predictions for the wrong room still matched about one measured boom in four. Comparing whole bass curves at known seats told right rooms from wrong ones far better. Without positions, a match reads "Possible match", never "Confirmed by both".
2. **Some problems can't be confirmed by the microphone yet.** Flutter echo, late echoes and missing sound near a wall stay "Estimate" and say how to check them by ear.
3. **Bass traps and angled panels get no numeric preview.** Their effect depends on the product and how it is mounted, so the app says so.

## Global Constraints

- Everything in `CLAUDE.md` applies.
- Simulated results never confirm anything. Their label is "Simulated match".
- Every preview says "Estimate" and compares before with after in words, numbers and a graph.
- A preview that shows no change (within 1 dB) or a change for the worse says so plainly.
- Projects saved by earlier versions must still open. Position is optional, so the file version stays 2.
- The report is printed by the browser. Nothing is uploaded.

## Evidence behind the numbers

Simulated rooms, 2026-12-22. This doesn't prove accuracy in a real room.

| Question | Result | Decision |
|---|---|---|
| Is a matching pitch enough? | Within 3%: 51 to 66% of booms matched the right room, and 17 to 26% matched a wrong one | Pitch alone is only a "Possible match" |
| Do bass curves at known seats tell rooms apart? | Typical fit with 2% room and 0.3 m seat errors: 0.89. Wrong rooms: about 0.1 | Fit of 0.6 or more is needed to confirm |
| What if the room is entered 5% wrong? | Typical fit falls to about 0.7, and 2 to 30% of right rooms are missed | Below 0.6, suggest checking the room's size |
| Does the placement advice help? | 354 suggestions in 40 rooms, both subwoofers playing together: 182 quieter, 110 no real change, 62 louder. Most also made another boom at least 3 dB louder | Show the preview beside the advice, and say when it doesn't help or makes something else worse |

Corrected while building: the first version of the last row counted each subwoofer on its own and found 232 quieter and 12 louder. Two subwoofers playing the same signal already cancel some booms, which that missed.

## Review Focus

1. The room was edited after measuring: the fit drops, so nothing stays "Confirmed by both". (Task 1)
2. Some seats have positions and some don't: only placed seats count, and at least three are needed. (Task 1)
3. A seat's position is outside a room that was made smaller: ignore it and say so. (Task 2)
4. The user typed the decay time in: it isn't a prediction, so it can't be confirmed. (Task 1)
5. Printing in dark theme, or with an empty project: the page prints dark on white, and an empty project explains what to do first. (Task 5)

---

### Task 1: Compare prediction with measurement

**Files:** Create `src/advice/compare.ts`. Modify `src/measure/analyze.ts`, `src/app/storage.ts`, the spec. Test: `src/advice/compare.test.ts`, `src/app/storage.test.ts`

**Interfaces, produced:**

```ts
// analyze.ts: SeatResult gains
position?: { x: number; y: number };
// compare.ts
export type Agreement = 'Estimate' | 'Measured' | 'Possible match' | 'Confirmed by both' | 'Simulated' | 'Simulated match';
export type RoomFit = { fit: number; seats: number } | null; // null below 3 placed seats
export type PlanItem = { id: string; label: Agreement; title: string; severity?: Severity; problem?: Problem; findings: Finding[]; note?: string };
export function roomFit(venue: Venue, analysis: Analysis, seats: SeatResult[]): RoomFit;
export function comparePlan(venue: Venue, analysis: Analysis, measurements: Measurements, units?: Units): { items: PlanItem[]; fit: RoomFit; notes: string[] };
```

`roomFit` averages, over placed seats measured with the same speakers, the correlation between measured and predicted levels on `GRID` from 30 Hz to the Schroeder frequency or 70 Hz, whichever is higher. Smooth both by a twelfth of an octave. Skip pitches the seat didn't hear clearly. Predict with the measured decay, and with every subwoofer (or main) summed.

Matching: a standing wave matches a measured boom within 3%, nearest first, each used once. Long decay matches `decay-overall` and `decay-bass`, unless `knownDecayS` is set. Left and right timing matches only when the venue has exactly two mains and the same side is early. Order: confirmed, possible match, measured, estimate; then by severity.

- [ ] **Step 1: Write the failing tests:** three placed seats generated from the sample room give a fit of at least 0.8 and "Confirmed by both"; the same seats against a 13 x 8 x 5 m room give less than 0.6 and nothing confirmed; without positions the label is "Possible match"; simulated seats give "Simulated match"; two placed seats give `null`; each Review Focus line 1, 2 and 4; a version 2 file without positions still opens, and one with positions survives export and import.
- [ ] **Step 2: Run** `npx vitest run src/advice src/app/storage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: compare prediction with measurement`

### Task 2: Seat positions

**Files:** Modify `src/app/measure/SeatList.tsx`, `src/app/measure/useMeasuring.ts`, `src/app/RoomView.tsx`. Test: beside each

Each seat gets two optional fields, "From stage wall" and "From left wall", before or after measuring. Placed seats appear on the room plan as numbered markers that move by drag or arrow keys.

- [ ] **Step 1: Write the failing tests:** positions are optional and labeled; feet convert to meters; values outside the room are refused with the allowed range; moving a marker updates the fields; repeating a seat keeps its position; Review Focus line 3.
- [ ] **Step 2: Run** `npx vitest run src/app`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: place seats on the room plan`

### Task 3: Fix previews

**Files:** Create `src/advice/preview.ts`. Modify `src/advice/fixes.ts`. Test: `src/advice/preview.test.ts`

**Interfaces, produced:**

```ts
// fixes.ts: a placement Fix gains
move?: { axis: 'x' | 'y' | 'z'; toM: number; speakerIds: string[] };
// preview.ts
export type Preview =
  | { kind: 'bass'; before: Point[]; after: Point[]; atHz: number; changeDb: number; summary: string }
  | { kind: 'decay'; before: BandValues; after: BandValues; summary: string }
  | { kind: 'delay'; seats: { name: string; beforeMs: number; afterMs: number }[]; summary: string }
  | { kind: 'none'; summary: string };
export function previewFix(fix: Fix, problem: Problem, venue: Venue, analysis: Analysis): Preview;
export function previewCuts(levelDb: readonly number[], cuts: PeakFilter[]): number[];
export function previewDelay(pairs: PairResult[], delay: { side: Side; ms: number }): Preview;
```

Before and after must share one reference level, so `lowResponse` gains an option to return levels without its own averaging. Decay uses `1/after = 1/before + area x (panel - replaced) / (0.161 x volume)` in each band.

- [ ] **Step 1: Write the failing tests:** in the sample club, moving the subs for 80.1 Hz lowers it by more than 5 dB; for 45.8 Hz the summary says it makes no real difference; for 51.5 Hz it says the move makes it louder; a -6 dB cut at 120 Hz with Q 8 lowers 120 Hz by 6.0 and 110 Hz by 2.1 dB; panels shorten 1000 Hz more than 125 Hz; seats of +9.9 and +8.0 ms with 9.0 ms of delay become 0.9 and -1.0 ms; angles and bass traps return `none` with a reason.
- [ ] **Step 2: Run** `npx vitest run src/advice src/acoustics`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: preview what each fix should do`

### Task 4: Fix page

**Files:** Create `src/app/plan/{PlanView,PreviewChart}.tsx`. Modify `src/app/App.tsx`, `src/app/HelpView.tsx`, `src/app/styles.css`. Test: `src/app/plan/PlanView.test.tsx`

The header becomes Predict, Measure, Fix, How to use. Reuse `LineChart`; "before" is dashed and "after" is solid, so color isn't the only signal.

```
Fix        Your plan for Sample club                    [Print plan]
Prediction and measurement agree well at 3 seats.
1  Boom at 42.9 Hz      Confirmed by both    High
   Placement   Move the subs ...   Should be about 6 dB quieter. Estimate.
   [Show preview]
Settings to enter   EQ: 42.4 Hz  -9.5 dB  Q 5.8     Delay: left 9.9 ms
Measured decay: 1.1 s   [Use this in the prediction]
```

- [ ] **Step 1: Write the failing tests:** each label is text; a fit below 0.6 suggests checking the room's size; previews open by keyboard and have a summary and table; "Use this in the prediction" sets the decay time and can be undone; an empty project links to Predict and Measure.
- [ ] **Step 2: Run** `npx vitest run src/app`. Expected: FAIL.
- [ ] **Step 3: Implement.** Look at it at 1400, 900 and 360 px in both themes.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: fix page with previews`

### Task 5: Printed plan, checks and documents

**Files:** Modify `src/app/styles.css`, `src/app/plan/PlanView.tsx`, `playwright.config.ts`, `README.md`, `CLAUDE.md`. Test: `e2e/plan.spec.ts`

Print hides navigation and buttons, uses the light colors, opens every preview, avoids splitting an item across pages, and ends with the date, the limits and "Created by David Petry".

- [ ] **Step 1: Write the failing browser tests:** sample room plus sample measurements shows "Simulated match" at about 42.9 Hz; print layout from the dark theme has a white background and no buttons; `page.pdf()` gives at least one page; axe passes at 1280 and 360 px in both themes; nothing is requested from other sites.
- [ ] **Step 2: Run** `npm run e2e -- --trace off e2e/plan.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, and update the documents.
- [ ] **Step 4: Run** `npm test` and `npm run e2e -- --trace off`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: printable plan`

## What this plan can't prove

The 0.6 cutoff comes from simulated box-shaped rooms. A trial in a real venue, beside Room EQ Wizard, may move it.
