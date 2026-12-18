<?php

namespace Cobalt\Document;

use Cobalt\Document\DocumentMigrator;

/**
 * Shared constants and defaults for the document format (spec v1).
 */
final class Document {

	const ROOT_ID    = 'root';
	const ID_PATTERN = '/^(root|n_[a-z0-9]{6,10})$/';
	const STATES     = array( 'hover', 'focus', 'active' );

	public static function defaultBreakpoints(): array {
		return array(
			array( 'id' => 'desktop', 'label' => 'Desktop', 'width' => 1440, 'maxWidth' => null ),
			array( 'id' => 'tablet', 'label' => 'Tablet', 'width' => 834, 'maxWidth' => 1024 ),
			array( 'id' => 'mobile', 'label' => 'Mobile', 'width' => 390, 'maxWidth' => 767 ),
		);
	}

	public static function emptyDocument(): array {
		return array(
			'schemaVersion' => DocumentMigrator::CURRENT_VERSION,
			'rootId'        => self::ROOT_ID,
			'breakpoints'   => self::defaultBreakpoints(),
			'nodes'         => array(
				self::ROOT_ID => array(
					'id'       => self::ROOT_ID,
					'type'     => 'root',
					'parent'   => null,
					'children' => array(),
					'classes'  => array(),
					'props'    => array(),
					'layout'   => array( 'base' => array( 'mode' => 'flow' ) ),
					'styles'   => array(),
					'bindings' => array(),
					'flags'    => array( 'hidden' => false, 'locked' => false ),
				),
			),
		);
	}
}
