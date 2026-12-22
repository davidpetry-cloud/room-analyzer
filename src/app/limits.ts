/** Accepted ranges, in internal units. Shared by the form and by project files. */
export const LIMITS = {
  length: [2, 60],
  width: [2, 60],
  height: [2, 20],
  temperature: [0, 45],
  knownDecay: [0.2, 10],
  across: [0, 60],
  up: [0, 20],
  area: [0.1, 4000],
} as const satisfies Record<string, readonly [number, number]>;

export const MAX_ITEMS = 100;
export const MAX_SEATS = 8;
