# JavaScript API

The editor's public API is `window.cobalt`. Use it for what JSON can't express: custom controls, and canvas code for elements that don't use a template.

## Getting the API

The editor loads as a module, so it starts *after* your script. Queue a callback; it runs when the editor is ready, before the first render. Callbacks pushed later run at once.

```js
( window.cobaltOnReady = window.cobaltOnReady || [] ).push( ( cobalt ) => {
	// cobalt === window.cobalt
} );
```

Enqueue the script on `cobalt_editor_enqueue_assets`:

```php
add_action( 'cobalt_editor_enqueue_assets', function () {
	wp_enqueue_script( 'acme-cobalt', plugins_url( 'editor.js', __FILE__ ), array(), '1.0', true );
} );
```

No build step or React is needed. `cobalt.h` is React's `createElement`.

## `cobalt.controls`

```js
cobalt.controls.register( 'acme/size-toggle', ( { value, commit, h } ) =>
	h( 'div', null, [ 'sm', 'lg' ].map( ( size ) =>
		h( 'button', { key: size, type: 'button', 'aria-pressed': value === size, onClick: () => commit( size ) }, size )
	) )
);
```

Then use it from `element.json`: `"control": "acme/size-toggle"`.

A control receives:

| Prop | Meaning |
| --- | --- |
| `value` | The current value, as a string (`""` when unset) |
| `commit( value )` | Saves a value; `""` clears it. Numbers and booleans are converted from strings for `number` and `boolean` props |
| `id`, `label` | For the field's input |
| `muted` | The value is inherited (from a wider breakpoint, a class or another state) |
| `disabled`, `placeholder` | |
| `def` | The control's definition (options for enums, units…) |
| `h` | `createElement` |

Control types must be namespaced (`vendor/name`) and can be registered once. When a control's script doesn't load, the field falls back to a text input, so the setting can still be edited.

`cobalt.controls.has( type )` tells whether a control is registered.

## `cobalt.elements`

```js
cobalt.elements.register( 'acme/countdown', {
	render: ( { props, attributes, children, h } ) => h( 'div', attributes, props.until ),
} );
```

This gives canvas code to an element registered in PHP. Its manifest must come from `cobalt_register_element()`. Spread `attributes` (the `co-<id>` class and the editor's `data-co-*` attributes) on the root. Elements with a template don't need this. An element with neither shows a placeholder on the canvas.

| Render prop | Meaning |
| --- | --- |
| `props` | The node's props over the element's defaults |
| `attributes` | For the root tag |
| `children` | The rendered child nodes |
| `node` | The document node (`node.id` for part classes: `co-${node.id}__icon`) |
| `h` | `createElement` |

`cobalt.elements.get( name )` and `cobalt.elements.list()` describe element types: `{ name, title, category, parts }`.

## `cobalt.patterns`

`cobalt.patterns.list()` lists the registered patterns: `{ name, title, category }`. Patterns are registered in PHP; see [Patterns](patterns.md).

## Versioning

`cobalt.version` is the API version, currently `1`. It changes only when the API changes in a way plugins need to know about.

## Older queues

`window.cobaltControls.push( { type, render } )` and `window.cobaltElements.push( { name, render } )` still work. Prefer `cobaltOnReady`.
