<?php

namespace Cobalt\Render\Elements;

use Cobalt\Render\ElementRenderer;

class RootRenderer implements ElementRenderer {

	public function defaultProps(): array {
		return array();
	}

	public function render( array $node, array $props, string $class, string $children ): string {
		return '<div class="' . htmlspecialchars( $class, ENT_QUOTES ) . '">' . $children . '</div>';
	}
}
