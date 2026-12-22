import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  /** Set at the active breakpoint: dot indicator and a reset button. */
  setHere?: boolean;
  onReset?: () => void;
  /** Label of the breakpoint the shown value is inherited from. */
  inheritedFrom?: string;
  /** Set here, at a narrower breakpoint: what reset goes back to, e.g. "Desktop: 64px". */
  overrides?: string;
  /** The last edit was rejected (allowlist or sanitizer). */
  invalid?: boolean;
  /** The control sits on the label's line, to its right (for compact controls such as icon toggles). */
  inline?: boolean;
  children: ReactNode;
}

export default function Field({ label, htmlFor, setHere, onReset, inheritedFrom, overrides, invalid, inline, children }: FieldProps) {
  return (
    <div className={`cobalt-field${invalid ? ' cobalt-field--invalid' : ''}${setHere ? ' cobalt-field--set' : ''}${inheritedFrom ? ' cobalt-field--inherited' : ''}${inline ? ' cobalt-field--inline' : ''}`}>
      <div className="cobalt-field__head">
        <label className="cobalt-field__label" htmlFor={htmlFor}>
          {setHere && <span className="cobalt-field__dot" title="Set at this breakpoint" />}
          {label}
        </label>
        {setHere && onReset && (
          <button
            type="button"
            className="cobalt-field__reset"
            aria-label={`Reset ${label}`}
            title={overrides ? `Remove this override and go back to ${overrides}` : 'Remove the value at this breakpoint'}
            onClick={onReset}
          >
            ×
          </button>
        )}
        {inline && children}
      </div>
      {!inline && children}
      {inheritedFrom && <div className="cobalt-field__hint">Inherited from {inheritedFrom}</div>}
      {overrides && <div className="cobalt-field__hint cobalt-field__hint--override">Overrides {overrides}</div>}
      {invalid && <div className="cobalt-field__error">Not a valid value</div>}
    </div>
  );
}
