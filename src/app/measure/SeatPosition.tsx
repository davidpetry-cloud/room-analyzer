import { useState } from 'react';
import type { Room } from '../../acoustics/types';
import type { Measurements } from '../../advice/measured';
import { LengthField } from '../fields';
import type { Units } from '../units';

export type Place = { x: number; y: number };

export const isInside = (p: Place, room: Room) => p.x >= 0 && p.x <= room.lengthM && p.y >= 0 && p.y <= room.widthM;

export function placeSeat(m: Measurements, id: string, place: Place | undefined): Measurements {
  return {
    ...m,
    seats: m.seats.map((s) => {
      if (s.id !== id) return s;
      const { position: _, ...rest } = s;
      return place ? { ...rest, position: place } : rest;
    }),
  };
}

type Props = { legend: string; place: Place | undefined; room: Room; units: Units; onChange: (place: Place | undefined) => void };

/** Two distances that only count as a position once both are in. */
export function SeatPosition({ legend, place, room, units, onChange }: Props) {
  const [part, setPart] = useState<Partial<Place>>({});
  const at = place ?? part;
  const set = (axis: 'x' | 'y') => (value: number | undefined) => {
    const { [axis]: _, ...other } = at;
    const next: Partial<Place> = value === undefined ? other : { ...other, [axis]: value };
    setPart(next);
    if (next.x !== undefined && next.y !== undefined) onChange({ x: next.x, y: next.y });
    else if (place) onChange(undefined);
  };
  return (
    <fieldset className="plain">
      <legend>{legend}</legend>
      <div className="field-row">
        <LengthField label="From upstage wall" noun="distance" value={at.x} units={units} range={[0, room.lengthM]} onChange={set('x')} onClear={() => set('x')(undefined)} />
        <LengthField label="From house left wall" noun="distance" value={at.y} units={units} range={[0, room.widthM]} onChange={set('y')} onClear={() => set('y')(undefined)} />
      </div>
    </fieldset>
  );
}
