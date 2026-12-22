import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { LIMITS } from './limits';
import { lengthValue, parseLength, type Units } from './units';

type NumberFieldProps = {
  label: string;
  value: number | undefined;
  show: (value: number) => string;
  read: (text: string) => number | null;
  range: readonly [number, number];
  /** How far past each limit still counts as the limit, because the message rounds it. */
  slack?: readonly [number, number];
  error: string;
  unit?: string;
  hint?: string;
  onChange: (value: number) => void;
  /** Allows an empty field and reports it. */
  onClear?: () => void;
};

/** Moves focus to a section's Add button before the control that had focus disappears. */
export function focusAdd(e: MouseEvent<HTMLElement>) {
  e.currentTarget.closest('.section-body')?.querySelector<HTMLElement>('.add')?.focus();
}

/** A number typed as text. Invalid text stays visible with a message, and the value from before the edit stays in use. */
export function NumberField({ label, value, show, read, range, slack = [0, 0], error, unit, hint, onChange, onClear }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  /** The value to fall back on while the draft is invalid. */
  const before = useRef(value);

  /** The typed number, moved onto a limit it only misses by rounding. Null when it can't be used. */
  const parse = (text: string): number | null => {
    const n = read(text);
    if (n === null || n < range[0] - slack[0] || n > range[1] + slack[1]) return null;
    return Math.min(Math.max(n, range[0]), range[1]);
  };
  const isEmpty = (text: string) => onClear !== undefined && text.trim() === '';
  const invalid = draft !== null && !isEmpty(draft) && parse(draft) === null;

  const commit = (next: number | undefined) => {
    if (next === value) return;
    if (next === undefined) onClear?.();
    else onChange(next);
  };
  const type = (text: string) => {
    if (draft === null) before.current = value;
    setDraft(text);
    commit(isEmpty(text) ? undefined : (parse(text) ?? before.current));
  };

  // A linked field can move the limits and make a rejected number valid.
  useEffect(() => {
    if (draft !== null && !invalid && !isEmpty(draft)) commit(parse(draft)!);
  }, [range[0], range[1]]);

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
          onChange={(e) => type(e.target.value)}
          onBlur={() => {
            if (!invalid) setDraft(null);
          }}
        />
        {unit && <span className="unit" aria-hidden="true">{unit}</span>}
      </div>
      <div aria-live="polite">{invalid && <p className="field-error" id={`${id}-error`}>{error}</p>}</div>
      {!invalid && hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

export function rangeText([min, max]: readonly [number, number], units: Units): string {
  const meters = `${lengthValue(min, 'm')} and ${lengthValue(max, 'm')} m`;
  const inFeet = `${lengthValue(min, 'ft')} and ${feet(max)} ft`;
  return units === 'm' ? `${meters} (${inFeet})` : `${inFeet} (${meters})`;
}
/** Half of the last digit shown in the message, in meters. */
const LENGTH_SLACK = { m: [0.0051, 0.0051], ft: [0.0153, 0.153] } as const;
const feet = (m: number) => Math.round(Number(lengthValue(m, 'ft')));

type LengthFieldProps = {
  label: string;
  noun: string;
  value: number | undefined;
  units: Units;
  range?: readonly [number, number];
  onChange: (meters: number) => void;
  onClear?: () => void;
};

export function LengthField({ label, noun, value, units, range = LIMITS.across, onChange, onClear }: LengthFieldProps) {
  return (
    <NumberField
      key={units}
      label={label}
      value={value}
      show={(m) => lengthValue(m, units)}
      read={(text) => parseLength(text, units)}
      range={range}
      slack={LENGTH_SLACK[units]}
      error={`Enter a ${noun} between ${rangeText(range, units)}.`}
      unit={units}
      onChange={onChange}
      {...(onClear && { onClear })}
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
