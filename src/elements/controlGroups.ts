import type { StyleFeatureId } from './styleFeatures';
import type { ControlDef, ControlOption } from './types';

/**
 * The Style tab's controls for each style feature (schema/style-features.json). An element shows
 * the controls of its features whose property it supports (styleFeatures.ts).
 */

const LENGTH_UNITS = ['px', 'rem', 'em', '%'];
const POSITIONED = ['relative', 'absolute', 'fixed', 'sticky'];
const SIZE_UNITS = ['px', '%', 'rem', 'em', 'vw', 'vh'];

const options = (values: string[], labels: Record<string, string> = {}): ControlOption[] =>
  values.map((value) => ({ value, label: labels[value] ?? value }));

const capitalized = (values: string[]) => options(values, Object.fromEntries(values.map((value) => [value, value.charAt(0).toUpperCase() + value.slice(1)])));

export const FEATURE_CONTROLS: Record<StyleFeatureId, ControlDef[]> = {
  // Declarations for the element (or class, state, breakpoint) being edited; applied after the panel's.
  customCss: [{ key: 'customCss', label: 'Declarations', control: 'code', placeholder: 'color: red;\nletter-spacing: 0.05em;' }],
  position: [
    {
      key: 'position',
      label: 'Position',
      control: 'select',
      options: options(['static', 'relative', 'absolute', 'fixed', 'sticky'], { static: 'Static', relative: 'Relative', absolute: 'Absolute', fixed: 'Fixed', sticky: 'Sticky' }),
    },
    // Offsets only apply to a positioned element: shown once Position is set to anything but Default.
    ...(['top', 'right', 'bottom', 'left'] as const).map(
      (key): ControlDef => ({ key, label: key.charAt(0).toUpperCase() + key.slice(1), control: 'number+unit', units: SIZE_UNITS, half: true, when: { prop: 'position', is: POSITIONED } }),
    ),
    { key: 'zIndex', label: 'Z-index', control: 'text', placeholder: 'auto' },
    // scroll-margin-top: where the page stops when a #link scrolls to the element, e.g. below a sticky header.
    { key: 'scrollMarginTop', label: 'Anchor offset', control: 'number+unit', units: ['px', 'rem', 'em', 'vh'] },
  ],
  flexChild: [
    { key: 'flexGrow', label: 'Grow', control: 'text', placeholder: '0', presets: [{ value: '0', label: 'No' }, { value: '1', label: 'Fill' }] },
    { key: 'flexShrink', label: 'Shrink', control: 'text', placeholder: '1', presets: [{ value: '0', label: 'No' }, { value: '1', label: 'Yes' }] },
    { key: 'flexBasis', label: 'Basis', control: 'number+unit', units: SIZE_UNITS },
    {
      key: 'alignSelf',
      label: 'Align self',
      control: 'select',
      options: options(['auto', 'flex-start', 'center', 'flex-end', 'stretch', 'baseline'], { auto: 'Auto (the parent’s)', 'flex-start': 'Start', center: 'Center', 'flex-end': 'End', stretch: 'Stretch', baseline: 'Baseline' }),
    },
    { key: 'order', label: 'Order', control: 'text', placeholder: '0' },
  ],
  typography: [
    { key: 'fontFamily', label: 'Font', control: 'font' },
    { key: 'fontSize', label: 'Size', control: 'number+unit', units: LENGTH_UNITS },
    {
      key: 'fontWeight',
      label: 'Weight',
      control: 'select',
      options: options(['100', '200', '300', '400', '500', '600', '700', '800', '900'], {
        '100': '100 Thin',
        '300': '300 Light',
        '400': '400 Regular',
        '500': '500 Medium',
        '600': '600 Semibold',
        '700': '700 Bold',
        '900': '900 Black',
      }),
    },
    { key: 'fontStyle', label: 'Style', control: 'segmented', options: capitalized(['normal', 'italic']) },
    { key: 'lineHeight', label: 'Line height', control: 'number+unit', units: ['', 'px', 'rem', 'em', '%'] },
    { key: 'letterSpacing', label: 'Letter spacing', control: 'number+unit', units: ['px', 'em', 'rem'] },
    { key: 'textAlign', label: 'Align', control: 'segmented', options: capitalized(['left', 'center', 'right', 'justify']) },
    {
      key: 'textTransform',
      label: 'Transform',
      control: 'select',
      options: options(['none', 'uppercase', 'lowercase', 'capitalize'], { none: 'None', uppercase: 'UPPERCASE', lowercase: 'lowercase', capitalize: 'Capitalize' }),
    },
    { key: 'textDecoration', label: 'Decoration', control: 'select', options: options(['none', 'underline', 'line-through', 'overline'], { none: 'None', underline: 'Underline', 'line-through': 'Strikethrough', overline: 'Overline' }) },
    { key: 'whiteSpace', label: 'Wrapping', control: 'select', options: options(['normal', 'nowrap', 'pre-line'], { normal: 'Wrap', nowrap: 'No wrap', 'pre-line': 'Keep line breaks' }) },
    { key: 'color', label: 'Color', control: 'color' },
  ],
  spacing: [
    { key: 'margin', label: 'Margin', control: 'sides', units: LENGTH_UNITS, sides: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] },
    { key: 'padding', label: 'Padding', control: 'sides', units: LENGTH_UNITS, sides: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] },
  ],
  background: [
    { key: 'backgroundColor', label: 'Color', control: 'color' },
    { key: 'backgroundSize', label: 'Size', control: 'select', options: capitalized(['auto', 'cover', 'contain']) },
    { key: 'backgroundPosition', label: 'Position', control: 'text' },
    { key: 'backgroundRepeat', label: 'Repeat', control: 'select', options: options(['repeat', 'no-repeat', 'repeat-x', 'repeat-y'], { repeat: 'Repeat', 'no-repeat': 'No repeat', 'repeat-x': 'Horizontally', 'repeat-y': 'Vertically' }) },
  ],
  border: [
    { key: 'borderWidth', label: 'Width', control: 'number+unit', units: ['px', 'rem', 'em'] },
    { key: 'borderStyle', label: 'Style', control: 'select', options: capitalized(['none', 'solid', 'dashed', 'dotted', 'double']) },
    { key: 'borderColor', label: 'Color', control: 'color' },
    { key: 'borderRadius', label: 'Radius', control: 'number+unit', units: LENGTH_UNITS, presets: [{ value: '0', label: 'None' }, { value: '4px', label: 'S' }, { value: '8px', label: 'M' }, { value: '16px', label: 'L' }, { value: '999px', label: 'Pill' }] },
  ],
  size: [
    // Two to a row: width and height, min, max; then overflow; aspect ratio and object fit; object position.
    { key: 'width', label: 'Width', control: 'number+unit', units: SIZE_UNITS, half: true, presets: [{ value: 'auto', label: 'Auto' }, { value: '100%', label: 'Full' }, { value: 'fit-content', label: 'Fit' }] },
    { key: 'height', label: 'Height', control: 'number+unit', units: SIZE_UNITS, half: true },
    { key: 'minWidth', label: 'Min width', control: 'number+unit', units: SIZE_UNITS, half: true },
    { key: 'minHeight', label: 'Min height', control: 'number+unit', units: SIZE_UNITS, half: true },
    { key: 'maxWidth', label: 'Max width', control: 'number+unit', units: SIZE_UNITS, half: true },
    { key: 'maxHeight', label: 'Max height', control: 'number+unit', units: SIZE_UNITS, half: true },
    // A list of text options for now (icons later).
    { key: 'overflow', label: 'Overflow', control: 'segmented', options: capitalized(['visible', 'hidden', 'auto', 'clip']) },
    { key: 'aspectRatio', label: 'Aspect ratio', control: 'text', placeholder: '16 / 9', half: true },
    { key: 'objectFit', label: 'Object fit', control: 'select', options: capitalized(['fill', 'contain', 'cover', 'none', 'scale-down']), half: true },
    { key: 'objectPosition', label: 'Object position', control: 'text', placeholder: 'center' },
  ],
  effects: [
    { key: 'opacity', label: 'Opacity', control: 'number+unit', units: [''] },
    { key: 'boxShadow', label: 'Shadow', control: 'text', placeholder: '0 4px 12px rgba(0, 0, 0, 0.15)', presets: [{ value: 'none', label: 'None' }, { value: '0 1px 3px rgba(0, 0, 0, 0.12)', label: 'S' }, { value: '0 4px 12px rgba(0, 0, 0, 0.15)', label: 'M' }, { value: '0 12px 32px rgba(0, 0, 0, 0.2)', label: 'L' }] },
    { key: 'transform', label: 'Transform', control: 'text' },
    { key: 'transition', label: 'Transition', control: 'text' },
    { key: 'filter', label: 'Filter', control: 'text' },
    { key: 'cursor', label: 'Cursor', control: 'select', options: capitalized(['auto', 'pointer', 'default', 'text', 'move', 'not-allowed']) },
  ],
};
