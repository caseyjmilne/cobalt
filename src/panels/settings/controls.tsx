import CodeInput from './CodeInput';
import FontFamilyInput from './FontFamilyInput';
import { createElement, type ComponentType } from 'react';
import type { ControlDef } from '../../elements/types';
import { ColorInput, NumberUnitInput, SegmentedInput, SelectInput, TextInput } from './inputs';
import RichTextInput from './RichTextInput';

/**
 * Settings panel controls by type. Every control has the same contract, whatever it edits (a
 * prop or a style property): a string value in, commit(string) out; commit('') removes the value.
 *
 * Cobalt's own controls are registered here. Plugins add theirs from an editor script, before the
 * editor starts: `(window.cobaltControls ||= []).push({ type: 'acme/icon-picker', render })`,
 * and use them from element.json props (`"control": "acme/icon-picker"`).
 */
export interface ControlProps {
  id: string;
  label: string;
  value: string;
  commit: (value: string) => void;
  /** The value is inherited (from a wider breakpoint, a class or another state). */
  muted?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** The control's definition: options, units and anything else it declares. */
  def: ControlDef;
  /** React's createElement, so plugin controls render without bundling React. */
  h: typeof createElement;
}

const controls = new Map<string, ComponentType<ControlProps>>();

/** Built-in control types: bare names. Plugins' are namespaced (vendor/name). */
export const BUILT_IN_CONTROLS = ['text', 'select', 'segmented', 'number+unit', 'color', 'rich-text', 'font', 'code'] as const;

export function registerControl(type: string, component: ComponentType<ControlProps>): boolean {
  if (controls.has(type)) {
    console.warn(`[cobalt] Control "${type}" is already registered.`);
    return false;
  }
  controls.set(type, component);
  return true;
}

export function getControl(type: string): ComponentType<ControlProps> | undefined {
  return controls.get(type);
}

registerControl('text', ({ id, label, value, commit, muted, placeholder }) => <TextInput id={id} label={label} value={value} commit={commit} muted={muted} placeholder={placeholder} />);
registerControl('select', ({ id, label, value, commit, muted, def }) => <SelectInput id={id} label={label} value={value} commit={commit} muted={muted} options={def.options ?? []} />);
registerControl('segmented', ({ id, label, value, commit, muted, def }) => <SegmentedInput id={id} label={label} value={value} commit={commit} muted={muted} options={def.options ?? []} />);
registerControl('number+unit', ({ id, label, value, commit, muted, def }) => <NumberUnitInput id={id} label={label} value={value} commit={commit} muted={muted} units={def.units ?? ['px']} prefix={def.prefix} />);
registerControl('color', ({ id, label, value, commit, muted }) => <ColorInput id={id} label={label} value={value} commit={commit} muted={muted} />);
registerControl('code', ({ id, label, value, commit, muted, placeholder }) => <CodeInput id={id} label={label} value={value} commit={commit} muted={muted} placeholder={placeholder} />);
registerControl('font', ({ id, label, value, commit, muted }) => <FontFamilyInput id={id} label={label} value={value} commit={commit} muted={muted} />);
registerControl('rich-text', ({ id, label, value, commit, disabled, placeholder }) => <RichTextInput id={id} label={label} value={value} commit={commit} disabled={disabled} placeholder={placeholder} />);

/** A plugin's control, queued by its editor script. */
export interface QueuedControl {
  type: string;
  render: ComponentType<ControlProps>;
}

declare global {
  interface Window {
    cobaltControls?: QueuedControl[] | { push: (...items: QueuedControl[]) => number };
  }
}

/** A plugin's control type: namespaced (vendor/name) and not taken. Returns false (with a warning) otherwise. */
export function registerPluginControl(item: QueuedControl): boolean {
  if (!item || typeof item.render !== 'function' || typeof item.type !== 'string') {
    console.warn('[cobalt] A control needs a type and a render function.');
    return false;
  }
  if (!/^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_-]*$/.test(item.type)) {
    console.warn(`[cobalt] Control "${item.type}" must be namespaced (vendor/name).`);
    return false;
  }
  return registerControl(item.type, item.render);
}

/** Registers the controls plugins' editor scripts queued on window.cobaltControls; later pushes register directly. */
export function registerPluginControls(): void {
  const register = registerPluginControl;
  if (Array.isArray(window.cobaltControls)) window.cobaltControls.forEach(register);
  window.cobaltControls = {
    push: (...items: QueuedControl[]) => {
      items.forEach(register);
      return items.length;
    },
  };
}

/**
 * Renders a control by its definition. An unknown type (a plugin's control that did not load)
 * falls back to a text field, so the setting can still be edited.
 */
export function Control(props: Omit<ControlProps, 'h'>) {
  const Registered = getControl(props.def.control);
  if (Registered) return <Registered {...props} h={createElement} />;
  return (
    <>
      <TextInput id={props.id} label={props.label} value={props.value} commit={props.commit} muted={props.muted} placeholder={props.placeholder} />
      <div className="cobalt-field__hint">The “{props.def.control}” control is not available; edit the value as text.</div>
    </>
  );
}

/** Quick values under a control: one click sets the value. */
export function Presets({ def, value, commit, disabled }: { def: ControlDef; value: string; commit: (value: string) => void; disabled?: boolean }) {
  if (!def.presets || def.presets.length === 0) return null;
  return (
    <div className="cobalt-presets" role="group" aria-label={`${def.label} presets`}>
      {def.presets.map((preset) => (
        <button
          key={preset.value}
          type="button"
          className={`cobalt-presets__item${preset.value === value ? ' cobalt-presets__item--on' : ''}`}
          aria-pressed={preset.value === value}
          disabled={disabled}
          onClick={() => commit(preset.value)}
        >
          {preset.label ?? preset.value}
        </button>
      ))}
    </div>
  );
}
