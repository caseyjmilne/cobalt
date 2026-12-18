<?php

namespace Cobalt\Render;

/**
 * Front-end HTML for one element type. The PHP counterpart of an element's `render` in
 * src/elements/ (keep the two in step).
 */
interface ElementRenderer {

	/**
	 * @param array  $node     The document node.
	 * @param array  $props    The node's props merged over the element's defaults.
	 * @param string $class    The node's class attribute: `co-<id>` and its global classes' names,
	 *                         which the compiled CSS targets.
	 * @param string $children The rendered children, already safe HTML.
	 */
	public function render( array $node, array $props, string $class, string $children ): string;

	/**
	 * @return array<string, mixed>
	 */
	public function defaultProps(): array;
}
