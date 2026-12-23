# Elements: `element.json`

An element type is declared once, in `element.json`. PHP reads it to validate, normalize and render documents; the editor gets it in its config and builds the Elements panel entry, the settings controls and the canvas rendering from it.

```json
{
  "name": "acme/button",
  "title": "Button",
  "description": "A link styled as a button.",
  "icon": "<svg viewBox=\"0 0 24 24\">…</svg>",
  "category": "basic",
  "version": 1,
  "inserter": true,
  "position": 15,
  "props": { … },
  "children": { "allowed": [] },
  "styles": { "preset": "text", "spacing": ["padding"] },
  "defaultStyles": { "base": { "paddingTop": "12px" } },
  "parts": { … },
  "template": { … }
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `name` | required | `vendor/name`, lowercase |
| `title` | required | Shown in the Elements panel, layers and settings |
| `icon` | `"box"` | A Cobalt icon name or SVG markup |
| `category` | `"basic"` | Elements panel grouping |
| `inserter` | `true` | `false` hides it from the Elements panel (patterns can still insert it) |
| `position` | none | Its place in the Elements panel, lower first. Cobalt's own are 10 apart (Box 10, Text 20), so yours can go in between: `15` puts it after Box. Without one, it comes after those with one, by name |
| `props` | required | The element's content settings, below |
| `children` | none allowed | Where it may go and what it may hold, below |
| `styles` | none | The Style tab groups it supports, below |
| `defaultStyles` | none | Styles a new node starts with; only properties it supports |
| `parts` | none | Inner pieces styled on their own, below |
| `layout` | none | A container always laid out one way, below |
| `link` | none | `"self"`: the element can link, and becomes the `<a>` (containers); `"content"`: its text is wrapped in the `<a>` (text). Needs a template. Every element also gets an ID field in the General tab |
| `template` | none | Its markup, below |

## Props

```json
"props": {
  "variant": {
    "type": "enum",
    "label": "Variant",
    "enum": ["solid", "outline", "link"],
    "default": "solid",
    "control": "segmented",
    "presets": [{ "value": "link", "label": "Link" }]
  },
  "text": { "type": "string", "label": "Text", "default": "Click me", "placeholder": "Button text" },
  "url":  { "type": "url", "label": "Link", "default": "", "when": { "prop": "variant", "is": "link" } },
  "size": { "type": "enum", "enum": ["sm", "lg"], "default": "sm", "control": "acme/size-toggle" }
}
```

| Prop type | Control by default | Value |
| --- | --- | --- |
| `string` | `text` | string |
| `rich-text` | `rich-text` | inline HTML, sanitized (bold, italic, links…) |
| `enum` | `select` | one of `enum` |
| `url` | `text` | string; unsafe URLs are dropped when rendered |
| `number` | `text` | number |
| `boolean` | `select` (Yes/No) | `true` / `false` |

Optional keys on a prop:

- `label`: the field label (defaults to the prop name).
- `default`: used when a node has no value. Must match the type (and `enum`).
- `control`: a built-in control (`text`, `select`, `segmented`, `number+unit`, `color`, `rich-text`, `font`: a searchable Google font picker, `code`: a CSS code editor), a plugin control (`vendor/name`, see [JavaScript API](javascript-api.md)), or `none` to hide the prop from the General tab.
- `placeholder`: shown in an empty field.
- `presets`: quick values offered under the field.
- `when`: show the field only while another prop has one of these values: `{ "prop": "variant", "is": "link" }` or `"is": ["link", "outline"]`.
- `responsive`: whether the value can differ per breakpoint.

## Styles: style features

`styles` decides which Style tab groups an element shows, and which style properties a node of it may set. PHP drops anything else when a document is saved.

| Feature | Properties |
| --- | --- |
| `typography` | fontFamily, fontSize, fontWeight, fontStyle, lineHeight, letterSpacing, textAlign, textTransform, textDecoration, whiteSpace, color |
| `spacing` | margin and padding, with their longhands |
| `background` | backgroundColor, backgroundImage, backgroundSize, backgroundPosition, backgroundRepeat |
| `border` | border and its sides, borderWidth, borderStyle, borderColor, borderRadius |
| `size` | width, height, min/max width and height, overflow, aspectRatio, objectFit, objectPosition |
| `position` | position, top, right, bottom, left (shown once positioned), zIndex, scrollMarginTop (Anchor offset) |
| `effects` | opacity, boxShadow, transform, transition, filter, cursor |
| `flexChild` | flexGrow, flexShrink, flexBasis, alignSelf, order. Every element has it unless its styles turn it off (`"flexChild": false`). The Style tab shows it only inside a flex container |
| `customCss` | customCss: CSS declarations (`color: red; --gap: 4px`), applied after the panel's. Every element has it unless its styles turn it off; declarations only (no `{ } < @ \`), `url()` only to the site's uploads |

Presets: `none`, `text` (spacing, position, typography, background, border, effects), `container` (spacing, size, position, background, border, effects), `media` (spacing, size, position, border, effects). The Style tab always shows sections in the order of `schema/style-features.json`.

```json
"styles": "text"                                         // a preset
"styles": { "typography": true, "spacing": ["padding"] } // only these
"styles": { "preset": "text", "background": false }      // a preset, minus one
"styles": { "preset": "container", "typography": ["color"] }
```

A list narrows a feature to some of its properties. `"margin"`, `"padding"` and `"border"` include their longhands.

## Templates

A template is the element's markup. Cobalt renders it on the canvas (React) and on the front end (PHP), producing the same HTML, so most elements need no render code at all.

```json
"template": {
  "tag": "a",
  "attrs": { "href": "{{url}}", "data-variant": "{{variant}}" },
  "children": [
    { "tag": "span", "part": "icon", "if": "icon", "attrs": { "aria-hidden": "true" }, "children": ["{{icon}}"] },
    "{{text}}"
  ]
}
```

| Node | Meaning |
| --- | --- |
| `"Hello {{name}}"` | Text; `{{prop}}` is replaced by the prop's value, escaped |
| `{ "tag", "attrs"?, "children"?, "if"?, "part"? }` | An element |
| `{ "html": "content" }` | A rich-text prop's sanitized HTML; must be its tag's only child. The first one is typed in place on the canvas |
| `{ "slot": "children" }` | The node's child elements |

- **Root**: the root is always a tag. It gets the node's class (`co-<id>` and its global classes), so it can't set `class`, `if` or `part`.
- **Tags**: only safe tags are allowed (div, span, p, h1–h6, section, header, footer, main, article, aside, nav, a, button, strong, em, small, ul, ol, li, figure, figcaption, img, blockquote, label, time, code, pre, hr, br). A tag can come from an enum prop, `"tag": "{{tag}}"`, as long as every enum value is a safe tag.
- **Attributes**: allowed are `href target rel title alt src srcset sizes width height loading decoding role type name datetime cite lang dir download class`, plus `aria-*` and `data-*`. There is no `style` and no `on*`. `href`, `src` and `cite` are dropped unless they are relative, `#…`, http(s), mailto or tel.
- **Conditions**: `"if": "icon"` renders the node when the prop is non-empty, true or non-zero. `"if": { "prop": "variant", "is": "link" }` (or a list) renders it when the prop matches.

### When a template is not enough

Pass a PHP renderer, and give the canvas the same markup with the [JavaScript API](javascript-api.md):

```php
cobalt_register_element( __DIR__ . '/elements/countdown', function ( array $node, array $props, string $class, string $children ): string {
	return '<div class="' . esc_attr( $class ) . '">' . esc_html( $props['until'] ) . '</div>';
} );
```

`$class` must go on the root tag. `$children` is safe HTML. A part's class is `co-{$node['id']}__<part>`. Prove the two match with the [parity kit](testing.md).

Cobalt's own elements are built this way: each is a folder under `elements/` with only an `element.json`, found automatically by PHP and bundled into the editor as data. Text is typed in place on the canvas because its template renders `{ "html": "content" }`, with no element-specific code.

## Layout

A container that is always laid out one way, like Cobalt's Flexbox:

```json
"children": { "allowed": null },
"layout": { "mode": "flex", "default": { "direction": "row", "gap": "16px" } }
```

New nodes start with `default`. Users set its settings per breakpoint in the Style tab's Layout section, for example a row on desktop and a column on mobile. The settings are the node's own: classes don't set them. The mode can't be changed. For `flex` the settings are `direction` (`row`, `column`, `row-reverse`, `column-reverse`), `justify` (`start`, `center`, `end`, `between`, `around`, `evenly`), `align` (`start`, `center`, `end`, `stretch`, `baseline`), `gap`, `columnGap` / `rowGap` (which win over `gap`), and `wrap` (`nowrap`, `wrap`, `wrap-reverse`). The element's children get the Flex child style group (grow, shrink, basis, align self, order), which works with classes and states like any style.

## Parts

Parts are inner pieces of an element that are styled on their own, like a button's icon. Each part has its own style features.

```json
"parts": {
  "icon": { "title": "Icon", "styles": { "typography": ["color", "fontSize"], "spacing": ["margin"] } }
}
```

- **Markup**: a template tag names its part with `"part": "icon"` and gets the class `co-<id>__icon`, placed before any class it sets itself.
- **Editor**: the Style tab gets a "Styling" picker: Whole element, or a part. A part's styles are responsive and have states. A part's `:hover` applies while the *element* is hovered (`.co-<id>:hover .co-<id>__icon`).
- **Classes**: global classes style the whole element, not parts.

## Children rules

```json
"children": { "allowed": ["acme/tab"], "max": 6 }   // on acme/tabs
"children": { "allowed": null, "parent": ["acme/tabs"] }  // on acme/tab
```

| Key | Default | Meaning |
| --- | --- | --- |
| `allowed` | `[]` (no children) | Child types it accepts; `null` for any |
| `parent` | `null` (anywhere) | The only types it may be placed inside |
| `max` | `null` (no limit) | The most children it holds; needs `allowed` |

Drag and drop (canvas and layers), inserting, moving and the document validators all enforce them. An element that takes children shows a drop zone; render them with `{ "slot": "children" }`.
