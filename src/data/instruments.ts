/**
 * Range of fundamental notes for each instrument.
 *
 * Pitched instruments use their lowest and highest usual notes (A4 = 440 Hz). Entries marked
 * approximate vary between published charts. Floor tom is left out because no reliable figure was found.
 */
export type Instrument = { id: string; label: string; lowHz: number; highHz: number; approximate: boolean };

const list: Instrument[] = [
  { id: 'bass4', label: 'Bass guitar (4-string)', lowHz: 41.2, highHz: 261.6, approximate: false },
  { id: 'bass5', label: 'Bass guitar (5-string)', lowHz: 30.9, highHz: 261.6, approximate: false },
  { id: 'doubleBass', label: 'Double bass', lowHz: 41.2, highHz: 261.6, approximate: false },
  { id: 'kick', label: 'Kick drum', lowHz: 60, highHz: 100, approximate: true },
  { id: 'guitar', label: 'Electric guitar', lowHz: 82.4, highHz: 1318.5, approximate: false },
  { id: 'piano', label: 'Piano', lowHz: 27.5, highHz: 4186, approximate: false },
  { id: 'cello', label: 'Cello', lowHz: 65.4, highHz: 698.5, approximate: false },
  { id: 'lowVoice', label: 'Low voice', lowHz: 85, highHz: 500, approximate: true },
  { id: 'highVoice', label: 'High voice', lowHz: 165, highHz: 1000, approximate: true },
];

export const INSTRUMENTS: Record<string, Instrument> = Object.fromEntries(list.map((i) => [i.id, i]));
