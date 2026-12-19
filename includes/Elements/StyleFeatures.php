<?php

namespace Cobalt\Elements;

use InvalidArgumentException;

/**
 * Style features (schema/style-features.json): named sets of style properties an element type
 * supports, each a group in the Style tab. An element.json declares them in `styles`:
 *
 *     "styles": "text"                                        a preset
 *     "styles": { "preset": "container", "border": false }    a preset, less a feature
 *     "styles": { "spacing": ["padding"], "typography": true } features, or some of their properties
 *
 * "padding", "margin" and "border" in a list also cover their longhands (paddingTop, …).
 * Mirrors src/elements/styleFeatures.ts.
 */
final class StyleFeatures {

	/** @var array|null The parsed style-features.json. */
	private static $data;

	private static function data(): array {
		if ( null === self::$data ) {
			self::$data = json_decode( (string) file_get_contents( dirname( __DIR__, 2 ) . '/schema/style-features.json' ), true );
		}
		return self::$data;
	}

	/**
	 * An element's features (resolve()) with the implicit ones every element supports (flexChild:
	 * any element can sit in a flex container), unless its styles turn them off. Parts have none.
	 *
	 * @param mixed $styles A valid element.json `styles` value (or null: none).
	 * @return array<string, string[]>
	 */
	public static function resolveForElement( $styles ): array {
		$features = self::resolve( $styles );
		$declared = is_array( $styles ) ? $styles : array();
		$ordered  = array();
		foreach ( self::data()['features'] as $id => $feature ) {
			if ( isset( $features[ $id ] ) ) {
				$ordered[ $id ] = $features[ $id ];
			} elseif ( ! empty( $feature['implicit'] ) && false !== ( $declared[ $id ] ?? null ) ) {
				$ordered[ $id ] = $feature['properties'];
			}
		}
		return $ordered;
	}

	/** @return string[] Feature ids, in the Style tab's order. */
	public static function ids(): array {
		return array_keys( self::data()['features'] );
	}

	/** @return string[] */
	public static function presets(): array {
		return array_keys( self::data()['presets'] );
	}

	/**
	 * Problems with an element.json `styles` value, as "path: message" lines.
	 *
	 * @param mixed $styles
	 * @return string[]
	 */
	public static function errors( $styles ): array {
		$data = self::data();
		if ( is_string( $styles ) ) {
			return isset( $data['presets'][ $styles ] ) ? array() : array( sprintf( 'styles: unknown preset "%s", expected one of %s', $styles, implode( ', ', self::presets() ) ) );
		}
		if ( ! is_array( $styles ) || ( $styles && array_is_list( $styles ) ) ) {
			return array( 'styles: must be a preset name or an object of style features' );
		}

		$errors = array();
		foreach ( $styles as $key => $value ) {
			if ( 'preset' === $key ) {
				if ( ! is_string( $value ) || ! isset( $data['presets'][ $value ] ) ) {
					$errors[] = sprintf( 'styles.preset: must be one of %s', implode( ', ', self::presets() ) );
				}
				continue;
			}
			if ( ! isset( $data['features'][ $key ] ) ) {
				$errors[] = sprintf( 'styles.%s: unknown style feature, expected preset or one of %s', $key, implode( ', ', self::ids() ) );
				continue;
			}
			if ( is_bool( $value ) ) {
				continue;
			}
			if ( ! is_array( $value ) || ! array_is_list( $value ) ) {
				$errors[] = "styles.$key: must be true, false or a list of its properties";
				continue;
			}
			foreach ( $value as $property ) {
				if ( ! is_string( $property ) || ! in_array( $property, $data['features'][ $key ]['properties'], true ) ) {
					$errors[] = sprintf( 'styles.%s: "%s" is not one of its properties (%s)', $key, is_string( $property ) ? $property : gettype( $property ), implode( ', ', $data['features'][ $key ]['properties'] ) );
				}
			}
		}
		return $errors;
	}

	/**
	 * The features an element supports and their properties, in the Style tab's order.
	 *
	 * @param mixed $styles A valid element.json `styles` value (or null: none).
	 * @return array<string, string[]>
	 * @throws InvalidArgumentException When it is not valid.
	 */
	public static function resolve( $styles ): array {
		if ( null === $styles || array() === $styles ) {
			return array();
		}
		$errors = self::errors( $styles );
		if ( $errors ) {
			throw new InvalidArgumentException( implode( "\n", $errors ) );
		}
		$data = self::data();
		if ( is_string( $styles ) ) {
			$styles = array( 'preset' => $styles );
		}

		$chosen = array();
		foreach ( $data['presets'][ $styles['preset'] ?? 'none' ] as $feature ) {
			$chosen[ $feature ] = $data['features'][ $feature ]['properties'];
		}
		foreach ( $styles as $feature => $value ) {
			if ( 'preset' === $feature ) {
				continue;
			}
			if ( true === $value ) {
				$chosen[ $feature ] = $data['features'][ $feature ]['properties'];
			} elseif ( false === $value ) {
				unset( $chosen[ $feature ] );
			} else {
				$properties = array();
				foreach ( $value as $property ) {
					foreach ( $data['expand'][ $property ] ?? array( $property ) as $expanded ) {
						$properties[ $expanded ] = true;
					}
				}
				// In the feature's own order.
				$chosen[ $feature ] = array_values( array_filter( $data['features'][ $feature ]['properties'], static fn( $p ) => isset( $properties[ $p ] ) ) );
			}
		}

		$ordered = array();
		foreach ( self::ids() as $feature ) {
			if ( isset( $chosen[ $feature ] ) ) {
				$ordered[ $feature ] = $chosen[ $feature ];
			}
		}
		return $ordered;
	}

	/**
	 * Every style property the features allow.
	 *
	 * @param array<string, string[]> $features As resolve() gives them.
	 * @return string[]
	 */
	public static function properties( array $features ): array {
		return array_values( array_unique( array_merge( array(), ...array_values( $features ) ) ) );
	}
}
