<?php

namespace Cobalt\Elements;

use Cobalt\Elements\ElementTemplate;
use Cobalt\Elements\StyleFeatures;
use InvalidArgumentException;

/**
 * An element type's element.json (schema/element.schema.json): everything about the type except
 * its behaviour. Parsed and checked once; the registry, the validator, the renderer and the
 * editor all read it.
 */
final class ElementManifest {

	const NAME_PATTERN  = '/^[a-z][a-z0-9_-]*(\/[a-z][a-z0-9_-]*)?$/';
	const PART_PATTERN  = '/^[a-z][a-z0-9-]*$/';
	const PROP_PATTERN  = '/^[a-zA-Z][a-zA-Z0-9_]*$/';
	const PROP_TYPES    = array( 'string', 'rich-text', 'enum', 'url', 'number', 'boolean' );
	/** Cobalt's controls a prop can use (plugins' are namespaced: vendor/name), and "none" to hide it. */
	const CONTROLS      = array( 'select', 'text', 'rich-text', 'segmented', 'number+unit', 'color', 'font', 'code', 'none' );
	const KNOWN_KEYS    = array( '$schema', 'name', 'title', 'description', 'icon', 'category', 'version', 'inserter', 'position', 'props', 'children', 'styles', 'defaultStyles', 'parts', 'layout', 'link', 'template' );

	/** @var array The manifest with defaults filled in. */
	private $data;

	private function __construct( array $data ) {
		$this->data = $data;
	}

	/**
	 * @throws InvalidArgumentException When the file is missing or not a valid manifest.
	 */
	public static function fromFile( string $path ): self {
		if ( is_dir( $path ) ) {
			$path = rtrim( $path, '/' ) . '/element.json';
		}
		$raw = is_readable( $path ) ? file_get_contents( $path ) : false;
		if ( false === $raw ) {
			throw new InvalidArgumentException( sprintf( 'Element manifest not found: %s', $path ) );
		}
		$data = json_decode( $raw, true );
		if ( ! is_array( $data ) ) {
			throw new InvalidArgumentException( sprintf( 'Element manifest is not valid JSON: %s (%s)', $path, json_last_error_msg() ) );
		}
		return self::fromArray( $data );
	}

	/**
	 * @throws InvalidArgumentException With every problem found, one per line.
	 */
	public static function fromArray( array $data ): self {
		$errors = self::errors( $data );
		if ( $errors ) {
			throw new InvalidArgumentException( "Invalid element manifest:\n" . implode( "\n", $errors ) );
		}

		unset( $data['$schema'] );
		$data += array(
			'description'   => '',
			'icon'          => 'box',
			'category'      => 'basic',
			'version'       => 1,
			'inserter'      => true,
			'position'      => null,
			'children'      => array(),
			'styles'        => array(),
			'defaultStyles' => array(),
			'parts'         => array(),
			'layout'        => null,
			'link'          => null,
		);
		$data['children'] += array(
			'allowed' => array(),
			'parent'  => null,
			'max'     => null,
		);

		return new self( $data );
	}

	/**
	 * Problems with a manifest, as "path: message" lines; empty when it is valid.
	 *
	 * @return string[]
	 */
	public static function errors( array $data ): array {
		$errors = array();
		foreach ( array_diff( array_keys( $data ), self::KNOWN_KEYS ) as $key ) {
			$errors[] = "$key: unknown key";
		}
		if ( ! isset( $data['name'] ) || ! is_string( $data['name'] ) || ! preg_match( self::NAME_PATTERN, $data['name'] ) ) {
			$errors[] = 'name: must be a lowercase name, namespaced for third-party elements (vendor/name)';
		}
		if ( ! isset( $data['title'] ) || ! is_string( $data['title'] ) || '' === trim( $data['title'] ) ) {
			$errors[] = 'title: must be a non-empty string';
		}
		foreach ( array( 'description', 'icon', 'category' ) as $key ) {
			if ( isset( $data[ $key ] ) && ! is_string( $data[ $key ] ) ) {
				$errors[] = "$key: must be a string";
			}
		}
		if ( isset( $data['version'] ) && ( ! is_int( $data['version'] ) || $data['version'] < 1 ) ) {
			$errors[] = 'version: must be an integer of 1 or more';
		}
		if ( isset( $data['position'] ) && ( ! is_int( $data['position'] ) || $data['position'] < 0 ) ) {
			$errors[] = 'position: must be an integer of 0 or more';
		}
		if ( isset( $data['inserter'] ) && ! is_bool( $data['inserter'] ) ) {
			$errors[] = 'inserter: must be true or false';
		}

		$propsValid = isset( $data['props'] ) && is_array( $data['props'] ) && ! ( $data['props'] && array_is_list( $data['props'] ) );
		if ( isset( $data['template'] ) && $propsValid ) {
			$parts = isset( $data['parts'] ) && is_array( $data['parts'] ) ? array_map( 'strval', array_keys( $data['parts'] ) ) : array();
			array_push( $errors, ...ElementTemplate::errors( $data['template'], $data['props'], $parts ) );
		}
		if ( ! $propsValid ) {
			$errors[] = 'props: must be an object';
		} else {
			foreach ( $data['props'] as $prop => $definition ) {
				array_push( $errors, ...self::propErrors( (string) $prop, $definition ) );
				if ( is_array( $definition ) && isset( $definition['when'] ) ) {
					$when = $definition['when'];
					if ( ! is_array( $when ) || ! isset( $when['prop'] ) || ! array_key_exists( 'is', $when ) || ! is_string( $when['prop'] ) || ! isset( $data['props'][ $when['prop'] ] ) || $when['prop'] === $prop ) {
						$errors[] = "props.$prop.when: must be { prop, is } naming another prop of this element";
					}
				}
			}
		}

		if ( isset( $data['children'] ) ) {
			array_push( $errors, ...self::childrenErrors( $data['children'] ) );
		}
		if ( isset( $data['parts'] ) ) {
			array_push( $errors, ...self::partsErrors( $data['parts'] ) );
		}
		if ( isset( $data['link'] ) ) {
			if ( ! in_array( $data['link'], array( 'self', 'content' ), true ) ) {
				$errors[] = 'link: must be "self" (the element is the link) or "content" (its text is)';
			} elseif ( ! isset( $data['template'] ) ) {
				$errors[] = 'link: needs a template (it renders the link)';
			}
		}
		if ( isset( $data['layout'] ) ) {
			$allowed = is_array( $data['children'] ?? null ) && array_key_exists( 'allowed', $data['children'] ) ? $data['children']['allowed'] : array();
			array_push( $errors, ...self::layoutErrors( $data['layout'], $allowed ) );
		}

		$styleErrors = isset( $data['styles'] ) ? StyleFeatures::errors( $data['styles'] ) : array();
		array_push( $errors, ...$styleErrors );
		if ( isset( $data['defaultStyles'] ) && ! is_array( $data['defaultStyles'] ) ) {
			$errors[] = 'defaultStyles: must be an object';
		} elseif ( isset( $data['defaultStyles'] ) && ! $styleErrors ) {
			// Default styles must be ones the element supports.
			$allowed = StyleFeatures::properties( StyleFeatures::resolve( $data['styles'] ?? null ) );
			foreach ( self::propertiesIn( $data['defaultStyles'] ) as $path => $property ) {
				if ( ! in_array( $property, $allowed, true ) ) {
					$errors[] = "defaultStyles.$path: not a style this element supports (see styles)";
				}
			}
		}

		return $errors;
	}

	/**
	 * The property names in a styles object, by path ("base.color", "states.hover.base.color").
	 *
	 * @return array<string, string>
	 */
	public static function propertiesIn( array $styles ): array {
		$found = array();
		foreach ( $styles as $bucket => $values ) {
			if ( 'states' === $bucket && is_array( $values ) ) {
				foreach ( $values as $state => $stateStyles ) {
					foreach ( is_array( $stateStyles ) ? self::propertiesIn( $stateStyles ) : array() as $path => $property ) {
						$found[ "states.$state.$path" ] = $property;
					}
				}
			} elseif ( is_array( $values ) ) {
				foreach ( array_keys( $values ) as $property ) {
					$found[ "$bucket.$property" ] = (string) $property;
				}
			}
		}
		return $found;
	}

	/**
	 * @param mixed $definition
	 * @return string[]
	 */
	/** The layouts an element can have (`layout.mode`), and the settings users edit in each. */
	const LAYOUT_MODES = array( 'flex' => array( 'direction', 'justify', 'align', 'gap', 'columnGap', 'rowGap', 'wrap' ) );

	const FLEX_DIRECTIONS = array( 'row', 'column', 'row-reverse', 'column-reverse' );

	/** The values each enumerated layout setting takes (justify-content and align-items as the CSS compilers map them). */
	const LAYOUT_VALUES = array(
		'direction' => self::FLEX_DIRECTIONS,
		'justify'   => array( 'start', 'center', 'end', 'between', 'around', 'evenly' ),
		'align'     => array( 'start', 'center', 'end', 'stretch', 'baseline' ),
		'wrap'      => array( 'nowrap', 'wrap', 'wrap-reverse' ),
	);

	/**
	 * Problems with `layout`: { mode, default? }, a container always laid out that way.
	 *
	 * @param mixed      $layout
	 * @param array|null $allowed The element's children.allowed.
	 * @return string[]
	 */
	private static function layoutErrors( $layout, $allowed ): array {
		if ( ! is_array( $layout ) || ( $layout && array_is_list( $layout ) ) ) {
			return array( 'layout: must be { mode, default? }' );
		}
		$errors = array();
		foreach ( array_diff( array_keys( $layout ), array( 'mode', 'default' ) ) as $key ) {
			$errors[] = "layout.$key: unknown key";
		}
		$mode = $layout['mode'] ?? null;
		if ( ! is_string( $mode ) || ! isset( self::LAYOUT_MODES[ $mode ] ) ) {
			$errors[] = sprintf( 'layout.mode: must be one of %s', implode( ', ', array_keys( self::LAYOUT_MODES ) ) );
			return $errors;
		}
		if ( array() === $allowed ) {
			$errors[] = 'layout: the element takes no children (see children.allowed)';
		}
		$default = $layout['default'] ?? array();
		if ( ! is_array( $default ) || ( $default && array_is_list( $default ) ) ) {
			$errors[] = 'layout.default: must be an object';
			return $errors;
		}
		foreach ( $default as $key => $value ) {
			if ( ! in_array( $key, self::LAYOUT_MODES[ $mode ], true ) ) {
				$errors[] = sprintf( 'layout.default.%s: not a %s setting (%s)', $key, $mode, implode( ', ', self::LAYOUT_MODES[ $mode ] ) );
			} elseif ( isset( self::LAYOUT_VALUES[ $key ] ) && ! in_array( $value, self::LAYOUT_VALUES[ $key ], true ) ) {
				$errors[] = sprintf( 'layout.default.%s: must be one of %s', $key, implode( ', ', self::LAYOUT_VALUES[ $key ] ) );
			} elseif ( in_array( $key, array( 'gap', 'columnGap', 'rowGap' ), true ) && ( ! is_string( $value ) || preg_match( '/[;{}<]|url\(|expression\(/i', $value ) ) ) {
				$errors[] = "layout.default.$key: must be a CSS length, e.g. \"16px\"";
			}
		}
		return $errors;
	}

	/**
	 * Problems with `parts`: { <name>: { title, styles } }, each part styled on its own.
	 *
	 * @param mixed $parts
	 * @return string[]
	 */
	private static function partsErrors( $parts ): array {
		if ( ! is_array( $parts ) || ( $parts && array_is_list( $parts ) ) ) {
			return array( 'parts: must be an object' );
		}
		$errors = array();
		foreach ( $parts as $name => $part ) {
			$path = "parts.$name";
			if ( ! preg_match( self::PART_PATTERN, (string) $name ) ) {
				$errors[] = "$path: a part name is lowercase letters, digits and hyphens, starting with a letter";
			}
			if ( ! is_array( $part ) ) {
				$errors[] = "$path: must be { title, styles }";
				continue;
			}
			foreach ( array_diff( array_keys( $part ), array( 'title', 'styles' ) ) as $key ) {
				$errors[] = "$path.$key: unknown key";
			}
			if ( ! isset( $part['title'] ) || ! is_string( $part['title'] ) || '' === trim( $part['title'] ) ) {
				$errors[] = "$path.title: must be a non-empty string";
			}
			if ( ! isset( $part['styles'] ) ) {
				$errors[] = "$path.styles: required (a preset or style features, as the element's styles)";
				continue;
			}
			foreach ( StyleFeatures::errors( $part['styles'] ) as $error ) {
				$errors[] = $path . '.' . $error;
			}
		}
		return $errors;
	}

	/**
	 * Problems with `children`: { allowed?, parent?, max? }.
	 *
	 * @param mixed $children
	 * @return string[]
	 */
	private static function childrenErrors( $children ): array {
		if ( ! is_array( $children ) || ( $children && array_is_list( $children ) ) ) {
			return array( 'children: must be an object' );
		}
		$isTypeList = static fn( $types ): bool => is_array( $types ) && array_is_list( $types ) && ! array_filter( $types, static fn( $type ) => ! is_string( $type ) );

		$errors = array();
		foreach ( array_diff( array_keys( $children ), array( 'allowed', 'parent', 'max' ) ) as $key ) {
			$errors[] = "children.$key: unknown key";
		}
		if ( array_key_exists( 'allowed', $children ) && null !== $children['allowed'] && ! $isTypeList( $children['allowed'] ) ) {
			$errors[] = 'children.allowed: must be null (any type) or a list of element types';
		}
		if ( array_key_exists( 'parent', $children ) && null !== $children['parent'] && ( ! $isTypeList( $children['parent'] ) || array() === $children['parent'] ) ) {
			$errors[] = 'children.parent: must be null (anywhere) or a non-empty list of element types';
		}
		if ( array_key_exists( 'max', $children ) && null !== $children['max'] ) {
			if ( ! is_int( $children['max'] ) || $children['max'] < 1 ) {
				$errors[] = 'children.max: must be an integer of 1 or more';
			} elseif ( ! array_key_exists( 'allowed', $children ) || array() === $children['allowed'] ) {
				$errors[] = 'children.max: the element takes no children (see children.allowed)';
			}
		}
		return $errors;
	}

	private static function propErrors( string $prop, $definition ): array {
		$path = "props.$prop";
		if ( ! preg_match( self::PROP_PATTERN, $prop ) ) {
			return array( "$path: prop names are letters, digits and _, starting with a letter" );
		}
		if ( ! is_array( $definition ) || ! isset( $definition['type'] ) || ! in_array( $definition['type'], self::PROP_TYPES, true ) ) {
			return array( sprintf( '%s.type: must be one of %s', $path, implode( ', ', self::PROP_TYPES ) ) );
		}

		$errors = array();
		foreach ( array_diff( array_keys( $definition ), array( 'type', 'label', 'default', 'enum', 'control', 'responsive', 'placeholder', 'presets', 'when' ) ) as $key ) {
			$errors[] = "$path.$key: unknown key";
		}
		if ( 'enum' === $definition['type'] ) {
			$values = $definition['enum'] ?? null;
			if ( ! is_array( $values ) || ! $values || ! array_is_list( $values ) || array_filter( $values, static fn( $value ) => ! is_string( $value ) ) ) {
				$errors[] = "$path.enum: must list the values (strings)";
			} elseif ( array_key_exists( 'default', $definition ) && ! in_array( $definition['default'], $values, true ) ) {
				$errors[] = "$path.default: must be one of the enum values";
			}
		}
		if ( array_key_exists( 'default', $definition ) && ! self::matchesType( $definition['type'], $definition['default'] ) ) {
			$errors[] = sprintf( '%s.default: must be a %s value', $path, $definition['type'] );
		}
		if ( isset( $definition['control'] ) && ! ( in_array( $definition['control'], self::CONTROLS, true ) || ( is_string( $definition['control'] ) && preg_match( '/^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_-]*$/', $definition['control'] ) ) ) ) {
			$errors[] = sprintf( '%s.control: must be one of %s, or a plugin control (vendor/name)', $path, implode( ', ', self::CONTROLS ) );
		}
		if ( isset( $definition['placeholder'] ) && ! is_string( $definition['placeholder'] ) ) {
			$errors[] = "$path.placeholder: must be a string";
		}
		if ( isset( $definition['presets'] ) ) {
			$presets = $definition['presets'];
			$valid   = is_array( $presets ) && array_is_list( $presets );
			foreach ( $valid ? $presets : array() as $index => $preset ) {
				if ( ! is_array( $preset ) || ! array_key_exists( 'value', $preset ) || ! self::matchesType( $definition['type'], $preset['value'] ) || ( isset( $preset['label'] ) && ! is_string( $preset['label'] ) ) ) {
					$errors[] = sprintf( '%s.presets[%d]: must be { value, label? } with a %s value', $path, $index, $definition['type'] );
				}
			}
			if ( ! $valid ) {
				$errors[] = "$path.presets: must be a list of { value, label? }";
			}
		}
		if ( isset( $definition['label'] ) && ! is_string( $definition['label'] ) ) {
			$errors[] = "$path.label: must be a string";
		}
		if ( isset( $definition['responsive'] ) && ! is_bool( $definition['responsive'] ) ) {
			$errors[] = "$path.responsive: must be true or false";
		}
		return $errors;
	}

	/**
	 * @param mixed $value
	 */
	private static function matchesType( string $type, $value ): bool {
		switch ( $type ) {
			case 'number':
				return is_int( $value ) || is_float( $value );
			case 'boolean':
				return is_bool( $value );
			default:
				return is_string( $value );
		}
	}

	public function name(): string {
		return $this->data['name'];
	}

	/** @return string[] */
	public function propNames(): array {
		return array_map( 'strval', array_keys( $this->data['props'] ) );
	}

	/** Each prop's default (props without one are left out). */
	public function defaultProps(): array {
		$defaults = array();
		foreach ( $this->data['props'] as $prop => $definition ) {
			if ( array_key_exists( 'default', $definition ) ) {
				$defaults[ $prop ] = $definition['default'];
			}
		}
		return $defaults;
	}

	/** @return string[]|null Null for any type. */
	public function allowedChildren(): ?array {
		return $this->data['children']['allowed'];
	}

	/** @return string[]|null The types a node of this type may be placed inside; null for any. */
	public function allowedParents(): ?array {
		return $this->data['children']['parent'];
	}

	/** The most children a node of this type may have; null for no limit. */
	public function maxChildren(): ?int {
		return $this->data['children']['max'];
	}

	/**
	 * The style features the element supports and their properties, in the Style tab's order.
	 *
	 * @return array<string, string[]>
	 */
	public function styleFeatures(): array {
		return StyleFeatures::resolveForElement( $this->data['styles'] ?: null );
	}

	/** @return string[] The style properties a node of this type may set on itself. */
	public function styleProperties(): array {
		return StyleFeatures::properties( $this->styleFeatures() );
	}

	/**
	 * The element's parts and the style properties each may set, by part name.
	 *
	 * @return array<string, string[]>
	 */
	public function parts(): array {
		$parts = array();
		foreach ( $this->data['parts'] as $name => $part ) {
			$parts[ (string) $name ] = StyleFeatures::properties( StyleFeatures::resolve( $part['styles'] ) );
		}
		return $parts;
	}

	/** The element's place in the Elements panel (lower first); null: after those with one. */
	public function position(): ?int {
		return $this->data['position'];
	}

	/** Orders by position (none last), then by name. */
	public static function compareByPosition( self $a, self $b ): int {
		return array( null === $a->position(), $a->position(), $a->name() ) <=> array( null === $b->position(), $b->position(), $b->name() );
	}

	/**
	 * The layout mode the element always has (e.g. "flex"), or null: its nodes' layout is free.
	 */
	public function layoutMode(): ?string {
		return $this->data['layout']['mode'] ?? null;
	}

	/** Where a node's link goes: "self" (the element is an <a>), "content" (its text is wrapped), or null: no link. */
	public function linkMode(): ?string {
		return $this->data['link'];
	}

	/** Whether the element's markup comes from its template (no renderer code needed). */
	public function hasTemplate(): bool {
		return isset( $this->data['template'] );
	}

	/** The manifest with its defaults, as the editor gets it. */
	public function toArray(): array {
		return $this->data;
	}
}
