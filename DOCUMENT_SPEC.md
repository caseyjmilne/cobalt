# Page Builder Document Format: Spec v1

## Purpose

Define the JSON format that stores one page or template built in the builder. The editor (React) and the front-end renderer (PHP) both read from this single source of truth.

## Out of scope

Editor UI, rendering, drag-and-drop, the element registry implementation and CSS compilation. Those are separate tasks. This spec covers only the data shape, its validation and its storage.

## 1. Storage

| Item | Location |
|---|---|
| Document JSON | Post meta `_cobalt_document` (string, JSON-encoded) |
| Schema version | Inside the JSON (`schemaVersion`) |
| Compiled cache | Post meta `_cobalt_compiled` (written on save, never edited directly) |

- Encode with `wp_json_encode()` and store with `wp_slash()` so backslashes survive `update_post_meta`.
- Decode with `json_decode($raw, true)`. Treat invalid JSON as an empty document and log the error.
- Never store compiled HTML or CSS inside `_cobalt_document`.

## 2. Top-level shape

```json
{
  "schemaVersion": 1,
  "rootId": "root",
  "breakpoints": [ ... ],
  "nodes": { "<id>": { ... } }
}
```

| Key | Type | Required | Notes |
|---|---|---|---|
| `schemaVersion` | int | yes | Starts at 1. Bump it on breaking changes and add a migration (§8). |
| `rootId` | string | yes | Must exist in `nodes`, and that node's type must be `root`. |
| `breakpoints` | array | yes | Ordered from widest to narrowest (§3). |
| `nodes` | object | yes | A flat map keyed by node id (§4). |

Why a flat map: it gives O(1) lookup by id, simple immutable updates in the editor store, and easy moves (change the parent and the children arrays only).

## 3. Breakpoints

```json
{ "id": "desktop", "label": "Desktop", "width": 1440, "maxWidth": null }
```

| Key | Type | Notes |
|---|---|---|
| `id` | string | Slug, unique. `desktop` is required and must come first (it's the base). |
| `label` | string | Display name. |
| `width` | int | Artboard width in the editor (px). |
| `maxWidth` | int\|null | Media query max-width. `null` for the base breakpoint. |

Cascade is desktop-first. A breakpoint inherits every value from the breakpoints wider than it and overrides only the keys it sets.

Default set: desktop (1440, null), tablet (834, 1024), mobile (390, 767).

## 4. Node

```json
{
  "id": "n_8f3k2a",
  "type": "box",
  "name": "Hero",
  "parent": "root",
  "children": ["n_2kd9x1"],
  "props": {},
  "layout": {},
  "frame": {},
  "styles": {},
  "bindings": {},
  "flags": { "hidden": false, "locked": false }
}
```

| Key | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | Equal to its key in `nodes`. Format `n_` + 6–10 chars `[a-z0-9]`. |
| `type` | string | yes | A registered element type (`root`, `box`, `text`, … or `vendor/name` for plugins' elements), declared by its `element.json` (schema/element.schema.json). |
| `name` | string | no | Layer-panel label. Falls back to the type label. |
| `parent` | string\|null | yes | `null` only for the root. |
| `children` | string[] | yes | Ordered. Empty array if none. Order is also paint order in freeform. |
| `props` | object | yes | Element content and settings, validated by the element's registry schema (§4.1). |
| `layout` | object | containers only | How this node lays out its children (§5). |
| `frame` | object | if the parent is freeform | This node's position inside a freeform parent (§6). |
| `styles` | object | yes | Visual styles (§7). |
| `bindings` | object | yes | Dynamic data mapped onto props (§9). |
| `flags` | object | yes | `hidden` and `locked` are editor-only states. A node with `hidden: true` is not rendered on the front end. |

### 4.1 Props

- These are plain values only: strings, numbers, booleans, and arrays or objects of those.
- Each element type declares its props schema in the registry. Examples:
  - `text`: `{ "tag": "p", "content": "Hello" }`. `content` is sanitized HTML limited to inline tags: `strong`, `em`, `a`, `br`, `span`.
  - `image`: `{ "attachmentId": 123, "src": "", "alt": "", "size": "large" }`. `attachmentId` takes precedence over `src`.
  - `link`: `{ "href": "", "target": "_self", "rel": "" }`.
- Unknown props are kept on load and dropped on save, with a warning in debug mode.

## 5. Layout (containers)

```json
"layout": {
  "base": { "mode": "flex", "direction": "column", "gap": "24px", "align": "stretch", "justify": "start", "wrap": false },
  "tablet": { "gap": "16px" },
  "mobile": { "mode": "flow" }
}
```

- `mode` is one of `freeform`, `flex`, `grid` or `flow` (normal block flow).
- `base` holds the desktop values. Each breakpoint key holds only its overrides.
- Grid-specific keys: `columns` (CSS string, e.g. `"repeat(3, 1fr)"`), `rows`, `columnGap`, `rowGap`.
- `root` defaults to `{ "base": { "mode": "flow" } }`.

## 6. Frame (children of freeform parents)

```json
"frame": {
  "base":   { "x": 120, "y": 80, "w": 480, "h": "auto", "rotate": 0, "z": 2 },
  "mobile": { "x": 16, "y": 40, "w": "fill" }
}
```

| Key | Type | Notes |
|---|---|---|
| `x`, `y` | number | px, relative to the parent's content box. |
| `w`, `h` | number \| `"auto"` \| `"fill"` | `fill` = 100% of the parent's width or height. |
| `rotate` | number | Degrees. Default 0. |
| `z` | int | Stacking order within the parent. Default = index in `children`. |

- `frame` is ignored when the parent's resolved mode at a breakpoint is not `freeform`. It is still kept, so switching back restores the positions.
- Values are stored unscaled. Canvas zoom never affects the stored values.

## 7. Styles

```json
"styles": {
  "base":   { "padding": "48px 24px", "backgroundColor": "var(--co-color-surface)", "borderRadius": "12px" },
  "tablet": { "padding": "32px 16px" },
  "states": {
    "hover": { "base": { "backgroundColor": "#111" } }
  }
}
```

- Keys are camelCase CSS property names. Values are CSS strings (no unit objects).
- The structure is `base`, optional breakpoint ids, and optional `states` (`hover`, `focus`, `active`). Each state uses the same base/breakpoint shape.
- Allowed properties come from one shared allowlist (a PHP constant plus a JS export generated from the same JSON file). Anything off the allowlist is dropped on save.
- Values are sanitized: no `url(` except `url(` with an attachment-resolved URL, no `expression(`, no `;`, `{`, `}` or `<`.
- Design tokens are referenced as `var(--co-…)` and resolved by the CSS compiler.
- The compiler emits one class per node, `.co-<id>`, plus one rule per global class under the class's own name (`.card`); the node's markup carries both (`class="co-<id> card"`). Selectors are never stored in the document.
- Priority, highest first: the node's own state styles (`.co-<id>:hover`), its own styles (`.co-<id>.co-<id>`), its classes' state styles (`.card:hover`), its classes' styles (`.card`). Between classes, the site-wide class order decides (later wins), not the order in `classes`.

## 8. Versioning and migrations

- `schemaVersion` is checked on every load.
- Migrations live in an ordered list, `migrate_1_to_2()`, `migrate_2_to_3()`, …, each one pure (array in, array out).
- The PHP side owns migrations. The editor receives the migrated document from the REST endpoint and never sees an old version.
- Migrated documents are saved back only on an explicit user save, never on read.

## 9. Bindings (dynamic data)

```json
"bindings": {
  "content": { "source": "acf", "key": "hero_title", "context": "current", "fallback": "Welcome", "format": null },
  "attachmentId": { "source": "meta", "key": "_thumbnail_id", "context": "current" }
}
```

| Key | Type | Notes |
|---|---|---|
| (map key) | string | The prop name being bound. It must exist in the element's props schema. |
| `source` | string | `post`, `meta`, `acf`, `term`, `user`, `option` or `woo`. Further sources are registered via a filter. |
| `key` | string | Field or meta key, or a post property such as `post_title`. |
| `context` | string | `current` (the queried or loop post) or `post:<id>`. |
| `fallback` | scalar\|null | Used when the resolved value is empty. |
| `format` | string\|null | Optional formatter id (`date:F j, Y`, `currency`, `excerpt:20`). |

- A bound prop's static value in `props` stays as the editor placeholder.
- Resolution happens only in PHP (front end and editor preview endpoint). No resolution logic is stored in the document.

## 10. Invariants (validator must enforce)

1. `rootId` exists, its type is `root` and its parent is `null`.
2. Every `nodes` key equals that node's `id`.
3. Every id in `children` exists, and that child's `parent` points back.
4. Every non-root node appears in exactly one parent's `children`.
5. There are no cycles and no orphans (everything is reachable from root).
6. `type` is registered, and the parent's type allows this child type (registry `allowedChildren`).
7. Breakpoint ids used in `layout`, `frame` or `styles` exist in `breakpoints`.
8. `bindings` keys exist in the element's props schema.

The validator returns a list of errors (path + message). It doesn't throw. On save, any error blocks the write. On load, the editor shows the errors and offers a repair: drop orphans and fix back-references.

## 11. Full minimal example

See [`tests/fixtures/documents/minimal.json`](tests/fixtures/documents/minimal.json).

## 12. Deliverables

- `schema/document.schema.json`: a JSON Schema (draft 2020-12) covering §2–§9.
- `schema/style-properties.json`: the style allowlist. A build step exports it to PHP and to JS.
- PHP: a `DocumentRepository` (load/save via post meta), a `DocumentValidator` (§10), and a `DocumentMigrator` (§8, with only version 1 for now).
- TypeScript: types mirroring this spec (`Document`, `Node`, `Breakpoint`, `Binding`, …).
- Fixtures in `tests/fixtures/documents/`: `minimal.json` (the §11 example), plus one invalid fixture per invariant in §10.
- PHPUnit class-style tests: the validator against every fixture, and a save/load round-trip test that preserves the document byte-for-byte after normalization.
