<?php

namespace Cobalt\Tests\Support;

use Cobalt\Elements\ArrayElementRegistry;

final class TestElements {

	const UPLOADS_URL = 'https://example.test/wp-content/uploads';

	public static function registry(): ArrayElementRegistry {
		return new ArrayElementRegistry(
			array(
				'root'  => array( 'props' => array(), 'allowedChildren' => null ),
				'box'   => array( 'props' => array( 'tag' ), 'allowedChildren' => null ),
				'text'  => array( 'props' => array( 'tag', 'content' ), 'allowedChildren' => array() ),
				'image' => array( 'props' => array( 'attachmentId', 'src', 'alt', 'size' ), 'allowedChildren' => array() ),
				'link'  => array( 'props' => array( 'href', 'target', 'rel' ), 'allowedChildren' => null ),
			)
		);
	}

	/**
	 * The minimal fixture with unicode, quotes, backslashes and HTML in its text content, plus a
	 * background url() inside the test uploads base URL.
	 */
	public static function withSpecialCharacters(): array {
		$document = self::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['content']                  = 'Say "hi" <strong>to</strong> C:\\path\\new & <em>naïve</em> café — 日本語 🚀<br>it\'s \\"escaped\\"';
		$document['nodes']['n_title1']['bindings']['content']['fallback']    = 'Back\\slash \\u00e9 "quoted"';
		$document['nodes']['n_hero01']['styles']['base']['backgroundImage'] = 'url("' . self::UPLOADS_URL . '/2026/12/hero.jpg")';
		return $document;
	}

	public static function fixture( string $name ): array {
		$path = dirname( __DIR__ ) . '/fixtures/documents/' . $name . '.json';
		return json_decode( file_get_contents( $path ), true, 512, JSON_THROW_ON_ERROR );
	}

	public static function renderFixture( string $name ): array {
		$path = dirname( __DIR__ ) . '/fixtures/render/' . $name . '.json';
		return json_decode( file_get_contents( $path ), true, 512, JSON_THROW_ON_ERROR );
	}
}
