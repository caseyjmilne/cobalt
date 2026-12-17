<?php

namespace Cobalt\Render;

use Cobalt\Document\StyleProperties;

/**
 * Front-end CSS for a document: one `.pb-<id>` rule per node from its base layout, base styles
 * and, inside freeform parents, its base frame. Breakpoints and states are not handled yet.
 *
 * A port of src/renderer/generateCss.ts. Both must produce identical CSS for the same document;
 * tests/fixtures/render/*.css is checked by the PHP and the JS tests.
 */
class CssCompiler {

	const UNSAFE_VALUE = '/[;{}<]|expression\(/i';

	const ALIGN = array(
		'start'    => 'flex-start',
		'end'      => 'flex-end',
		'center'   => 'center',
		'stretch'  => 'stretch',
		'baseline' => 'baseline',
	);

	const JUSTIFY = array(
		'start'   => 'flex-start',
		'end'     => 'flex-end',
		'center'  => 'center',
		'between' => 'space-between',
		'around'  => 'space-around',
		'evenly'  => 'space-evenly',
	);

	public function compile( array $document ): string {
		$nodes = isset( $document['nodes'] ) && is_array( $document['nodes'] ) ? $document['nodes'] : array();
		$rules = array();

		foreach ( $nodes as $id => $node ) {
			if ( ! is_array( $node ) || ! empty( $node['flags']['hidden'] ) || ! self::isSafeId( (string) $id ) ) {
				continue;
			}

			$frame = $this->frameDeclarations( $node, $nodes );

			// Framed nodes sit exactly at x/y: reset browser default margins, before the node's own styles.
			$declarations = array_merge(
				$frame ? array( 'margin: 0' ) : array(),
				$this->layoutDeclarations( $node['layout']['base'] ?? null ),
				$this->styleDeclarations( $node['styles']['base'] ?? null ),
				$frame
			);

			// A freeform container is the positioning context for its framed children.
			if ( 'freeform' === self::layoutMode( $node ) ) {
				array_unshift( $declarations, 'position: relative' );
			}

			if ( $declarations ) {
				$rules[] = '.pb-' . $id . " {\n  " . implode( ";\n  ", $declarations ) . ";\n}";
			}
		}

		return implode( "\n\n", $rules );
	}

	public static function isSafeValue( $value ): bool {
		return is_string( $value ) && ! preg_match( self::UNSAFE_VALUE, $value );
	}

	/** Node ids end up in selectors, so only the spec's id format is used. */
	public static function isSafeId( string $id ): bool {
		return (bool) preg_match( '/^(root|n_[a-z0-9]{6,10})$/', $id );
	}

	private function styleDeclarations( $values ): array {
		if ( ! is_array( $values ) ) {
			return array();
		}

		$declarations = array();
		foreach ( $values as $property => $value ) {
			if ( in_array( (string) $property, StyleProperties::ALLOWED, true ) && self::isSafeValue( $value ) ) {
				$declarations[] = self::kebab( (string) $property ) . ': ' . $value;
			}
		}
		return $declarations;
	}

	private function layoutDeclarations( $layout ): array {
		if ( ! is_array( $layout ) ) {
			return array();
		}

		$declarations = array();
		$add          = function ( string $property, $value ) use ( &$declarations ) {
			if ( null !== $value ) {
				$declarations[] = $property . ': ' . $value;
			}
		};
		$safe         = function ( $value ) {
			return self::isSafeValue( $value ) ? $value : null;
		};
		$align        = isset( $layout['align'] ) ? ( self::ALIGN[ $layout['align'] ] ?? null ) : null;
		$justify      = isset( $layout['justify'] ) ? ( self::JUSTIFY[ $layout['justify'] ] ?? null ) : null;
		$mode         = $layout['mode'] ?? null;

		if ( 'flex' === $mode ) {
			$direction = $layout['direction'] ?? null;
			$add( 'display', 'flex' );
			$add( 'flex-direction', in_array( $direction, array( 'row', 'column', 'row-reverse', 'column-reverse' ), true ) ? $direction : null );
			$add( 'flex-wrap', ! empty( $layout['wrap'] ) ? 'wrap' : null );
			$add( 'gap', $safe( $layout['gap'] ?? null ) );
			$add( 'align-items', $align );
			$add( 'justify-content', $justify );
		} elseif ( 'grid' === $mode ) {
			$add( 'display', 'grid' );
			$add( 'grid-template-columns', $safe( $layout['columns'] ?? null ) );
			$add( 'grid-template-rows', $safe( $layout['rows'] ?? null ) );
			$add( 'gap', $safe( $layout['gap'] ?? null ) );
			$add( 'column-gap', $safe( $layout['columnGap'] ?? null ) );
			$add( 'row-gap', $safe( $layout['rowGap'] ?? null ) );
			$add( 'align-items', $align );
			$add( 'justify-content', $justify );
		}

		return $declarations;
	}

	private function frameDeclarations( array $node, array $nodes ): array {
		$parentId = $node['parent'] ?? null;
		$parent   = is_string( $parentId ) && isset( $nodes[ $parentId ] ) && is_array( $nodes[ $parentId ] ) ? $nodes[ $parentId ] : null;
		$frame    = $node['frame']['base'] ?? null;

		// frame is ignored unless the parent is freeform (spec §6).
		if ( ! $parent || ! is_array( $frame ) || 'freeform' !== self::layoutMode( $parent ) ) {
			return array();
		}

		// x/y are relative to the parent's content box (spec §6), but an absolutely positioned box is
		// placed from the parent's padding edge, so add the parent's padding.
		$padding      = self::paddingOf( $parent['styles']['base'] ?? null );
		$declarations = array(
			'position: absolute',
			'left: ' . self::offset( $padding['left'], $frame['x'] ?? null ),
			'top: ' . self::offset( $padding['top'], $frame['y'] ?? null ),
		);

		$width  = self::size( $frame['w'] ?? null, $padding['left'], $padding['right'] );
		$height = self::size( $frame['h'] ?? null, $padding['top'], $padding['bottom'] );
		if ( null !== $width ) {
			$declarations[] = 'width: ' . $width;
		}
		if ( null !== $height ) {
			$declarations[] = 'height: ' . $height;
		}

		$rotate = $frame['rotate'] ?? 0;
		if ( self::isNumber( $rotate ) && 0 != $rotate ) { // phpcs:ignore WordPress.PHP.StrictComparisons -- 0 and 0.0 alike.
			$declarations[] = 'transform: rotate(' . self::number( $rotate ) . 'deg)';
		}

		$z              = isset( $frame['z'] ) && is_int( $frame['z'] ) ? $frame['z'] : array_search( $node['id'] ?? null, $parent['children'] ?? array(), true );
		$declarations[] = 'z-index: ' . ( false === $z ? -1 : $z );

		return $declarations;
	}

	/**
	 * The four padding sides from a node's styles: the `padding` shorthand, then any longhands.
	 *
	 * @return array{top: ?string, right: ?string, bottom: ?string, left: ?string}
	 */
	public static function paddingOf( $styles ): array {
		$styles  = is_array( $styles ) ? $styles : array();
		$safe    = function ( $value ) {
			return self::isSafeValue( $value ) && '' !== trim( $value ) ? trim( $value ) : null;
		};
		$padding = array( 'top' => null, 'right' => null, 'bottom' => null, 'left' => null );

		$shorthand = $safe( $styles['padding'] ?? null );
		if ( null !== $shorthand ) {
			$parts = self::splitCssValue( $shorthand );
			if ( count( $parts ) >= 1 && count( $parts ) <= 4 ) {
				$top    = $parts[0];
				$right  = $parts[1] ?? $top;
				$bottom = $parts[2] ?? $top;
				$left   = $parts[3] ?? $right;
				$padding = array( 'top' => $top, 'right' => $right, 'bottom' => $bottom, 'left' => $left );
			}
		}

		foreach ( array( 'top' => 'paddingTop', 'right' => 'paddingRight', 'bottom' => 'paddingBottom', 'left' => 'paddingLeft' ) as $side => $property ) {
			$value = $safe( $styles[ $property ] ?? null );
			if ( null !== $value ) {
				$padding[ $side ] = $value;
			}
		}

		return $padding;
	}

	/** Splits a CSS value on top-level whitespace, keeping calc(), var() etc. whole. */
	public static function splitCssValue( string $value ): array {
		$parts   = array();
		$depth   = 0;
		$current = '';

		foreach ( preg_split( '//u', trim( $value ), -1, PREG_SPLIT_NO_EMPTY ) as $char ) {
			if ( '(' === $char ) {
				$depth++;
			}
			if ( ')' === $char ) {
				$depth = max( 0, $depth - 1 );
			}
			if ( preg_match( '/\s/u', $char ) && 0 === $depth ) {
				if ( '' !== $current ) {
					$parts[] = $current;
				}
				$current = '';
			} else {
				$current .= $char;
			}
		}
		if ( '' !== $current ) {
			$parts[] = $current;
		}

		return $parts;
	}

	private static function layoutMode( array $node ): string {
		$mode = $node['layout']['base']['mode'] ?? 'flow';
		return is_string( $mode ) ? $mode : 'flow';
	}

	private static function isZero( ?string $value ): bool {
		return null === $value || (bool) preg_match( '/^0(px|%|r?em|vw|vh)?$/', $value );
	}

	private static function offset( ?string $padding, $value ): string {
		return self::isZero( $padding ) ? self::px( $value ) : 'calc(' . $padding . ' + ' . self::px( $value ) . ')';
	}

	private static function size( $value, ?string $paddingStart, ?string $paddingEnd ): ?string {
		if ( 'fill' === $value ) {
			$paddings = array_values(
				array_filter(
					array( $paddingStart, $paddingEnd ),
					function ( $padding ) {
						return ! self::isZero( $padding );
					}
				)
			);
			return $paddings ? 'calc(100% - ' . implode( ' - ', $paddings ) . ')' : '100%';
		}
		if ( 'auto' === $value ) {
			return 'auto';
		}
		if ( self::isNumber( $value ) ) {
			return self::number( $value ) . 'px';
		}
		return null;
	}

	private static function px( $value ): string {
		return ( self::isNumber( $value ) ? self::number( $value ) : '0' ) . 'px';
	}

	private static function isNumber( $value ): bool {
		return ( is_int( $value ) || is_float( $value ) ) && is_finite( (float) $value );
	}

	/** Formats a number like JavaScript does: 120 → "120", 1.5 → "1.5". */
	private static function number( $value ): string {
		if ( is_int( $value ) || floor( $value ) == $value ) { // phpcs:ignore WordPress.PHP.StrictComparisons
			return (string) (int) $value;
		}
		return rtrim( rtrim( sprintf( '%.10F', $value ), '0' ), '.' );
	}

	private static function kebab( string $property ): string {
		return strtolower( preg_replace( '/[A-Z]/', '-$0', $property ) );
	}
}
