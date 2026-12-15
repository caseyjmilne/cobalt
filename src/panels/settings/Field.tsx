import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  /** Set at the active breakpoint: dot indicator and a reset button. */
  setHere?: boolean;
  onReset?: () => void;
  /** Label of the breakpoint the shown value is inherited from. */
  inheritedFrom?: string;
  /** The last edit was rejected (allowlist or sanitizer). */
  invalid?: boolean;
  children: ReactNode;
}

export default function Field({ label, htmlFor, setHere, onReset, inheritedFrom, invalid, children }: FieldProps) {
  return (
    <div className={`cobalt-field${invalid ? ' cobalt-field--invalid' : ''}`}>
      <div className="cobalt-field__head">
        <label className="cobalt-field__label" htmlFor={htmlFor}>
          {setHere && <span className="cobalt-field__dot" title="Set at this breakpoint" />}
          {label}
        </label>
        {setHere && onReset && (
          <button type="button" className="cobalt-field__reset" aria-label={`Reset ${label}`} title="Remove the value at this breakpoint" onClick={onReset}>
            ×
          </button>
        )}
      </div>
      {children}
      {inheritedFrom && <div className="cobalt-field__hint">Inherited from {inheritedFrom}</div>}
      {invalid && <div className="cobalt-field__error">Not a valid value</div>}
    </div>
  );
}
