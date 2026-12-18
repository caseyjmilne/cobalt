# Testing: the parity kit

Cobalt renders an element twice: on the editor canvas (React) and on the front end (PHP). A [template](elements.md#templates) is rendered by both engines identically. The parity kit lets you prove that for your own templates, and pin your markup down, from a list of cases.

## Cases

A cases file holds a manifest (inline, or a path relative to the file) and the expected HTML for given props:

```json
{
  "manifest": "../../elements/button/element.json",
  "cases": [
    { "name": "defaults", "props": {}, "html": "<a class=\"co-n_case0001\" href=\"#\">Click me</a>" },
    { "name": "with icon", "props": { "icon": "★" }, "html": "<a class=\"co-n_case0001\" href=\"#\"><span class=\"co-n_case0001__icon\">★</span>Click me</a>" },
    { "name": "classes", "props": {}, "class": "co-n_case0001 primary", "html": "<a class=\"co-n_case0001 primary\" href=\"#\">Click me</a>" },
    { "name": "children", "props": {}, "children": true, "html": "<a class=\"co-n_case0001\" href=\"#\">Click me<i>child</i></a>" }
  ]
}
```

- A case's `props` go over the props' defaults, as on a page.
- The node id is always `n_case0001`.
- `class` replaces the root's class.
- `children: true` puts `<i>child</i>` in the children slot.

## PHP (PHPUnit)

```php
use Cobalt\Elements\TemplateCases;
use PHPUnit\Framework\TestCase;

class ButtonTemplateTest extends TestCase {

	public function testTheTemplateRendersTheCases(): void {
		$this->assertSame( array(), TemplateCases::checkFile( __DIR__ . '/fixtures/button-cases.json' ) );
	}
}
```

`TemplateCases::check( $manifest, $cases )` takes arrays instead. Both return the failures by case name, e.g. `array( 'with icon' => 'expected …, got …' )`, or an empty array when every case passes.

## JavaScript (Vitest with jsdom)

```ts
import { checkTemplateCases } from 'cobalt/src/elements/templateCases';
import manifest from '../elements/button/element.json';
import cases from './fixtures/button-cases.json';

it('renders the cases on the canvas', () => {
  expect(checkTemplateCases(manifest, cases.cases)).toEqual({});
});
```

Run the same cases file in both suites. If both pass, the canvas and the front end render the same markup.

## Elements with render code

Elements that use a PHP renderer and `cobalt.elements.register()` can't use the kit directly. Render the same cases with both of your renderers and compare them with the expected HTML in the same way. Cobalt's own suites do this for whole documents with `tests/fixtures/render`.
