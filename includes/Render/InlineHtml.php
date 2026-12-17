<?php

namespace Cobalt\Render;

use DOMDocument;
use DOMElement;
use DOMNode;

/**
 * Text content sanitizer: limits HTML to strong, em, a (safe href only), br and span; b and i
 * become strong and em.
 * Scripts and similar are removed with their content; block-level tags are unwrapped onto their
 * own lines. A port of src/elements/sanitizeInlineHtml.ts; both must give the same result.
 */
final class InlineHtml {

	const ALLOWED_TAGS = array( 'strong', 'em', 'a', 'br', 'span' );
	const DROPPED_TAGS = array( 'script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript', 'svg', 'math', 'title', 'meta', 'link', 'head' );
	const BLOCK_TAGS   = array( 'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'blockquote', 'pre', 'section', 'article', 'header', 'footer', 'aside', 'nav', 'main', 'table', 'tr', 'td', 'th', 'figure', 'figcaption' );
	const SAFE_HREF    = '/^(https?:|mailto:|tel:|#|\/)/i';
	/** What browsers produce for Ctrl/Cmd+B and I, mapped to the allowed tags. */
	const RENAMED_TAGS = array(
		'b' => 'strong',
		'i' => 'em',
	);

	public static function sanitize( string $html ): string {
		if ( '' === trim( $html ) ) {
			return $html;
		}

		$document = new DOMDocument();
		$previous = libxml_use_internal_errors( true );
		$document->loadHTML( '<?xml encoding="utf-8"?><div id="cobalt-inline-root">' . $html . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD );
		libxml_clear_errors();
		libxml_use_internal_errors( $previous );

		$root = $document->getElementById( 'cobalt-inline-root' );
		if ( ! $root ) {
			return '';
		}

		self::clean( $root );

		$output = '';
		foreach ( iterator_to_array( $root->childNodes ) as $child ) {
			$output .= $document->saveHTML( $child );
		}

		return (string) preg_replace( '/(<br>)+$/', '', $output );
	}

	private static function clean( DOMNode $parent ): void {
		foreach ( iterator_to_array( $parent->childNodes ) as $child ) {
			if ( XML_COMMENT_NODE === $child->nodeType || XML_PI_NODE === $child->nodeType ) {
				$parent->removeChild( $child );
				continue;
			}
			if ( ! $child instanceof DOMElement ) {
				continue;
			}

			$tag = strtolower( $child->tagName );

			if ( isset( self::RENAMED_TAGS[ $tag ] ) ) {
				$renamed = $child->ownerDocument->createElement( self::RENAMED_TAGS[ $tag ] );
				while ( $child->firstChild ) {
					$renamed->appendChild( $child->firstChild );
				}
				$parent->replaceChild( $renamed, $child );
				$child = $renamed;
				$tag   = self::RENAMED_TAGS[ $tag ];
			}

			if ( in_array( $tag, self::DROPPED_TAGS, true ) ) {
				$parent->removeChild( $child );
				continue;
			}

			self::clean( $child );

			if ( ! in_array( $tag, self::ALLOWED_TAGS, true ) ) {
				self::unwrap( $child, in_array( $tag, self::BLOCK_TAGS, true ) );
				continue;
			}

			foreach ( iterator_to_array( $child->attributes ) as $attribute ) {
				$keep = 'a' === $tag && 'href' === $attribute->name && preg_match( self::SAFE_HREF, trim( $attribute->value ) );
				if ( ! $keep ) {
					$child->removeAttribute( $attribute->name );
				}
			}
		}
	}

	/** Replaces an element with its children; a block element is kept on its own line with <br>s. */
	private static function unwrap( DOMElement $element, bool $block ): void {
		$parent   = $element->parentNode;
		$document = $element->ownerDocument;
		$before   = $element->previousSibling;
		$after    = $element->nextSibling;

		if ( $block && $before && ! self::isBreak( $before ) ) {
			$parent->insertBefore( $document->createElement( 'br' ), $element );
		}
		while ( $element->firstChild ) {
			$parent->insertBefore( $element->firstChild, $element );
		}
		if ( $block && $after && ! self::isBreak( $after ) && ! self::isBlock( $after ) ) {
			$parent->insertBefore( $document->createElement( 'br' ), $element );
		}
		$parent->removeChild( $element );
	}

	private static function isBreak( DOMNode $node ): bool {
		return $node instanceof DOMElement && 'br' === strtolower( $node->tagName );
	}

	private static function isBlock( DOMNode $node ): bool {
		return $node instanceof DOMElement && in_array( strtolower( $node->tagName ), self::BLOCK_TAGS, true );
	}
}
