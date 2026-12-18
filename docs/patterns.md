# Patterns: `pattern.json`

A pattern is a ready-made tree of elements, such as a card made of a box, a heading, some text and a button. It appears under "Patterns" in the Elements panel. Dragging it in inserts ordinary nodes as one undo step, which can then be edited like any others. Patterns need no element or render code of their own.

```json
{
  "$schema": "../../../cobalt/schema/pattern.schema.json",
  "name": "acme/card",
  "title": "Card",
  "content": {
    "type": "box",
    "name": "Card",
    "props": { "tag": "article" },
    "styles": { "base": { "paddingTop": "24px", "backgroundColor": "#eef2ff" }, "mobile": { "paddingTop": "16px" } },
    "children": [
      { "type": "text", "props": { "tag": "h3", "content": "Card title" } },
      { "type": "text", "props": { "content": "Some text about it." } },
      { "type": "acme/button", "props": { "text": "Read more" } }
    ]
  }
}
```

```php
add_action( 'cobalt_register_patterns', function () {
	cobalt_register_pattern( __DIR__ . '/patterns/card' );
} );
```

| Key | Default | Meaning |
| --- | --- | --- |
| `name` | required | `vendor/name` |
| `title` | required | Shown in the Elements panel |
| `description`, `icon` | | As for elements |
| `category` | `"patterns"` | |
| `content` | required | The root node |

Each node is `{ type, name?, props?, styles?, children? }`:

- `name` is the node's name in the layers panel.
- `props` and `styles` go over the element's defaults. `styles` has the same shape as on a saved node: `base`, breakpoint ids (`tablet`, `mobile`) and `states`.

Patterns are checked when they are registered, against the element types and with the same validator as saved documents. A pattern can't name an unknown type, a prop or style the element doesn't support, or an unsafe style value. It must also follow the children rules. Errors name the spot: `content.children[2].props.colour: not a prop of "acme/button"`.

Register patterns on `cobalt_register_patterns`. It runs after `cobalt_register_elements`, so a pattern can use any plugin's elements.
