export type Units = 'm' | 'ft';

const METERS_PER_FOOT = 0.3048;
const round = (value: number, places: number) => Number(value.toFixed(places));

export function defaultUnits(locale: string): Units {
  return /-US$/i.test(locale) ? 'ft' : 'm';
}

/** Reads "4.5", "4,5 m", "49.2 ft", or feet and inches such as 49' 2". Returns meters, or null if unclear. */
export function parseLength(text: string, units: Units): number | null {
  const clean = text.trim().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(',', '.');
  if (units === 'ft') {
    const parts = /^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*"?)?$/.exec(clean);
    if (parts) return (Number(parts[1]) + Number(parts[2] ?? 0) / 12) * METERS_PER_FOOT;
  }
  const plain = clean.replace(units === 'ft' ? /\s*(ft|feet)$/i : /\s*m$/i, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(plain)) return null;
  return units === 'ft' ? Number(plain) * METERS_PER_FOOT : Number(plain);
}

/** The number alone, for text fields. */
export function lengthValue(meters: number, units: Units): string {
  return String(units === 'ft' ? round(meters / METERS_PER_FOOT, 1) : round(meters, 2));
}

export function formatLength(meters: number, units: Units): string {
  return `${lengthValue(meters, units)} ${units}`;
}

export function formatArea(m2: number, units: Units): string {
  if (units === 'm') return `${m2 < 10 ? round(m2, 1) : Math.round(m2)} m²`;
  const feet = m2 / METERS_PER_FOOT ** 2;
  return `${feet < 100 ? Math.round(feet) : Math.round(feet / 10) * 10} sq ft`;
}
