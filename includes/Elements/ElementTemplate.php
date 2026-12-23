<?php

namespace Cobalt\Elements;

use Cobalt\Render\InlineHtml;

/**
 * An element's markup, declared in element.json `template`: a small JSON tree that this class
 * renders to HTML on the front end and src/elements/template.ts renders on the canvas, identically.
 *
 * Nodes:
 * - { "tag": "a" | "{{prop}}", "attrs": { name: "text {{prop}}" }, "children": [nodes], "if": cond }
 * - "text {{prop}}"                    text, escaped
 * - { "html": "prop" }                 inline HTML (InlineHtml::sanitize), the only child of its tag
 * - { "slot": "children" }             the element's children
 *
 * `if` is a prop name (shown when the value is non-empty, true or non-zero) or { "prop", "is" }.
 * The root is a tag node: it gets the node's class (co-<id> and class names); it has no `if`.
 * Tags come from SAFE_TAGS; a tag from a prop needs an enum prop whose values are all safe.
 * Attribute names: ATTRIBUTES, aria-* and data-*; never on* or style. URL attributes keep only
 * safe URLs. Escaping matches how browsers serialize the DOM (innerHTML), so both engines agree.
 */
final class ElementTemplate {

	const SAFE_TAGS = array( 'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav', 'a', 'button', 'strong', 'em', 'small', 'ul', 'ol', 'li', 'figure', 'figcaption', 'img', 'blockquote', 'label', 'time', 'code', 'pre', 'hr', 'br' );
	const VOID_TAGS = array( 'img', 'hr', 'br' );
	const ATTRIBUTES = array( 'href', 'target', 'rel', 'title', 'alt', 'src', 'srcset', 'sizes', 'width', 'height', 'loading', 'decoding', 'role', 'type', 'name', 'datetime', 'cite', 'lang', 'dir', 'download', 'class' );
	const URL_ATTRIBUTES = array( 'href', 'src', 'cite' );
	const PLACEHOLDER = '/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/';

	/**
	 * Problems with a template, as "template…: message" lines.
	 *
	 * @param mixed $template
	 * @param array    $props The element's prop definitions (element.json props).
	 * @param string[] $parts The element's part names (element.json parts).
	 * @return string[]
	 */
	public static function errors( $template, array $props, array $parts = array() ): array {
		if ( ! is_array( $template ) || ! isset( $template['tag'] ) ) {
			return array( 'template: the root must be a tag node ({ "tag": … })' );
		}
		if ( isset( $template['if'] ) ) {
			return array( 'template.if: the root is always rendered' );
		}
		if ( isset( $template['part'] ) ) {
			return array( 'template.part: the root is the element itself, not a part' );
		}
		$errors = array();
		self::check( $template, 'template', $props, $errors, $parts );
		return $errors;
	}

	/** @param mixed $node */
	private static function check( $node, string $path, array $props, array &$errors, array $parts ): void {
		if ( is_string( $node ) ) {
			self::checkPlaceholders( $node, $path, $props, $errors );
			return;
		}
		if ( ! is_array( $node ) || array_is_list( $node ) ) {
			$errors[] = "$path: must be text or a node object";
			return;
		}

		if ( isset( $node['slot'] ) ) {
			if ( 'children' !== $node['slot'] || count( $node ) > 1 ) {
				$errors[] = "$path: a slot is { \"slot\": \"children\" }";
			}
			return;
		}
		if ( isset( $node['html'] ) ) {
			if ( ! is_string( $node['html'] ) || ! isset( $props[ $node['html'] ] ) ) {
				$errors[] = "$path.html: must name a prop of this element";
			}
			foreach ( array_diff( array_keys( $node ), array( 'html', 'if' ) ) as $key ) {
				$errors[] = "$path.$key: unknown key";
			}
			self::checkCondition( $node, $path, $props, $errors );
			return;
		}
		if ( ! isset( $node['tag'] ) || ! is_string( $node['tag'] ) ) {
			$errors[] = "$path: must be text, a tag, an html or a slot node";
			return;
		}

		foreach ( array_diff( array_keys( $node ), array( 'tag', 'attrs', 'children', 'if', 'part' ) ) as $key ) {
			$errors[] = "$path.$key: unknown key";
		}
		if ( isset( $node['part'] ) && ! in_array( $node['part'], $parts, true ) ) {
			$errors[] = "$path.part: must name a part of this element (see parts)";
		}
		self::checkCondition( $node, $path, $props, $errors );

		// The tag: a safe one, or an enum prop whose values all are.
		$tag = $node['tag'];
		if ( preg_match( '/^\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}$/', $tag, $match ) ) {
			$prop = $props[ $match[1] ] ?? null;
			if ( ! $prop || 'enum' !== ( $prop['type'] ?? null ) || array_diff( $prop['enum'] ?? array(), self::SAFE_TAGS ) ) {
				$errors[] = "$path.tag: a tag from a prop needs an enum prop whose values are all allowed tags";
			}
		} elseif ( ! in_array( $tag, self::SAFE_TAGS, true ) ) {
			$errors[] = sprintf( '%s.tag: "%s" is not an allowed tag (%s)', $path, $tag, implode( ', ', self::SAFE_TAGS ) );
		}

		$attrs = $node['attrs'] ?? array();
		if ( ! is_array( $attrs ) || ( $attrs && array_is_list( $attrs ) ) ) {
			$errors[] = "$path.attrs: must be an object";
			$attrs = array();
		}
		foreach ( $attrs as $name => $value ) {
			$name = (string) $name;
			if ( ! self::isAllowedAttribute( $name ) ) {
				$errors[] = sprintf( '%s.attrs.%s: not an allowed attribute (%s, aria-*, data-*)', $path, $name, implode( ', ', self::ATTRIBUTES ) );
			} elseif ( 'class' === $name && 'template' === $path ) {
				$errors[] = "$path.attrs.class: the root's class is the node's (co-<id> and its classes)";
			} elseif ( ! is_string( $value ) ) {
				$errors[] = "$path.attrs.$name: must be a string";
			} else {
				self::checkPlaceholders( $value, "$path.attrs.$name", $props, $errors );
			}
		}

		$children = $node['children'] ?? array();
		if ( ! is_array( $children ) || ! array_is_list( $children ) ) {
			$errors[] = "$path.children: must be a list";
			return;
		}
		if ( $children && in_array( is_string( $tag ) ? $tag : '', self::VOID_TAGS, true ) ) {
			$errors[] = "$path.children: <$tag> has no children";
		}
		foreach ( $children as $index => $child ) {
			if ( is_array( $child ) && isset( $child['html'] ) && count( $children ) > 1 ) {
				$errors[] = "$path.children[$index]: an html node must be its tag's only child";
			}
			self::check( $child, "$path.children[$index]", $props, $errors, $parts );
		}
	}

	private static function checkPlaceholders( string $text, string $path, array $props, array &$errors ): void {
		preg_match_all( self::PLACEHOLDER, $text, $matches );
		foreach ( $matches[1] as $name ) {
			if ( ! isset( $props[ $name ] ) ) {
				$errors[] = "$path: {{{$name}}} is not a prop of this element";
			}
		}
	}

	private static function checkCondition( array $node, string $path, array $props, array &$errors ): void {
		if ( ! isset( $node['if'] ) ) {
			return;
		}
		$condition = $node['if'];
		$prop      = is_string( $condition ) ? $condition : ( is_array( $condition ) && array_key_exists( 'is', $condition ) ? ( $condition['prop'] ?? null ) : null );
		if ( ! is_string( $prop ) || ! isset( $props[ $prop ] ) ) {
			$errors[] = "$path.if: must be a prop name or { prop, is } of this element";
		}
	}

	private static function isAllowedAttribute( string $name ): bool {
		if ( 0 === stripos( $name, 'on' ) || 'style' === strtolower( $name ) ) {
			return false;
		}
		return in_array( $name, self::ATTRIBUTES, true ) || (bool) preg_match( '/^(aria|data)-[a-z][a-z0-9-]*$/', $name );
	}

	/**
	 * Renders a template.
	 *
	 * @param array  $template A valid template.
	 * @param array  $props    The node's props over the element's defaults.
	 * @param array  $defs     The element's prop definitions (for tag fallbacks).
	 * @param string $class    The node's class attribute, for the root.
	 * @param string $children The rendered children (safe HTML), for the slot.
	 * @param string $node     The node's class (co-<id>): a part's tag gets co-<id>__<part>.
	 */
	public static function render( array $template, array $props, array $defs, string $class, string $children, string $node = 'co-node', ?array $link = null, string $linkMode = '' ): string {
		$url        = is_string( $link['url'] ?? null ) ? trim( $link['url'] ) : '';
		self::$link = '' !== $url && self::isSafeUrl( $url ) && in_array( $linkMode, array( 'self', 'content' ), true )
			? array(
				'mode'  => $linkMode,
				'attrs' => ' href="' . self::escapeAttribute( $url ) . '"' . ( ! empty( $link['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ),
			)
			: null;
		try {
			return self::renderNode( $template, $props, $defs, $children, $class, $node );
		} finally {
			self::$link = null;
		}
	}

	/**
	 * The node's link while it renders (element.json "link"): "self" makes the root an <a>; "content"
	 * wraps its inline HTML in one. Null: no link, or an unsafe URL.
	 *
	 * @var array{mode: string, attrs: string}|null
	 */
	private static $link = null;

	/** @param mixed $node */
	private static function renderNode( $node, array $props, array $defs, string $children, ?string $rootClass, string $nodeClass ): string {
		if ( is_string( $node ) ) {
			return self::escapeText( self::interpolate( $node, $props ) );
		}
		if ( isset( $node['if'] ) && ! self::holds( $node['if'], $props ) ) {
			return '';
		}
		if ( isset( $node['slot'] ) ) {
			return $children;
		}
		if ( isset( $node['html'] ) ) {
			$value = $props[ $node['html'] ] ?? '';
			$html  = InlineHtml::sanitize( is_string( $value ) ? $value : '' );
			return self::$link && 'content' === self::$link['mode'] ? '<a' . self::$link['attrs'] . ">$html</a>" : $html;
		}

		$tag  = self::tag( $node['tag'], $props, $defs );
		$list = $node['attrs'] ?? array();
		if ( isset( $node['part'] ) ) {
			// A part's class first, then the template's own.
			$own       = isset( $list['class'] ) ? trim( self::interpolate( $list['class'], $props ) ) : '';
			$rootClass = $nodeClass . '__' . $node['part'] . ( '' === $own ? '' : ' ' . $own );
			unset( $list['class'] );
		}
		$isRoot = null !== $rootClass && ! isset( $node['part'] );
		$attrs  = null === $rootClass ? '' : ' class="' . self::escapeAttribute( $rootClass ) . '"';
		if ( $isRoot && self::$link && 'self' === self::$link['mode'] ) {
			// The element itself is the link.
			$tag    = 'a';
			$attrs .= self::$link['attrs'];
		}
		if ( 'img' === $tag ) {
			// As React sets them: srcset and src last, so the image loads with its other attributes set.
			$list = array_diff_key( $list, array_flip( array( 'srcset', 'src' ) ) ) + array_intersect_key( $list, array( 'srcset' => 1 ) ) + array_intersect_key( $list, array( 'src' => 1 ) );
		}
		foreach ( $list as $name => $value ) {
			$value = self::interpolate( $value, $props );
			if ( in_array( $name, self::URL_ATTRIBUTES, true ) && ! self::isSafeUrl( $value ) ) {
				continue;
			}
			$attrs .= ' ' . $name . '="' . self::escapeAttribute( $value ) . '"';
		}

		if ( in_array( $tag, self::VOID_TAGS, true ) ) {
			return "<$tag$attrs>";
		}
		$inner = '';
		foreach ( $node['children'] ?? array() as $child ) {
			$inner .= self::renderNode( $child, $props, $defs, $children, null, $nodeClass );
		}
		return "<$tag$attrs>$inner</$tag>";
	}

	/** A tag from a prop: its value if it is one of the enum's, else the prop's default, else the first value. */
	private static function tag( string $tag, array $props, array $defs ): string {
		if ( ! preg_match( '/^\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}$/', $tag, $match ) ) {
			return $tag;
		}
		$def    = $defs[ $match[1] ] ?? array();
		$values = $def['enum'] ?? array( 'div' );
		$value  = $props[ $match[1] ] ?? null;
		if ( in_array( $value, $values, true ) ) {
			return $value;
		}
		return in_array( $def['default'] ?? null, $values, true ) ? $def['default'] : $values[0];
	}

	private static function interpolate( string $text, array $props ): string {
		return (string) preg_replace_callback(
			self::PLACEHOLDER,
			static function ( array $match ) use ( $props ): string {
				return self::stringValue( $props[ $match[1] ] ?? null );
			},
			$text
		);
	}

	/** @param mixed $value */
	private static function stringValue( $value ): string {
		if ( is_bool( $value ) ) {
			return $value ? 'true' : 'false';
		}
		if ( is_int( $value ) || is_float( $value ) ) {
			// As JavaScript's String(): no trailing ".0".
			return is_float( $value ) && floor( $value ) === $value && abs( $value ) < 1e15 ? (string) (int) $value : (string) $value;
		}
		return is_string( $value ) ? $value : '';
	}

	/** @param mixed $condition */
	public static function holds( $condition, array $props ): bool {
		if ( is_string( $condition ) ) {
			$value = $props[ $condition ] ?? null;
			return ! ( null === $value || false === $value || '' === $value || 0 === $value || 0.0 === $value );
		}
		$expected = is_array( $condition['is'] ) ? $condition['is'] : array( $condition['is'] );
		$value    = self::stringValue( $props[ $condition['prop'] ] ?? null );
		foreach ( $expected as $candidate ) {
			if ( self::stringValue( $candidate ) === $value ) {
				return true;
			}
		}
		return false;
	}

	/** Relative URLs, #fragments, and http(s), mailto and tel: no javascript:, data: or other schemes. */
	public static function isSafeUrl( string $url ): bool {
		$url = trim( $url );
		if ( ! preg_match( '/^([a-zA-Z][a-zA-Z0-9+.-]*):/', $url, $match ) ) {
			return true;
		}
		return in_array( strtolower( $match[1] ), array( 'http', 'https', 'mailto', 'tel' ), true );
	}

	/** As browsers serialize text: & < > and no-break spaces. */
	public static function escapeText( string $text ): string {
		return str_replace( array( '&', '<', '>', "\u{00A0}" ), array( '&amp;', '&lt;', '&gt;', '&nbsp;' ), $text );
	}

	/** As browsers serialize attribute values (current HTML spec): & " < > and no-break spaces. */
	public static function escapeAttribute( string $value ): string {
		return str_replace( array( '&', '"', '<', '>', "\u{00A0}" ), array( '&amp;', '&quot;', '&lt;', '&gt;', '&nbsp;' ), $value );
	}
}
