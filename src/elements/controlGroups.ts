import type { ControlGroup, ControlOption } from './types';

/** Shared style control groups. Elements list the groups they support. */

const LENGTH_UNITS = ['px', 'rem', 'em', '%'];

const options = (values: string[], labels: Record<string, string> = {}): ControlOption[] =>
  values.map((value) => ({ value, label: labels[value] ?? value }));

export const typographyGroup: ControlGroup = {
  id: 'typography',
  label: 'Typography',
  controls: [
    { key: 'fontFamily', label: 'Font', control: 'text' },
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
    { key: 'lineHeight', label: 'Line height', control: 'number+unit', units: ['', 'px', 'rem', 'em', '%'] },
    { key: 'letterSpacing', label: 'Letter spacing', control: 'number+unit', units: ['px', 'em', 'rem'] },
    {
      key: 'textAlign',
      label: 'Align',
      control: 'segmented',
      options: options(['left', 'center', 'right', 'justify'], { left: 'Left', center: 'Center', right: 'Right', justify: 'Justify' }),
    },
    {
      key: 'textTransform',
      label: 'Transform',
      control: 'select',
      options: options(['none', 'uppercase', 'lowercase', 'capitalize'], {
        none: 'None',
        uppercase: 'UPPERCASE',
        lowercase: 'lowercase',
        capitalize: 'Capitalize',
      }),
    },
    { key: 'color', label: 'Color', control: 'color' },
  ],
};

export const spacingGroup: ControlGroup = {
  id: 'spacing',
  label: 'Spacing',
  controls: [
    { key: 'margin', label: 'Margin', control: 'sides', units: LENGTH_UNITS, sides: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] },
    { key: 'padding', label: 'Padding', control: 'sides', units: LENGTH_UNITS, sides: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] },
  ],
};

export const backgroundGroup: ControlGroup = {
  id: 'background',
  label: 'Background',
  controls: [{ key: 'backgroundColor', label: 'Color', control: 'color' }],
};
