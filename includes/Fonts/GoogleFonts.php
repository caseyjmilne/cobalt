<?php

namespace Cobalt\Fonts;

/**
 * Google Fonts on Cobalt pages. A font family is a style value ("Open Sans", sans-serif): the
 * fonts a page loads are worked out from its styles every time it is compiled, so a font stops
 * loading as soon as nothing uses it anymore. Nothing else keeps track.
 *
 * The families and their weights come from assets/google-fonts.json
 * (scripts/update-google-fonts.mjs). Mirrors src/fonts/googleFonts.ts: both build the same
 * stylesheet URL for the same document (tests/fixtures/fonts).
 */
final class GoogleFonts {

	const CSS_URL = 'https://fonts.googleapis.com/css2';

	/** @var array<string, array{0: string, 1: string, 2: int[], 3: int[]}>|null By lowercase family. */
	private static $fonts;

	/** @return array<string, array{0: string, 1: string, 2: int[], 3: int[]}> */
	private static function fonts(): array {
		if ( null === self::$fonts ) {
			$data        = json_decode( (string) file_get_contents( dirname( __DIR__, 2 ) . '/assets/google-fonts.json' ), true );
			self::$fonts = array();
			foreach ( $data['fonts'] ?? array() as $font ) {
				self::$fonts[ strtolower( $font[0] ) ] = $font;
			}
		}
		return self::$fonts;
	}

	/**
	 * The Google font a font-family value starts with: [family, category, weights, italic weights],
	 * or null for any other (a system font, a theme's).
	 *
	 * @param mixed $value
	 */
	public static function fontOf( $value ): ?array {
		if ( ! is_string( $value ) ) {
			return null;
		}
		$first = trim( trim( explode( ',', $value )[0] ), '"\'' );
		return self::fonts()[ strtolower( trim( $first ) ) ] ?? null;
	}

	/**
	 * The stylesheet that loads the Google fonts a document uses (its own styles and its classes',
	 * hidden elements left out, as in its CSS), or '' when it uses none. Each family comes in the
	 * weights the page uses that it has (400 always), and in italic when the page uses italic.
	 *
	 * @param array $classes The classes the document uses: array( array( 'styles' => … ), … ).
	 */
	public static function stylesheetUrl( array $document, array $classes = array() ): string {
		$styles = array();
		foreach ( (array) ( $document['nodes'] ?? array() ) as $node ) {
			if ( is_array( $node ) && empty( $node['flags']['hidden'] ) && is_array( $node['styles'] ?? null ) ) {
				$styles[] = $node['styles'];
			}
		}
		foreach ( $classes as $class ) {
			if ( is_array( $class['styles'] ?? null ) ) {
				$styles[] = $class['styles'];
			}
		}

		$families = array();
		$weights  = array( 400 => true );
		$italic   = false;
		foreach ( $styles as $record ) {
			foreach ( self::values( $record ) as $values ) {
				$font = self::fontOf( $values['fontFamily'] ?? null );
				if ( $font ) {
					$families[ $font[0] ] = $font;
				}
				$weight = self::weightOf( $values['fontWeight'] ?? null );
				if ( null !== $weight ) {
					$weights[ $weight ] = true;
				}
				if ( in_array( $values['fontStyle'] ?? null, array( 'italic', 'oblique' ), true ) ) {
					$italic = true;
				}
			}
		}
		if ( ! $families ) {
			return '';
		}

		ksort( $families, SORT_STRING );
		$weights = array_keys( $weights );
		sort( $weights );
		$query = array();
		foreach ( $families as $font ) {
			$query[] = 'family=' . self::familySpec( $font, $weights, $italic );
		}
		return self::CSS_URL . '?' . implode( '&', $query ) . '&display=swap';
	}

	/**
	 * Every set of style values in a styles record: its buckets, its states' buckets and its parts'.
	 *
	 * @return array<int, array>
	 */
	private static function values( array $styles ): array {
		$found = array();
		foreach ( $styles as $key => $value ) {
			if ( ! is_array( $value ) ) {
				continue;
			}
			if ( 'states' === $key ) {
				foreach ( $value as $state ) {
					foreach ( is_array( $state ) ? $state : array() as $bucket ) {
						if ( is_array( $bucket ) ) {
							$found[] = $bucket;
						}
					}
				}
			} elseif ( 'parts' === $key ) {
				foreach ( $value as $part ) {
					if ( is_array( $part ) ) {
						array_push( $found, ...self::values( $part ) );
					}
				}
			} else {
				$found[] = $value;
			}
		}
		return $found;
	}

	/** @param mixed $value A font-weight value: 100–900, normal or bold. */
	private static function weightOf( $value ): ?int {
		if ( 'normal' === $value ) {
			return 400;
		}
		if ( 'bold' === $value ) {
			return 700;
		}
		return is_string( $value ) && preg_match( '/^[1-9]00$/', trim( $value ) ) ? (int) $value : null;
	}

	/**
	 * A family in the css2 API's form: "Open+Sans", "Open+Sans:wght@400;700" or
	 * "Open+Sans:ital,wght@0,400;1,400", in the weights wanted that it has (else the one nearest 400).
	 *
	 * @param int[] $weights
	 */
	private static function familySpec( array $font, array $weights, bool $italic ): string {
		$name    = str_replace( ' ', '+', $font[0] );
		$upright = self::pick( $font[2], $weights );
		$slanted = $italic || ! $font[2] ? self::pick( $font[3], $weights ) : array();
		if ( ! $slanted ) {
			return array( 400 ) === $upright ? $name : $name . ':wght@' . implode( ';', $upright );
		}
		$tuples = array();
		foreach ( $upright as $weight ) {
			$tuples[] = "0,$weight";
		}
		foreach ( $slanted as $weight ) {
			$tuples[] = "1,$weight";
		}
		return $name . ':ital,wght@' . implode( ';', $tuples );
	}

	/**
	 * The wanted weights a font has; if none, the one it has nearest 400 (lighter first).
	 *
	 * @param int[] $available
	 * @param int[] $wanted
	 * @return int[]
	 */
	private static function pick( array $available, array $wanted ): array {
		$picked = array_values( array_intersect( $wanted, $available ) );
		if ( $picked || ! $available ) {
			return $picked;
		}
		$nearest = $available[0];
		foreach ( $available as $weight ) {
			if ( abs( $weight - 400 ) < abs( $nearest - 400 ) ) {
				$nearest = $weight;
			}
		}
		return array( $nearest );
	}
}
