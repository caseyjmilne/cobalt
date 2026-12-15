import type { ControlOption } from '../../elements/types';
import { useDraft } from './useDraft';

/** Props every input shares. `commit('')` means "remove the value". */
export interface InputProps {
  value: string;
  commit: (value: string) => void;
  /** The value is inherited from a wider breakpoint. */
  muted?: boolean;
  id?: string;
  label?: string;
}

const mutedClass = (muted?: boolean) => (muted ? ' cobalt-input--muted' : '');

export function TextInput({ value, commit, muted, id, label }: InputProps) {
  const { draft, change, flush } = useDraft(value, commit);
  return (
    <input
      id={id}
      aria-label={label}
      className={`cobalt-input${mutedClass(muted)}`}
      value={draft}
      onChange={(event) => change(event.target.value)}
      onBlur={flush}
      onKeyDown={(event) => event.key === 'Enter' && flush()}
    />
  );
}

export function SelectInput({ value, commit, muted, id, label, options }: InputProps & { options: ControlOption[] }) {
  const all = value && !options.some((option) => option.value === value) ? [{ value, label: value }, ...options] : options;
  return (
    <select id={id} aria-label={label} className={`cobalt-input${mutedClass(muted)}`} value={value} onChange={(event) => commit(event.target.value)}>
      <option value="">—</option>
      {all.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function SegmentedInput({ value, commit, muted, label, options }: InputProps & { options: ControlOption[] }) {
  return (
    <div className={`cobalt-segmented${mutedClass(muted)}`} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={`cobalt-segmented__option${option.value === value ? ' cobalt-segmented__option--on' : ''}`}
          onClick={() => commit(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const NUMBER_WITH_UNIT = /^(-?\d*\.?\d+)([a-z%]*)$/i;

/** Splits "16px" into ["16", "px"]; anything else (auto, var(), calc()) is kept whole. */
export function parseNumberUnit(value: string): { number: string; unit: string | null } {
  const match = value.trim().match(NUMBER_WITH_UNIT);
  return match ? { number: match[1], unit: match[2].toLowerCase() } : { number: value, unit: null };
}

/** A number with a unit select. A bare number gets the selected unit; other CSS (auto, var()) is kept as typed. */
export function NumberUnitInput({ value, commit, muted, id, label, units }: InputProps & { units: string[] }) {
  const parsed = parseNumberUnit(value);
  const unit = parsed.unit !== null && units.includes(parsed.unit) ? parsed.unit : units[0];

  const toValue = (number: string, withUnit: string) =>
    number.trim() === '' ? '' : /^-?\d*\.?\d+$/.test(number.trim()) ? `${number.trim()}${withUnit}` : number.trim();

  const { draft, change, flush } = useDraft(value === '' ? '' : parsed.unit !== null ? parsed.number : value, (number) => commit(toValue(number, unit)));

  return (
    <div className="cobalt-number">
      <input
        id={id}
        aria-label={label}
        className={`cobalt-input${mutedClass(muted)}`}
        inputMode="decimal"
        value={draft}
        onChange={(event) => change(event.target.value)}
        onBlur={flush}
        onKeyDown={(event) => event.key === 'Enter' && flush()}
      />
      <select
        aria-label={label ? `${label} unit` : 'Unit'}
        className={`cobalt-input cobalt-number__unit${mutedClass(muted)}`}
        value={unit}
        onChange={(event) => {
          const next = toValue(draft, event.target.value);
          if (next !== '') commit(next);
        }}
      >
        {units.map((option) => (
          <option key={option} value={option}>
            {option === '' ? '—' : option}
          </option>
        ))}
      </select>
    </div>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A hex colour for the swatch: named and rgb() colours are converted by the browser; var() and the like are not. */
export function swatchHex(value: string): string {
  if (HEX.test(value)) return value;
  const context = typeof document !== 'undefined' ? document.createElement('canvas').getContext?.('2d') : null;
  if (!context || value.trim() === '') return '#000000';
  context.fillStyle = '#000000';
  context.fillStyle = value;
  const normalized = String(context.fillStyle);
  return HEX.test(normalized) ? normalized : '#000000';
}

/** A swatch for hex colours plus a text input for any CSS colour (rgb(), var(), names). */
export function ColorInput({ value, commit, muted, id, label }: InputProps) {
  const { draft, change, flush } = useDraft(value, commit);
  return (
    <div className="cobalt-color">
      <input
        type="color"
        aria-label={label ? `${label} picker` : 'Colour picker'}
        className="cobalt-color__swatch"
        value={swatchHex(draft)}
        onChange={(event) => change(event.target.value)}
        onBlur={flush}
      />
      <input
        id={id}
        aria-label={label}
        className={`cobalt-input${mutedClass(muted)}`}
        value={draft}
        placeholder="#000000"
        onChange={(event) => change(event.target.value)}
        onBlur={flush}
        onKeyDown={(event) => event.key === 'Enter' && flush()}
      />
    </div>
  );
}
