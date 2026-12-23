import featuresJson from '../../schema/style-features.json';

/**
 * Style features (schema/style-features.json): named sets of style properties an element type
 * supports, each a group in the Style tab. Mirrors includes/Elements/StyleFeatures.php.
 *
 *     "styles": "text"                                        a preset
 *     "styles": { "preset": "container", "border": false }    a preset, less a feature
 *     "styles": { "spacing": ["padding"], "typography": true } features, or some of their properties
 */

export type StyleFeatureId = 'typography' | 'spacing' | 'size' | 'position' | 'background' | 'border' | 'effects' | 'flexChild' | 'customCss';
export type StylePreset = 'none' | 'text' | 'container' | 'media';
export type StylesDeclaration = StylePreset | ({ preset?: StylePreset } & Partial<Record<StyleFeatureId, boolean | string[]>>);

const data = featuresJson as unknown as {
  features: Record<StyleFeatureId, { label: string; properties: string[]; implicit?: boolean }>;
  expand: Record<string, string[]>;
  presets: Record<StylePreset, StyleFeatureId[]>;
};

/**
 * An element's features with the implicit ones every element supports (flexChild: any element can
 * sit in a flex container), unless its styles turn them off. Parts have none. Mirrors
 * StyleFeatures::resolveForElement().
 */
export function resolveElementStyleFeatures(styles: StylesDeclaration | undefined): Partial<Record<StyleFeatureId, string[]>> {
  const features = resolveStyleFeatures(styles);
  const declared = typeof styles === 'object' ? (styles as Record<string, unknown>) : {};
  const ordered: Partial<Record<StyleFeatureId, string[]>> = {};
  for (const id of Object.keys(data.features) as StyleFeatureId[]) {
    if (features[id]) ordered[id] = features[id];
    else if (data.features[id].implicit && declared[id] !== false) ordered[id] = data.features[id].properties;
  }
  return ordered;
}

/** Feature ids, in the Style tab's order. */
export const STYLE_FEATURE_IDS = Object.keys(data.features) as StyleFeatureId[];

export function featureLabel(id: StyleFeatureId): string {
  return data.features[id].label;
}

/** Problems with an element.json `styles` value, as "path: message" lines (as the PHP side words them). */
export function styleErrors(styles: unknown): string[] {
  if (typeof styles === 'string') return styles in data.presets ? [] : [`styles: unknown preset "${styles}", expected one of ${Object.keys(data.presets).join(', ')}`];
  if (!styles || typeof styles !== 'object' || Array.isArray(styles)) return ['styles: must be a preset name or an object of style features'];

  const errors: string[] = [];
  for (const [key, value] of Object.entries(styles)) {
    if (key === 'preset') {
      if (typeof value !== 'string' || !(value in data.presets)) errors.push(`styles.preset: must be one of ${Object.keys(data.presets).join(', ')}`);
      continue;
    }
    const feature = data.features[key as StyleFeatureId];
    if (!feature) {
      errors.push(`styles.${key}: unknown style feature, expected preset or one of ${STYLE_FEATURE_IDS.join(', ')}`);
    } else if (Array.isArray(value)) {
      for (const property of value) {
        if (!feature.properties.includes(property)) errors.push(`styles.${key}: "${property}" is not one of its properties (${feature.properties.join(', ')})`);
      }
    } else if (typeof value !== 'boolean') {
      errors.push(`styles.${key}: must be true, false or a list of its properties`);
    }
  }
  return errors;
}

/** The features an element supports and their properties, in the Style tab's order. Expects a valid declaration. */
export function resolveStyleFeatures(styles: StylesDeclaration | undefined): Partial<Record<StyleFeatureId, string[]>> {
  if (!styles) return {};
  const declaration = typeof styles === 'string' ? { preset: styles } : styles;

  const chosen: Partial<Record<StyleFeatureId, string[]>> = {};
  for (const feature of data.presets[declaration.preset ?? 'none'] ?? []) chosen[feature] = data.features[feature].properties;
  for (const [key, value] of Object.entries(declaration)) {
    if (key === 'preset') continue;
    const feature = key as StyleFeatureId;
    if (value === true) chosen[feature] = data.features[feature].properties;
    else if (value === false) delete chosen[feature];
    else if (Array.isArray(value)) {
      const wanted = new Set(value.flatMap((property) => data.expand[property] ?? [property]));
      chosen[feature] = data.features[feature].properties.filter((property) => wanted.has(property));
    }
  }

  const ordered: Partial<Record<StyleFeatureId, string[]>> = {};
  for (const feature of STYLE_FEATURE_IDS) if (chosen[feature]) ordered[feature] = chosen[feature];
  return ordered;
}
