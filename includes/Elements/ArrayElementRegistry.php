<?php

namespace Cobalt\Elements;

use Cobalt\Elements\ElementRegistry;

/**
 * Element registry backed by a plain array of definitions:
 *
 *     array(
 *         'text' => array( 'props' => array( 'tag', 'content' ), 'allowedChildren' => array(), 'styles' => array( 'color' ) ),
 *         'box'  => array( 'props' => array( 'tag' ), 'allowedChildren' => null ),
 *     )
 */
class ArrayElementRegistry implements ElementRegistry {

	/** @var array<string, array{props?: string[], allowedChildren?: string[]|null, parents?: string[], max?: int, styles?: string[]}> */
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

	/** A definition's 'parents', or null: anywhere. */
	public function allowedParents( string $type ): ?array {
		return $this->definitions[ $type ]['parents'] ?? null;
	}

	/** A definition's 'max', or null: no limit. */
	public function maxChildren( string $type ): ?int {
		return $this->definitions[ $type ]['max'] ?? null;
	}

	/** A definition's 'parts' (part => style properties), or none. */
	public function parts( string $type ): array {
		return $this->definitions[ $type ]['parts'] ?? array();
	}

	/** A definition's 'layout' (a mode), or null. */
	public function layoutMode( string $type ): ?string {
		return $this->definitions[ $type ]['layout'] ?? null;
	}

	/** A definition's 'link' (a link mode), or null. */
	public function linkMode( string $type ): ?string {
		return $this->definitions[ $type ]['link'] ?? null;
	}

	public function propNames( string $type ): array {
		return $this->definitions[ $type ]['props'] ?? array();
	}

	/** A definition's 'styles' (a list of properties), or null: no limit. */
	public function styleProperties( string $type ): ?array {
		return $this->definitions[ $type ]['styles'] ?? null;
	}
}
