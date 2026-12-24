import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  /** Set at the active breakpoint: a dot. Cleared in the control itself (emptied, or "—" chosen). */
  setHere?: boolean;
  /** Label of the breakpoint the shown value is inherited from. */
  inheritedFrom?: string;
  /** Set here, at a narrower breakpoint: what reset goes back to, e.g. "Desktop: 64px". */
  overrides?: string;
  /** The last edit was rejected (allowlist or sanitizer). */
  invalid?: boolean;
  /** The control sits on the label's line, to its right (for compact controls such as icon toggles). */
  inline?: boolean;
  /** A small button on the label's line, at its end (e.g. link sides). */
  action?: ReactNode;
  /** The label is inside the control (a prefix): kept for screen readers, not shown above. */
  hideLabel?: boolean;
  children: ReactNode;
}

export default function Field({ label, htmlFor, setHere, inheritedFrom, overrides, invalid, inline, action, hideLabel, children }: FieldProps) {
  return (
    <div className={`cobalt-field${invalid ? ' cobalt-field--invalid' : ''}${setHere ? ' cobalt-field--set' : ''}${inheritedFrom ? ' cobalt-field--inherited' : ''}${inline ? ' cobalt-field--inline' : ''}`}>
      <div className={`cobalt-field__head${hideLabel ? ' cobalt-field__head--hidden' : ''}`}>
        <label className="cobalt-field__label" htmlFor={htmlFor}>
          {setHere && <span className="cobalt-field__dot" title="Set at this breakpoint" />}
          {label}
        </label>
        {inline && children}
        {action}
      </div>
      {!inline && children}
      {inheritedFrom && <div className="cobalt-field__hint">Inherited from {inheritedFrom}</div>}
      {overrides && <div className="cobalt-field__hint cobalt-field__hint--override">Overrides {overrides}</div>}
      {invalid && <div className="cobalt-field__error">Not a valid value</div>}
    </div>
  );
}
