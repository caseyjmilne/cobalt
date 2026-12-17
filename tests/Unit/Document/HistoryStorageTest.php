<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\DocumentHistory;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\OptionHistoryStorage;
use Cobalt\Document\PostMetaHistoryStorage;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class HistoryStorageTest extends TestCase {

	protected function setUp(): void {
		cobalt_test_reset_options();
		cobalt_test_reset_post_meta();
	}

	/**
	 * @return array<string, array{0: callable(): HistoryStorage}>
	 */
	public static function storages(): array {
		return array(
			'option'    => array( fn() => new OptionHistoryStorage() ),
			'post meta' => array( fn() => new PostMetaHistoryStorage( 42 ) ),
		);
	}

	#[DataProvider( 'storages' )]
	public function testRoundTripKeepsUnicodeQuotesBackslashesAndHtml( callable $make ): void {
		$history = array(
			'entries' => array(
				array( 'id' => 1, 'label' => 'Opened', 'at' => 1734470000000, 'document' => TestElements::fixture( 'minimal' ) ),
				array( 'id' => 2, 'label' => 'Edit the text of "Title" \\ café', 'at' => 1734470000500, 'document' => TestElements::withSpecialCharacters() ),
			),
			'index'   => 1,
		);

		$storage = $make();
		$storage->save( $history );

		$this->assertSame( json_decode( DocumentHistory::encode( $history ), true ), $storage->load() );
	}

	#[DataProvider( 'storages' )]
	public function testNothingStoredLoadsNull( callable $make ): void {
		$this->assertNull( $make()->load() );
	}

	public function testOptionIsNotAutoloaded(): void {
		( new OptionHistoryStorage() )->save( array( 'entries' => array(), 'index' => 0 ) );
		$this->assertFalse( $GLOBALS['cobalt_test_autoload']['cobalt_test_document_history'] );
	}
}
