// Exports schema/style-properties.json to PHP and JS so both sides share one allowlist.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { properties } = JSON.parse(readFileSync(resolve(root, 'schema/style-properties.json'), 'utf8'));

const banner = 'Generated from schema/style-properties.json by scripts/export-style-properties.mjs. Do not edit.';

const php = `<?php
// ${banner}

namespace Cobalt\\Document;

final class StyleProperties {

\tconst ALLOWED = array(
${properties.map((p) => `\t\t'${p}',`).join('\n')}
\t);
}
`;

const js = `// ${banner}

export const STYLE_PROPERTIES = Object.freeze(${JSON.stringify(properties, null, 2)});
`;

writeFileSync(resolve(root, 'includes/Document/StyleProperties.php'), php);
writeFileSync(resolve(root, 'src/document/styleProperties.js'), js);
console.log(`Exported ${properties.length} style properties.`);
