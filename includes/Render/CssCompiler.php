<?php

namespace Cobalt\Render;

use Cobalt\Document\StyleProperties;

/**
 * Front-end CSS for a document: one `.co-<id>` rule per node, from its layout, styles and (inside
 * a freeform parent) its frame, resolved at every breakpoint through the desktop-first cascade.
 *
 * A declaration that is the same at every breakpoint goes in the plain rule. One that differs is
 * emitted only for the widths where it applies, as a media query range per run of breakpoints
 * with the same value, so no rule ever has to undo another.
 *
 * Styles are merged as the editor's style panel resolves them: the node's classes in order, then
 * its own styles (later wins). Each state gets a `.co-<id>:<state>` rule with the values that
 * differ from the normal ones there. Mirrors src/renderer/generateCss.ts.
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

	/** The states that get rules, in this order: with equal specificity, a later one wins. */
	const STATES = array( 'hover', 'focus', 'active' );

	/**
	 * @param array<int, array{id: string|int, name: string, styles: array}> $classes The global
	 *        classes the document uses, in the site-wide class order (later wins): drafts in
	 *        preview mode, published ones for the live site.
	 */
	public function compile( array $document, array $classes = array() ): string {
		$nodes       = isset( $document['nodes'] ) && is_array( $document['nodes'] ) ? $document['nodes'] : array();
		$breakpoints = self::usableBreakpoints( $document );
		$sections    = array();
		$visible     = array();
		foreach ( $nodes as $id => $node ) {
			if ( is_array( $node ) && empty( $node['flags']['hidden'] ) && self::isSafeId( (string) $id ) ) {
				$visible[ (string) $id ] = $node;
			}
		}

		// 1. Each class's styles, in the site-wide order.
		foreach ( $classes as $class ) {
			$selector   = '.' . self::cssIdent( (string) $class['name'] );
			$sections[] = $this->section(
				$breakpoints,
				function ( callable $emit ) use ( $class, $breakpoints, $selector ) {
					$emit( $selector, $this->perBreakpoint( $class['styles'] ?? null, $breakpoints ) );
				}
			);
		}

		// 2. Each state of each class.
		foreach ( self::STATES as $state ) {
			foreach ( $classes as $class ) {
				$selector   = '.' . self::cssIdent( (string) $class['name'] ) . ':' . $state;
				$sections[] = $this->section(
					$breakpoints,
					function ( callable $emit ) use ( $class, $breakpoints, $selector, $state ) {
						$emit( $selector, $this->perBreakpoint( $class['styles']['states'][ $state ] ?? null, $breakpoints ) );
					}
				);
			}
		}

		// 3. The nodes' own rules: layout, styles, frame, visibility.
		$sections[] = $this->section(
			$breakpoints,
			function ( callable $emit ) use ( $visible, $nodes, $breakpoints, $classes ) {
				foreach ( $visible as $id => $node ) {
					$perBreakpoint = array();
					foreach ( array_keys( $breakpoints ) as $index ) {
						$perBreakpoint[] = $this->nodeDeclarations( $node, $nodes, $breakpoints, $index, $classes );
					}
					$emit( '.co-' . $id . '.co-' . $id, $perBreakpoint );
				}
			}
		);

		// 4. The nodes' own state styles.
		foreach ( self::STATES as $state ) {
			$sections[] = $this->section(
				$breakpoints,
				function ( callable $emit ) use ( $visible, $breakpoints, $state ) {
					foreach ( $visible as $id => $node ) {
						$emit( '.co-' . $id . ':' . $state, $this->perBreakpoint( $node['styles']['states'][ $state ] ?? null, $breakpoints ) );
					}
				}
			);
		}

		// 5. The nodes' parts: `.co-<id> .co-<id>__<part>`.
		$sections[] = $this->section(
			$breakpoints,
			function ( callable $emit ) use ( $visible, $breakpoints ) {
				foreach ( $visible as $id => $node ) {
					foreach ( self::parts( $node ) as $part => $styles ) {
						$emit( ".co-$id .co-{$id}__$part", $this->perBreakpoint( $styles, $breakpoints ) );
					}
				}
			}
		);

		// 6. The parts in the element's states: `.co-<id>:hover .co-<id>__<part>`.
		foreach ( self::STATES as $state ) {
			$sections[] = $this->section(
				$breakpoints,
				function ( callable $emit ) use ( $visible, $breakpoints, $state ) {
					foreach ( $visible as $id => $node ) {
						foreach ( self::parts( $node ) as $part => $styles ) {
							$emit( ".co-$id:$state .co-{$id}__$part", $this->perBreakpoint( $styles['states'][ $state ] ?? null, $breakpoints ) );
						}
					}
				}
			);
		}

		return implode( "\n\n", array_filter( $sections, 'strlen' ) );
	}

	/**
	 * A node's part styles, by part name (names that are safe in a selector only).
	 *
	 * @return array<string, array>
	 */
	private static function parts( array $node ): array {
		$parts = $node['styles']['parts'] ?? null;
		if ( ! is_array( $parts ) ) {
			return array();
		}
		return array_filter(
			$parts,
			static fn( $styles, $part ): bool => is_array( $styles ) && (bool) preg_match( '/^[a-z][a-z0-9-]*$/', (string) $part ),
			ARRAY_FILTER_USE_BOTH
		);
	}

	/**
	 * A class name as a CSS selector part. Names are [a-z0-9_-]; one that starts with a digit (or a
	 * hyphen and a digit), or is just "-", needs escaping, as CSS.escape() does.
	 */
	public static function cssIdent( string $name ): string {
		if ( '-' === $name ) {
			return '\\-';
		}
		return (string) preg_replace( '/^(-?)([0-9])/', '$1\\\\3$2 ', $name );
	}

	/**
	 * A styles record's declarations at each breakpoint.
	 *
	 * @param mixed $record
	 * @return array<int, array<string, string>>
	 */
	private function perBreakpoint( $record, array $breakpoints ): array {
		$perBreakpoint = array();
		foreach ( array_keys( $breakpoints ) as $index ) {
			$perBreakpoint[] = self::declarationMap( $this->styleDeclarations( self::resolve( $record, $breakpoints, $index ) ) );
		}
		return $perBreakpoint;
	}

	/**
	 * A part of the stylesheet: plain rules, then media ranges (widest first). `$fill` adds each
	 * selector's declarations per breakpoint through the emit callback.
	 */
	private function section( array $breakpoints, callable $fill ): string {
		$base   = array();
		$ranged = array();
		$fill(
			function ( string $selector, array $perBreakpoint ) use ( &$base, &$ranged ): void {
				self::emit( $selector, $perBreakpoint, $base, $ranged );
			}
		);

		// Wider ranges first, so the stylesheet reads from desktop down.
		$ranged = array_values( $ranged );
		usort(
			$ranged,
			function ( $a, $b ) {
				return $a['start'] <=> $b['start'] ?: $a['end'] <=> $b['end'];
			}
		);

		$media = array();
		foreach ( $ranged as $range ) {
			$media[] = '@media ' . self::mediaQuery( $breakpoints, $range['start'], $range['end'] ) . " {\n" . implode( "\n\n", $range['rules'] ) . "\n}";
		}

		return implode( "\n\n", array_merge( $base, $media ) );
	}

	/**
	 * Adds a selector's rules: one plain rule for what is the same at every breakpoint, media
	 * ranges for the rest.
	 *
	 * @param array<int, array<string, string>> $perBreakpoint
	 */
	private static function emit( string $selector, array $perBreakpoint, array &$base, array &$ranged ): void {
		$properties = array();
		foreach ( $perBreakpoint as $declarations ) {
			foreach ( array_keys( $declarations ) as $property ) {
				$properties[ $property ] = true;
			}
		}

		$shared = array();
		$runs   = array();
		foreach ( array_keys( $properties ) as $property ) {
			$values = array();
			foreach ( $perBreakpoint as $declarations ) {
				$values[] = $declarations[ $property ] ?? null;
			}

			// Strict: "1.1" and "1.10" are different CSS values, as in the JS version.
			$same = null !== $values[0];
			foreach ( $values as $value ) {
				$same = $same && $value === $values[0];
			}
			if ( $same ) {
				$shared[] = $property . ': ' . $values[0];
				continue;
			}

			// Runs of neighbouring breakpoints with the same value.
			$count = count( $values );
			for ( $start = 0; $start < $count; ) {
				$end = $start;
				while ( $end + 1 < $count && $values[ $end + 1 ] === $values[ $start ] ) {
					$end++;
				}
				if ( null !== $values[ $start ] ) {
					$key = $start . '-' . $end;
					if ( ! isset( $runs[ $key ] ) ) {
						$runs[ $key ] = array( 'start' => $start, 'end' => $end, 'declarations' => array() );
					}
					$runs[ $key ]['declarations'][] = $property . ': ' . $values[ $start ];
				}
				$start = $end + 1;
			}
		}

		if ( $shared ) {
			$base[] = self::rule( $selector, $shared, '' );
		}
		foreach ( $runs as $key => $run ) {
			if ( ! isset( $ranged[ $key ] ) ) {
				$ranged[ $key ] = array( 'start' => $run['start'], 'end' => $run['end'], 'rules' => array() );
			}
			$ranged[ $key ]['rules'][] = self::rule( $selector, $run['declarations'], '  ' );
		}
	}

	/** @return array<string, string> */
	private static function declarationMap( array $declarations ): array {
		$map = array();
		foreach ( $declarations as $declaration ) {
			$at                            = strpos( $declaration, ': ' );
			$map[ substr( $declaration, 0, $at ) ] = substr( $declaration, $at + 2 );
		}
		return $map;
	}

	/**
	 * The normal values that apply to a node at a breakpoint, its classes included (the node's
	 * own styles first, then its classes from the last in the site-wide order): for the parent
	 * padding a framed child is offset by.
	 */
	private static function appliedStyles( array $node, array $classes, array $breakpoints, int $index ): array {
		$own     = array_map( 'strval', is_array( $node['classes'] ?? null ) ? $node['classes'] : array() );
		$targets = array( $node['styles'] ?? null );
		foreach ( array_reverse( $classes ) as $class ) {
			if ( in_array( (string) $class['id'], $own, true ) ) {
				$targets[] = $class['styles'] ?? null;
			}
		}
		$merged = array();
		foreach ( $targets as $styles ) {
			foreach ( self::resolve( $styles, $breakpoints, $index ) as $property => $value ) {
				if ( ! array_key_exists( $property, $merged ) ) {
					$merged[ $property ] = $value;
				}
			}
		}
		return $merged;
	}

	private static function rule( string $selector, array $declarations, string $indent ): string {
		$lines = array_map(
			function ( $declaration ) use ( $indent ) {
				return $indent . '  ' . $declaration . ';';
			},
			$declarations
		);
		return $indent . $selector . " {\n" . implode( "\n", $lines ) . "\n" . $indent . '}';
	}

	/**
	 * Breakpoints that can be targeted: the base, then each with a max width.
	 *
	 * @return array<int, array> Re-indexed from 0, widest first.
	 */
	private static function usableBreakpoints( array $document ): array {
		$usable = array();
		foreach ( $document['breakpoints'] ?? array() as $index => $breakpoint ) {
			if ( ! is_array( $breakpoint ) || ! isset( $breakpoint['id'] ) ) {
				continue;
			}
			if ( 0 === $index || ( isset( $breakpoint['maxWidth'] ) && is_int( $breakpoint['maxWidth'] ) && $breakpoint['maxWidth'] > 0 ) ) {
				$usable[] = $breakpoint;
			}
		}
		return $usable ? $usable : array( array( 'id' => 'desktop', 'maxWidth' => null ) );
	}

	/** The widths covered by breakpoints start..end (widest first). */
	private static function mediaQuery( array $breakpoints, int $start, int $end ): string {
		$parts = array();
		if ( $start > 0 ) {
			$parts[] = '(max-width: ' . $breakpoints[ $start ]['maxWidth'] . 'px)';
		}
		if ( $end < count( $breakpoints ) - 1 ) {
			$parts[] = '(min-width: ' . ( $breakpoints[ $end + 1 ]['maxWidth'] + 1 ) . 'px)';
		}
		return implode( ' and ', $parts );
	}

	/** The storage keys that apply at breakpoint `index`: base, then each narrower one up to it. */
	private static function bucketsAt( array $breakpoints, int $index ): array {
		$keys = array( 'base' );
		for ( $i = 1; $i <= $index; $i++ ) {
			$keys[] = (string) $breakpoints[ $i ]['id'];
		}
		return $keys;
	}

	/** A record's values (layout, styles or frame) merged over the cascade at `index`. */
	private static function resolve( $record, array $breakpoints, int $index ): array {
		$merged = array();
		foreach ( self::bucketsAt( $breakpoints, $index ) as $key ) {
			if ( is_array( $record ) && isset( $record[ $key ] ) && is_array( $record[ $key ] ) ) {
				$merged = array_merge( $merged, $record[ $key ] );
			}
		}
		return $merged;
	}

	private static function layoutModeAt( array $node, array $breakpoints, int $index ): string {
		$mode = self::resolve( $node['layout'] ?? null, $breakpoints, $index )['mode'] ?? 'flow';
		return is_string( $mode ) ? $mode : 'flow';
	}

	/**
	 * Everything a node's rule holds at one breakpoint, property => value, in rule order.
	 *
	 * @return array<string, string>
	 */
	private function nodeDeclarations( array $node, array $nodes, array $breakpoints, int $index, array $classes ): array {
		$declarations = array();
		$add          = function ( string $declaration ) use ( &$declarations ) {
			$at                                         = strpos( $declaration, ': ' );
			$declarations[ substr( $declaration, 0, $at ) ] = substr( $declaration, $at + 2 );
		};

		$frame = $this->frameDeclarations( $node, $nodes, $breakpoints, $index, $classes );

		// A freeform container is the positioning context for its framed children.
		if ( 'freeform' === self::layoutModeAt( $node, $breakpoints, $index ) ) {
			$add( 'position: relative' );
		}
		// Framed nodes sit exactly at x/y: reset browser default margins, before the node's own styles.
		if ( $frame ) {
			$add( 'margin: 0' );
		}
		$layout = self::resolve( $node['layout'] ?? null, $breakpoints, $index );
		// A linked container renders as an <a>, inline by default: keep it a block (flex and grid set their own display).
		if ( isset( $node['link'] ) && isset( $node['layout'] ) && ! in_array( $layout['mode'] ?? 'flow', array( 'flex', 'grid' ), true ) ) {
			$add( 'display: block' );
		}
		array_map( $add, $this->layoutDeclarations( $layout ) );
		array_map( $add, $this->styleDeclarations( self::resolve( $node['styles'] ?? null, $breakpoints, $index ) ) );
		array_map( $add, $frame );
		// Hidden at this breakpoint (Advanced > Visibility): replaces any layout display.
		if ( true === ( self::resolve( $node['visibility'] ?? null, $breakpoints, $index )['hidden'] ?? null ) ) {
			$add( 'display: none' );
		}

		return $declarations;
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
			if ( 'customCss' !== (string) $property && in_array( (string) $property, StyleProperties::ALLOWED, true ) && self::isSafeValue( $value ) ) {
				$declarations[] = self::kebab( (string) $property ) . ': ' . $value;
			}
		}
		// Custom CSS last: its declarations win over the panel's.
		return array_merge( $declarations, self::customDeclarations( $values['customCss'] ?? null ) );
	}

	/** Custom CSS may hold declarations, so ";", but never a way out of its rule or <style>. */
	const UNSAFE_CUSTOM_CSS = '/[{}<@\\\\]|expression\\(|javascript:/i';

	/** Whether custom CSS is safe to emit: declarations only, no { } < @ \\, expression( or javascript:. */
	public static function isSafeCustomCss( $value ): bool {
		return is_string( $value ) && ! preg_match( self::UNSAFE_CUSTOM_CSS, $value );
	}

	/**
	 * Custom CSS as declarations ("color: red; --gap: 4px" → ["color: red", "--gap: 4px"]): comments
	 * dropped, each a lowercase property and a value. Unsafe CSS gives none. Mirrors
	 * customDeclarations() in src/document/styleSafety.ts.
	 *
	 * @param mixed $css
	 * @return string[]
	 */
	public static function customDeclarations( $css ): array {
		if ( ! self::isSafeCustomCss( $css ) ) {
			return array();
		}
		$declarations = array();
		foreach ( explode( ';', (string) preg_replace( '#/\*.*?\*/#s', '', $css ) ) as $part ) {
			$at = strpos( $part, ':' );
			if ( false === $at ) {
				continue;
			}
			$property = strtolower( trim( substr( $part, 0, $at ) ) );
			$value    = trim( substr( $part, $at + 1 ) );
			if ( '' !== $value && preg_match( '/^(--[a-z0-9_-]+|-?[a-z][a-z-]*)$/', $property ) ) {
				$declarations[] = "$property: $value";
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
			$wrap = $layout['wrap'] ?? null;
			// true (older documents) means wrap.
			$add( 'flex-wrap', true === $wrap ? 'wrap' : ( in_array( $wrap, array( 'nowrap', 'wrap', 'wrap-reverse' ), true ) ? $wrap : null ) );
			$add( 'gap', $safe( $layout['gap'] ?? null ) );
			// Separate column and row gaps, after gap so they win over it.
			$add( 'column-gap', $safe( $layout['columnGap'] ?? null ) );
			$add( 'row-gap', $safe( $layout['rowGap'] ?? null ) );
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

	private function frameDeclarations( array $node, array $nodes, array $breakpoints, int $index, array $classes ): array {
		$parentId = $node['parent'] ?? null;
		$parent   = is_string( $parentId ) && isset( $nodes[ $parentId ] ) && is_array( $nodes[ $parentId ] ) ? $nodes[ $parentId ] : null;
		$hasFrame = false;
		foreach ( self::bucketsAt( $breakpoints, $index ) as $key ) {
			$hasFrame = $hasFrame || ( isset( $node['frame'][ $key ] ) && is_array( $node['frame'][ $key ] ) );
		}
		$frame = $hasFrame ? self::resolve( $node['frame'] ?? null, $breakpoints, $index ) : null;

		// frame is ignored unless the parent is freeform at this breakpoint (spec §6).
		if ( ! $parent || null === $frame || 'freeform' !== self::layoutModeAt( $parent, $breakpoints, $index ) ) {
			return array();
		}

		// x/y are relative to the parent's content box (spec §6), but an absolutely positioned box is
		// placed from the parent's padding edge, so add the parent's padding.
		// The parent's padding as it applies: its classes' and its own.
		$padding      = self::paddingOf( self::appliedStyles( $parent, $classes, $breakpoints, $index ) );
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
