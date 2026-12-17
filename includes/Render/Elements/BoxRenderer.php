<?php

namespace Cobalt\Render\Elements;

use Cobalt\Render\ElementRenderer;

class BoxRenderer implements ElementRenderer {

	const TAGS = array( 'div', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav' );

	public function defaultProps(): array {
		return array( 'tag' => 'div' );
	}

	public function render( array $node, array $props, string $class, string $children ): string {
		$tag = in_array( $props['tag'] ?? null, self::TAGS, true ) ? $props['tag'] : 'div';
		return '<' . $tag . ' class="' . htmlspecialchars( $class, ENT_QUOTES ) . '">' . $children . '</' . $tag . '>';
	}
}
