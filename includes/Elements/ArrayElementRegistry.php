<?php

namespace Cobalt\Elements;

use Cobalt\Elements\ElementRegistry;

/**
 * Element registry backed by a plain array of definitions:
 *
 *     array(
 *         'text' => array( 'props' => array( 'tag', 'content' ), 'allowedChildren' => array() ),
 *         'box'  => array( 'props' => array( 'tag' ), 'allowedChildren' => null ),
 *     )
 */
class ArrayElementRegistry implements ElementRegistry {

	/** @var array<string, array{props?: string[], allowedChildren?: string[]|null}> */
	private $definitions;

	public function __construct( array $definitions ) {
		$this->definitions = $definitions;
	}

	public function has( string $type ): bool {
		return isset( $this->definitions[ $type ] );
	}

	public function allowedChildren( string $type ): ?array {
		if ( ! $this->has( $type ) ) {
			return array();
		}
		return array_key_exists( 'allowedChildren', $this->definitions[ $type ] )
			? $this->definitions[ $type ]['allowedChildren']
			: null;
	}

	public function propNames( string $type ): array {
		return $this->definitions[ $type ]['props'] ?? array();
	}
}
