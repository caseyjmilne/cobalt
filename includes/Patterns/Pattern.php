<?php

namespace Cobalt\Patterns;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\StyleProperties;
use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementRegistry;
use InvalidArgumentException;

/**
 * A pattern (pattern.json, see schema/pattern.schema.json): a ready-made tree of elements that the
 * Elements panel inserts as ordinary nodes, so a "card" needs no element or render code of its own.
 *
 *     {
 *       "name": "acme/card",
 *       "title": "Card",
 *       "content": {
 *         "type": "box",
 *         "props": { "tag": "article" },
 *         "styles": { "base": { "padding": "24px" } },
 *         "children": [ { "type": "text", "props": { "tag": "h3", "content": "Title" } } ]
 *       }
 *     }
 *
 * Each node of content is { type, name?, props?, styles?, children? }: props and styles as on a
 * document node, over the element's defaults. A pattern is checked against the element types when
 * it is registered, with the document validator, so what it inserts is always a valid document.
 */
final class Pattern {

	const KNOWN_KEYS      = array( '$schema', 'name', 'title', 'description', 'icon', 'category', 'content' );
	const NODE_KEYS       = array( 'type', 'name', 'props', 'styles', 'children' );
	const NAME_PATTERN    = '/^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_-]*$/';
	const NODE_ID_PATTERN = 'n_p%07d';

	/** @var array */
	private $data;

	private function __construct( array $data ) {
		$this->data = $data;
	}

	/**
	 * @param string $path A pattern.json file, or the directory holding one.
	 * @throws InvalidArgumentException When the file is missing or the pattern is invalid.
	 */
	public static function fromFile( string $path, ElementRegistry $types ): self {
		if ( is_dir( $path ) ) {
			$path = rtrim( $path, '/' ) . '/pattern.json';
		}
		$raw = is_readable( $path ) ? file_get_contents( $path ) : false;
		if ( false === $raw ) {
			throw new InvalidArgumentException( sprintf( 'Pattern not found: %s', $path ) );
		}
		$data = json_decode( $raw, true );
		if ( ! is_array( $data ) ) {
			throw new InvalidArgumentException( sprintf( 'Pattern is not valid JSON: %s', $path ) );
		}
		return self::fromArray( $data, $types );
	}

	/** @throws InvalidArgumentException When the pattern is invalid. */
	public static function fromArray( array $data, ElementRegistry $types ): self {
		$errors = self::errors( $data, $types );
		if ( $errors ) {
			throw new InvalidArgumentException( "Invalid pattern:\n" . implode( "\n", $errors ) );
		}
		unset( $data['$schema'] );
		return new self(
			$data + array(
				'description' => '',
				'icon'        => 'box',
				'category'    => 'patterns',
			)
		);
	}

	/**
	 * Problems with a pattern, as "path: message" lines; empty when it is valid.
	 *
	 * @return string[]
	 */
	public static function errors( array $data, ElementRegistry $types ): array {
		$errors = array();
		foreach ( array_diff( array_keys( $data ), self::KNOWN_KEYS ) as $key ) {
			$errors[] = "$key: unknown key";
		}
		if ( ! isset( $data['name'] ) || ! is_string( $data['name'] ) || ! preg_match( self::NAME_PATTERN, $data['name'] ) ) {
			$errors[] = 'name: must be a namespaced lowercase name (vendor/name)';
		}
		if ( ! isset( $data['title'] ) || ! is_string( $data['title'] ) || '' === trim( $data['title'] ) ) {
			$errors[] = 'title: must be a non-empty string';
		}
		foreach ( array( 'description', 'icon', 'category' ) as $key ) {
			if ( isset( $data[ $key ] ) && ! is_string( $data[ $key ] ) ) {
				$errors[] = "$key: must be a string";
			}
		}
		if ( ! isset( $data['content'] ) ) {
			$errors[] = 'content: required';
			return $errors;
		}

		$nodeErrors = self::nodeErrors( $data['content'], 'content', $types );
		if ( $nodeErrors ) {
			return array_merge( $errors, $nodeErrors );
		}

		// The tree as a document under the root, checked as any saved document is.
		$paths    = array();
		$document = Document::emptyDocument();
		self::addNode( $document, $data['content'], Document::ROOT_ID, 'content', $paths );
		foreach ( ( new DocumentValidator( $types ) )->validate( $document ) as $error ) {
			$path = $error['path'];
			// Where the pattern goes is decided when it is inserted, not here.
			if ( 'nodes.root.children.0' === $path ) {
				continue;
			}
			if ( preg_match( '/^nodes\.([a-z0-9_]+)(\.children\.(\d+))?(.*)$/', $path, $match ) && isset( $paths[ $match[1] ] ) ) {
				$path = $paths[ $match[1] ] . ( '' !== $match[2] ? ".children[{$match[3]}]" : '' ) . $match[4];
			}
			$errors[] = "$path: {$error['message']}";
		}
		return $errors;
	}

	/**
	 * Shape problems with one node of content and its children, and props or styles its element
	 * does not declare.
	 *
	 * @param mixed $node
	 * @return string[]
	 */
	private static function nodeErrors( $node, string $path, ElementRegistry $types ): array {
		if ( ! is_array( $node ) || array_is_list( $node ) ) {
			return array( "$path: must be an object with a type" );
		}
		$errors = array();
		foreach ( array_diff( array_keys( $node ), self::NODE_KEYS ) as $key ) {
			$errors[] = "$path.$key: unknown key";
		}
		$type = $node['type'] ?? null;
		if ( ! is_string( $type ) || ! $types->has( $type ) || 'root' === $type ) {
			$errors[] = "$path.type: must be a registered element type (not root)";
			return $errors;
		}
		if ( isset( $node['name'] ) && ( ! is_string( $node['name'] ) || '' === trim( $node['name'] ) ) ) {
			$errors[] = "$path.name: must be a non-empty string";
		}
		if ( isset( $node['props'] ) ) {
			if ( ! is_array( $node['props'] ) || ( $node['props'] && array_is_list( $node['props'] ) ) ) {
				$errors[] = "$path.props: must be an object";
			} else {
				foreach ( array_diff( array_map( 'strval', array_keys( $node['props'] ) ), $types->propNames( $type ) ) as $prop ) {
					$errors[] = "$path.props.$prop: not a prop of \"$type\"";
				}
			}
		}
		if ( isset( $node['styles'] ) ) {
			if ( ! is_array( $node['styles'] ) || ( $node['styles'] && array_is_list( $node['styles'] ) ) ) {
				$errors[] = "$path.styles: must be an object";
			} else {
				$supported  = $types->styleProperties( $type );
				$normalizer = new DocumentNormalizer( $types );
				foreach ( ElementManifest::propertiesIn( $node['styles'] ) as $stylePath => $property ) {
					if ( ! in_array( $property, StyleProperties::ALLOWED, true ) || ( null !== $supported && ! in_array( $property, $supported, true ) ) ) {
						$errors[] = "$path.styles.$stylePath: not a style \"$type\" supports";
					} elseif ( ! $normalizer->isSafeStyleValue( self::valueAt( $node['styles'], $stylePath ) ) ) {
						$errors[] = "$path.styles.$stylePath: not a safe style value";
					}
				}
			}
		}
		if ( isset( $node['children'] ) ) {
			if ( ! is_array( $node['children'] ) || ! array_is_list( $node['children'] ) ) {
				$errors[] = "$path.children: must be a list";
			} else {
				foreach ( $node['children'] as $i => $child ) {
					array_push( $errors, ...self::nodeErrors( $child, "$path.children[$i]", $types ) );
				}
			}
		}
		return $errors;
	}

	/** @return mixed The value at a dotted path ("base.color", "states.hover.base.color"). */
	private static function valueAt( array $styles, string $path ) {
		$value = $styles;
		foreach ( explode( '.', $path ) as $key ) {
			$value = is_array( $value ) ? ( $value[ $key ] ?? null ) : null;
		}
		return $value;
	}

	/** @param array<string, string> $paths Node id => pattern path, filled in. */
	private static function addNode( array &$document, array $node, string $parent, string $path, array &$paths ): void {
		$id            = sprintf( self::NODE_ID_PATTERN, count( $paths ) + 1 );
		$paths[ $id ]  = $path;
		$documentNode  = array(
			'id'       => $id,
			'type'     => $node['type'],
			'parent'   => $parent,
			'children' => array(),
			'classes'  => array(),
			'props'    => $node['props'] ?? array(),
			'styles'   => $node['styles'] ?? array(),
			'bindings' => array(),
			'flags'    => array( 'hidden' => false, 'locked' => false ),
		);
		if ( isset( $node['name'] ) ) {
			$documentNode['name'] = $node['name'];
		}
		$document['nodes'][ $id ]                   = $documentNode;
		$document['nodes'][ $parent ]['children'][] = $id;
		foreach ( $node['children'] ?? array() as $i => $child ) {
			self::addNode( $document, $child, $id, "$path.children[$i]", $paths );
		}
	}

	public function name(): string {
		return $this->data['name'];
	}

	/** The pattern as the editor gets it. */
	public function toArray(): array {
		return $this->data;
	}
}
