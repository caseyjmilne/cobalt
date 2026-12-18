<?php

namespace Cobalt\Render\Elements;

use Cobalt\Render\ElementRenderer;

/** A plugin's element renderer given as a callable (see cobalt_register_element()). */
final class CallbackRenderer implements ElementRenderer {

	/** @var callable */
	private $callback;

	/** @var array */
	private $defaults;

	public function __construct( callable $callback, array $defaults ) {
		$this->callback = $callback;
		$this->defaults = $defaults;
	}

	public function defaultProps(): array {
		return $this->defaults;
	}

	public function render( array $node, array $props, string $class, string $children ): string {
		return (string) call_user_func( $this->callback, $node, $props, $class, $children );
	}
}
