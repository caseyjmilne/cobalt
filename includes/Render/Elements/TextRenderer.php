<?php

namespace Cobalt\Render\Elements;

use Cobalt\Render\ElementRenderer;
use Cobalt\Render\InlineHtml;

class TextRenderer implements ElementRenderer {

	const TAGS = array( 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div' );

	public function defaultProps(): array {
		return array(
			'tag'     => 'p',
			'content' => 'Text',
		);
	}

	public function render( array $node, array $props, string $class, string $children ): string {
		$tag     = in_array( $props['tag'] ?? null, self::TAGS, true ) ? $props['tag'] : 'p';
		$content = is_string( $props['content'] ?? null ) ? $props['content'] : '';
		return '<' . $tag . ' class="' . htmlspecialchars( $class, ENT_QUOTES ) . '">' . InlineHtml::sanitize( $content ) . '</' . $tag . '>';
	}
}
