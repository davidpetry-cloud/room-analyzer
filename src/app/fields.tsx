import { useId, useState, type ReactNode } from 'react';
import { LIMITS } from './limits';
import { lengthValue, parseLength, type Units } from './units';

type NumberFieldProps = {
  label: string;
  value: number | undefined;
  show: (value: number) => string;
  read: (text: string) => number | null;
  range: readonly [number, number];
  error: string;
  unit?: string;
  hint?: string;
  onChange: (value: number) => void;
  /** Allows an empty field and reports it. */
  onClear?: () => void;
};

/** A number typed as text. Invalid text stays visible with a message, and the last valid value stays in use. */
export function NumberField({ label, value, show, read, range, error, unit, hint, onChange, onClear }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const isValid = (text: string) => {
    if (onClear && text.trim() === '') return true;
    const parsed = read(text);
    return parsed !== null && parsed >= range[0] && parsed <= range[1];
  };
  const invalid = draft !== null && !isValid(draft);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-input">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={draft ?? (value === undefined ? '' : show(value))}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            if (!isValid(text)) return;
            if (text.trim() === '') onClear?.();
            else onChange(read(text)!);
          }}
          onBlur={() => {
            if (!invalid) setDraft(null);
          }}
        />
        {unit && <span className="unit" aria-hidden="true">{unit}</span>}
      </div>
      {invalid ? (
        <p className="field-error" id={`${id}-error`}>{error}</p>
      ) : (
        hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>
      )}
    </div>
  );
}

export function rangeText([min, max]: readonly [number, number], units: Units): string {
  return units === 'm'
    ? `${min} and ${max} m (${lengthValue(min, 'ft')} and ${feet(max)} ft)`
    : `${lengthValue(min, 'ft')} and ${feet(max)} ft (${min} and ${max} m)`;
}
const feet = (m: number) => Math.round(Number(lengthValue(m, 'ft')));

type LengthFieldProps = {
  label: string;
  noun: string;
  value: number;
  units: Units;
  range?: readonly [number, number];
  onChange: (meters: number) => void;
};

export function LengthField({ label, noun, value, units, range = LIMITS.across, onChange }: LengthFieldProps) {
  return (
    <NumberField
      key={units}
      label={label}
      value={value}
      show={(m) => lengthValue(m, units)}
      read={(text) => parseLength(text, units)}
      range={range}
      error={`Enter a ${noun} between ${rangeText(range, units)}.`}
      unit={units}
      onChange={onChange}
    />
  );
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="field field-wide">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" maxLength={80} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

type SelectFieldProps = { label: string; value: string; onChange: (value: string) => void; children: ReactNode };

export function SelectField({ label, value, onChange, children }: SelectFieldProps) {
  const id = useId();
  return (
    <div className="field field-wide">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  );
}
