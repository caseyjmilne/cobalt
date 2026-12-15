<?php

namespace Cobalt\Tests\Support;

use Cobalt\Elements\ArrayElementRegistry;

final class TestElements {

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

	public static function fixture( string $name ): array {
		$path = dirname( __DIR__ ) . '/fixtures/documents/' . $name . '.json';
		return json_decode( file_get_contents( $path ), true, 512, JSON_THROW_ON_ERROR );
	}
}
