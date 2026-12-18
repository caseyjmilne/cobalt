# Extending Cobalt

Plugins can add their own element types, patterns and controls to the Cobalt editor. Most of it is declarative JSON that Cobalt checks when it is registered, so a mistake is reported with the exact path (`props.size.default: must be one of the enum values`) instead of breaking a page.

| Guide | What it covers |
| --- | --- |
| [Elements](elements.md) | `element.json`: props, content controls, style features, templates, parts, children rules |
| [Patterns](patterns.md) | `pattern.json`: ready-made trees of elements in the Elements panel |
| [JavaScript API](javascript-api.md) | `window.cobalt`: canvas code for elements, custom controls |
| [Testing](testing.md) | The parity kit: proving the canvas and the front end render the same markup |

Schemas for editor autocompletion and validation:

- `schema/element.schema.json`
- `schema/pattern.schema.json`
- `schema/style-features.json` (the style features and presets)
- `schema/document.schema.json` (the saved document)

## The smallest element

`my-plugin/elements/badge/element.json`:

```json
{
  "$schema": "../../../cobalt/schema/element.schema.json",
  "name": "acme/badge",
  "title": "Badge",
  "props": {
    "text": { "type": "string", "default": "New" }
  },
  "styles": "text",
  "template": { "tag": "span", "children": ["{{text}}"] }
}
```

`my-plugin/my-plugin.php`:

```php
add_action( 'cobalt_register_elements', function () {
	cobalt_register_element( __DIR__ . '/elements/badge' );
} );
```

With that, the editor offers a Badge with a Text field and the Typography, Spacing, Background, Border and Effects style groups. The canvas and the front end both render `<span class="co-<id>">New</span>`, and no PHP or JavaScript render code is needed.

## Hooks and functions

| PHP | When |
| --- | --- |
| `cobalt_register_element( $path_or_array, $renderer = null )` | On `cobalt_register_elements` |
| `cobalt_register_pattern( $path_or_array )` | On `cobalt_register_patterns` |
| `do_action( 'cobalt_editor_enqueue_assets', $post )` | Enqueue editor scripts here (custom controls, canvas code). `$post` is null for the test document. |

Both register functions return `false` and report the problem with `_doing_it_wrong()` (shown with `WP_DEBUG` on) when a manifest is invalid.

Third-party names are always namespaced: `vendor/name`. Bare names are reserved for Cobalt.
