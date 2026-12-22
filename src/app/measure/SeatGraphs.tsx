import { useState } from 'react';
import { BANDS } from '../../acoustics/decay';
import type { Finding } from '../../advice/measured';
import { IMPULSE_LEAD_MS, IMPULSE_POINTS, IMPULSE_STEP_MS, type SeatResult } from '../../measure/analyze';
import { averageLevels, GRID, median } from '../../measure/curves';
import type { Output } from '../../measure/types';
import { pitchTicks, relative } from '../chart';
import { SelectField } from '../fields';
import { Listen } from '../Listen';
import { OUTPUTS } from './labels';
import { DataTable, LineChart, type Series } from './LineChart';
import { WaterfallChart } from './WaterfallChart';

export const PITCH_AXIS = {
  from: GRID[0],
  to: GRID.at(-1)!,
  log: true,
  unit: 'Hz',
  ticks: pitchTicks,
};
/** Every third of an octave, which is enough for a table. */
export const TABLE_PITCHES = GRID.map((hz, i) => ({ hz, i })).filter(({ i }) => i % 8 === 0);
const pitch = (hz: number) => `${hz.toFixed(0)} Hz`;
const onGrid = (values: readonly (number | null)[]) => GRID.map((x, i) => ({ x, y: values[i] }));

type Props = { seats: SeatResult[]; findings: Finding[]; quiet: boolean; levelDb: number };

export function SeatGraphs({ seats, findings, quiet, levelDb }: Props) {
  const [pickedOutput, setPickedOutput] = useState<Output>();
  const [pickedId, setPickedId] = useState<string>();
  const outputs = (Object.keys(OUTPUTS) as Output[]).filter((o) => seats.some((s) => s.output === o));
  const output = pickedOutput && outputs.includes(pickedOutput) ? pickedOutput : outputs[0];
  const group = seats.filter((s) => s.output === output);
  const seat = group.find((s) => s.id === pickedId) ?? group[0];
  const cuts = findings.filter((f) => f.eq && f.output === output).map((f) => f.eq!);

  return (
    <div className="graphs">
      {seats.length > 1 && (
        <div className="field-row pickers">
          {outputs.length > 1 && (
            <SelectField label="Speakers played" value={output} onChange={(v) => setPickedOutput(v as Output)}>
              {outputs.map((o) => <option key={o} value={o}>{OUTPUTS[o]}</option>)}
            </SelectField>
          )}
          <SelectField label="Seat to show" value={seat.id} onChange={setPickedId}>
            {group.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </SelectField>
        </div>
      )}
      <Response group={group} seat={seat} cuts={cuts.map((c) => c.hz)} quiet={quiet} levelDb={levelDb} />
      <WaterfallChart seat={seat} />
      <DecayTable seat={seat} />
      <Reflections seat={seat} />
      <Phase seat={seat} />
    </div>
  );
}

function Response({ group, seat, cuts, quiet, levelDb }: { group: SeatResult[]; seat: SeatResult; cuts: number[]; quiet: boolean; levelDb: number }) {
  const average = averageLevels(group.map((s) => s.levelDb));
  const middle = median(average);
  const centered = (levels: number[]) => levels.map((v) => v - middle);
  const main = centered(average);
  const highest = Math.max(...group.flatMap((s) => centered(s.levelDb)));
  const top = Math.max(12, Math.ceil(highest / 6) * 6);
  const loudest = main.indexOf(Math.max(...main));
  const weakest = main.indexOf(Math.min(...main));
  const many = group.length > 1;
  const series: Series[] = [
    ...group.filter((s) => many && s !== seat).map((s) => ({ points: onGrid(centered(s.levelDb)), className: 'curve other' })),
    ...(many ? [{ points: onGrid(centered(seat.levelDb)), className: 'curve picked' }] : []),
    { points: onGrid(main), className: 'curve' },
  ];
  const calibrated = group.every((s) => s.calibrated);
  return (
    <LineChart
      title="Frequency response"
      summary={`${many ? `Across ${group.length} seats` : `At ${seat.name}`}, the loudest pitch is ${pitch(GRID[loudest])} (${relative(main[loudest])}) and the weakest is ${pitch(GRID[weakest])} (${relative(main[weakest])}).`}
      picture="Measured level from 20 Hz to 20 kHz."
      x={PITCH_AXIS}
      y={{ from: -30, to: top, base: 0, unit: 'dB', ticks: [24, 12, 0, -12, -24].filter((v) => v <= top).map((at) => ({ at, text: at > 0 ? `+${at}` : String(at) })) }}
      series={series}
      marks={cuts.map((hz) => ({ at: hz, text: `Cut ${pitch(hz)}` }))}
      tip={(hz, db) => [`${db.toFixed(1)} dB`, pitch(hz)]}
      table={
        <DataTable
          head={['Pitch', ...(many ? [`Average of ${group.length} seats`] : []), seat.name]}
          rows={TABLE_PITCHES.map(({ hz, i }) => [pitch(hz), ...(many ? [`${main[i].toFixed(1)} dB`] : []), `${(seat.levelDb[i] - middle).toFixed(1)} dB`])}
        />
      }
    >
      {many && (
        <ul className="line-key">
          <li><i className="average" />Average</li>
          <li><i className="picked" />{seat.name}</li>
          {group.length > 2 && <li><i className="other" />Other seats</li>}
        </ul>
      )}
      <p className="graph-note">{`Levels are relative, not loudness readings.${calibrated ? '' : ' Uncalibrated microphone: the lowest and highest pitches are the least reliable.'}`}</p>
      <Listen points={GRID.map((hz, i) => ({ hz, db: main[i] }))} louder="louder sound" quiet={quiet} levelDb={levelDb} />
    </LineChart>
  );
}

function Phase({ seat }: { seat: SeatResult }) {
  const gaps = seat.phaseDeg.some((v) => v === null);
  return (
    <LineChart
      title="Phase"
      summary={`Phase shows how the timing of the direct sound at ${seat.name} shifts with pitch. ${gaps ? 'Gaps are pitches too weak to trust.' : 'Every pitch was strong enough to show.'}`}
      picture={`Phase at ${seat.name} from 20 Hz to 20 kHz.`}
      x={PITCH_AXIS}
      y={{ from: -180, to: 180, base: 0, unit: 'deg', ticks: [180, 90, 0, -90, -180].map((at) => ({ at, text: `${at}°` })) }}
      series={[{ points: onGrid(seat.phaseDeg), className: 'curve' }]}
      jump={180}
      tip={(hz, deg) => [`${deg.toFixed(0)}°`, pitch(hz)]}
      table={<DataTable head={['Pitch', 'Phase']} rows={TABLE_PITCHES.map(({ hz, i }) => [pitch(hz), seat.phaseDeg[i] === null ? 'Too weak to show' : `${seat.phaseDeg[i].toFixed(0)}°`])} />}
    />
  );
}

/** Reflections closer than this blend into the direct sound. */
const DIRECT_MS = 2;

function Reflections({ seat }: { seat: SeatResult }) {
  const points = seat.impulse.map((y, i) => ({ x: i * IMPULSE_STEP_MS - IMPULSE_LEAD_MS, y }));
  const endMs = IMPULSE_POINTS * IMPULSE_STEP_MS - IMPULSE_LEAD_MS;
  const direct = Math.max(...points.filter((p) => Math.abs(p.x) <= DIRECT_MS).map((p) => Math.abs(p.y)));
  const strongest = points.filter((p) => p.x > DIRECT_MS).reduce((a, b) => (Math.abs(b.y) > Math.abs(a.y) ? b : a));
  const versus = (v: number) => {
    const db = Math.round(20 * Math.log10(Math.max(1e-3, Math.abs(v)) / Math.max(1e-3, direct)));
    return db === 0 ? 'equally loud' : `${Math.abs(db)} dB ${db > 0 ? 'louder' : 'quieter'}`;
  };
  const windows = Array.from({ length: Math.floor(endMs / 10) }, (_, k) => {
    const part = points.filter((p) => p.x >= k * 10 && p.x < (k + 1) * 10).map((p) => Math.abs(p.y));
    return [`${k * 10} to ${(k + 1) * 10} ms`, k === 0 ? 'Direct sound' : versus(Math.max(...part))];
  });
  return (
    <LineChart
      title="Reflections"
      summary={
        strongest.y === 0
          ? `No clear reflection arrives at ${seat.name} in the first ${endMs.toFixed(0)} ms.`
          : `The strongest reflection at ${seat.name} arrives ${strongest.x.toFixed(1)} ms after the direct sound, ${versus(strongest.y)}.`
      }
      picture={`Impulse response at ${seat.name}: the direct sound, then each reflection, over ${endMs.toFixed(0)} milliseconds.`}
      x={{ from: -IMPULSE_LEAD_MS, to: endMs, unit: 'ms', ticks: () => [0, 50, 100, 150].map((at) => ({ at, text: String(at) })) }}
      y={{ from: -1, to: 1, base: 0, unit: '', ticks: [1, 0, -1].map((at) => ({ at, text: String(at) })) }}
      series={[{ points, className: 'curve thin' }]}
      marks={strongest.y === 0 ? [] : [{ at: strongest.x, text: `Reflection ${strongest.x.toFixed(1)} ms` }]}
      tip={(ms, v) => [versus(v), `${ms.toFixed(1)} ms`]}
      table={<DataTable head={['After the direct sound', 'Loudest moment']} rows={windows} />}
    />
  );
}

function DecayTable({ seat }: { seat: SeatResult }) {
  return (
    <div className="graph">
      <h3 id="decay-title">How long sound lingers at {seat.name}</h3>
      <div className="wide-table">
        <table aria-labelledby="decay-title">
          <thead><tr><th scope="col">Pitch</th><th scope="col">Time to fade by 60 dB</th><th scope="col">Method</th></tr></thead>
          <tbody>
            {BANDS.map((band) => {
              const d = seat.decay[band];
              return (
                <tr key={band}>
                  <th scope="row">{band} Hz</th>
                  <td>{d ? `${d.seconds.toFixed(1)} seconds` : 'Not enough signal'}</td>
                  <td>{d?.method}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="graph-note">T30 and T20 are worked out from the first 30 or 20 dB of fading. T30 is the more reliable of the two.</p>
    </div>
  );
}
