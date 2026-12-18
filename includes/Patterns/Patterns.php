<?php

namespace Cobalt\Patterns;

use Cobalt\Elements\ElementTypes;
use Cobalt\Patterns\Pattern;
use InvalidArgumentException;

/**
 * The registered patterns. Plugins add theirs on the `cobalt_register_patterns` action with
 * cobalt_register_pattern(); they are checked against the site's element types.
 */
final class Patterns {

	/** @var array<string, Pattern> */
	private $patterns = array();

	/** @var ElementTypes */
	private $types;

	/** @var self|null */
	private static $site;

	public function __construct( ElementTypes $types ) {
		$this->types = $types;
	}

	/** The site's patterns, built once per request after the element types. */
	public static function site(): self {
		if ( null === self::$site ) {
			self::$site = new self( ElementTypes::site() );
			/**
			 * Register patterns: call cobalt_register_pattern() here.
			 *
			 * @param Patterns $patterns The registry being built.
			 */
			do_action( 'cobalt_register_patterns', self::$site );
		}
		return self::$site;
	}

	/** Tests: forget the site registry. */
	public static function resetSite(): void {
		self::$site = null;
	}

	/**
	 * @param string|array $pattern A path to pattern.json or its directory, or the pattern as an array.
	 * @throws InvalidArgumentException When it is invalid or its name is taken.
	 */
	public function register( $pattern ): Pattern {
		$parsed = is_array( $pattern ) ? Pattern::fromArray( $pattern, $this->types ) : Pattern::fromFile( (string) $pattern, $this->types );
		if ( isset( $this->patterns[ $parsed->name() ] ) ) {
			throw new InvalidArgumentException( sprintf( 'Pattern "%s" is already registered.', $parsed->name() ) );
		}
		$this->patterns[ $parsed->name() ] = $parsed;
		return $parsed;
	}

	/** @return array<string, Pattern> By name, in registration order. */
	public function all(): array {
		return $this->patterns;
	}
}
