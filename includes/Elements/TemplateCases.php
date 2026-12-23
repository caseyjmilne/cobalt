<?php

namespace Cobalt\Elements;

/**
 * The parity kit: checks a template against cases of expected markup.
 *
 * A case is { name, props, html, class?, children?, link? }; its props go over the
 * props' defaults, as on the page. With children, the slot
 * holds <i>child</i>. The same cases checked in JS by checkTemplateCases()
 * (src/elements/templateCases.ts) prove the canvas and the front end agree.
 * Takes a manifest (or any array with template and props) and the cases.
 */
class TemplateCases {

	public const CHILDREN = '<i>child</i>';

	/**
	 * @param array $manifest An element.json as an array, or { template, props }.
	 * @param array $cases    The cases.
	 * @return array<string, string> Failures: case name => what went wrong. Empty when all pass.
	 */
	public static function check( array $manifest, array $cases ): array {
		$template = $manifest['template'] ?? null;
		$props    = $manifest['props'] ?? array();
		$parts    = array_map( 'strval', array_keys( (array) ( $manifest['parts'] ?? array() ) ) );
		$errors   = ElementTemplate::errors( $template, $props, $parts );
		if ( $errors ) {
			return array( 'template' => implode( '; ', $errors ) );
		}

		$defaults = array();
		foreach ( $props as $name => $def ) {
			if ( array_key_exists( 'default', (array) $def ) ) {
				$defaults[ $name ] = $def['default'];
			}
		}

		$failures = array();
		foreach ( $cases as $index => $case ) {
			$name = $case['name'] ?? "case {$index}";
			$html = ElementTemplate::render( $template, array_merge( $defaults, $case['props'] ?? array() ), $props, $case['class'] ?? 'co-n_case0001', empty( $case['children'] ) ? '' : self::CHILDREN, 'co-n_case0001', $case['link'] ?? null, (string) ( $manifest['link'] ?? '' ) );
			if ( ( $case['html'] ?? null ) !== $html ) {
				$failures[ $name ] = 'expected ' . ( $case['html'] ?? '(no html)' ) . ', got ' . $html;
			}
		}
		return $failures;
	}

	/**
	 * Checks a fixture file: { template, props, cases }, or { manifest, cases } where
	 * manifest is an element.json path relative to the fixture.
	 *
	 * @return array<string, string> Failures, as check().
	 */
	public static function checkFile( string $path ): array {
		$fixture  = json_decode( (string) file_get_contents( $path ), true );
		$manifest = $fixture;
		if ( is_string( $fixture['manifest'] ?? null ) ) {
			$manifest = json_decode( (string) file_get_contents( dirname( $path ) . '/' . $fixture['manifest'] ), true );
		}
		return self::check( (array) $manifest, $fixture['cases'] ?? array() );
	}
}
