<?php

namespace Cobalt\Elements;

use Cobalt\Elements\ArrayElementRegistry;

/**
 * The element types the editor ships with, for server-side validation.
 * Keep in step with src/elements/ (types, prop names, allowedChildren).
 */
final class DefaultElements {

	public static function registry(): ArrayElementRegistry {
		return new ArrayElementRegistry(
			array(
				'root' => array(
					'props'           => array(),
					'allowedChildren' => null,
				),
				'box'  => array(
					'props'           => array( 'tag' ),
					'allowedChildren' => null,
				),
				'text' => array(
					'props'           => array( 'tag', 'content' ),
					'allowedChildren' => array(),
				),
			)
		);
	}
}
