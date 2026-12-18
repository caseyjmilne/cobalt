<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\SlotDocumentStorage;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;

/**
 * Preview and published slots, for both storages: post meta (a page) and options (test mode).
 */
class DocumentSlotsTest extends TestCase {

	private const POST_ID = 42;

	/** The clock the storages see. */
	public static int $now = 1700000000;

	protected function setUp(): void {
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		self::$now = 1700000000;
	}

	/**
	 * @return array<string, array{string}>
	 */
	public static function storages(): array {
		return array(
			'post meta' => array( 'meta' ),
			'options'   => array( 'option' ),
		);
	}

	private static function storage( string $kind ): SlotDocumentStorage {
		return 'meta' === $kind
			? new class( self::POST_ID ) extends PostMetaDocumentStorage {
				public function now(): int {
					return DocumentSlotsTest::$now;
				}
			}
			: new class() extends OptionDocumentStorage {
				public function now(): int {
					return DocumentSlotsTest::$now;
				}
			};
	}

	private static function repository( string $kind ): DocumentRepository {
		$registry = TestElements::registry();
		return new DocumentRepository( self::storage( $kind ), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry, TestElements::UPLOADS_URL ) );
	}

	/** The raw stored value of a slot, as the database holds it. */
	private static function raw( string $kind, string $slot ) {
		if ( 'meta' === $kind ) {
			$value = $GLOBALS['cobalt_test_post_meta'][ self::POST_ID ][ PostMetaDocumentStorage::KEYS[ $slot ] ] ?? null;
		} else {
			$value = $GLOBALS['cobalt_test_options'][ ( new OptionDocumentStorage() )->optionName( $slot ) ] ?? null;
		}
		return null === $value ? null : (string) $value;
	}

	/** Stores a value as the old single-slot plugin did: the document under the published key, nothing else. */
	private static function storeLegacy( string $kind, string $json ): void {
		if ( 'meta' === $kind ) {
			update_post_meta( self::POST_ID, PostMetaDocumentStorage::PUBLISHED_META_KEY, wp_slash( $json ) );
		} else {
			update_option( OptionDocumentStorage::OPTION_KEY, $json, false );
		}
	}

	private static function edited( string $text ): array {
		$document = TestElements::withSpecialCharacters();
		$document['nodes']['n_title1']['props']['content'] = $text;
		return $document;
	}

	#[DataProvider( 'storages' )]
	public function testTheKeysAreThePreviewAndPublishedSlots( string $kind ): void {
		if ( 'meta' === $kind ) {
			$this->assertSame(
				array(
					SlotDocumentStorage::SLOT_PREVIEW          => '_cobalt_document_preview',
					SlotDocumentStorage::SLOT_PUBLISHED        => '_cobalt_document',
					SlotDocumentStorage::SLOT_PREVIEW_MODIFIED => '_cobalt_preview_modified',
					SlotDocumentStorage::SLOT_PUBLISHED_AT     => '_cobalt_published_at',
					SlotDocumentStorage::SLOT_COMPILED         => '_cobalt_compiled',
				),
				PostMetaDocumentStorage::KEYS
			);
		} else {
			$storage = new OptionDocumentStorage();
			$this->assertSame(
				array( 'cobalt_test_document_preview', 'cobalt_test_document', 'cobalt_test_document_preview_modified', 'cobalt_test_document_published_at' ),
				array_map( array( $storage, 'optionName' ), array( 'preview', 'published', 'preview_modified', 'published_at' ) )
			);
		}
	}

	#[DataProvider( 'storages' )]
	public function testAutosaveWritesThePreviewAndItsTimeOnly( string $kind ): void {
		$repository = self::repository( $kind );

		$this->assertSame( array(), $repository->savePreview( self::edited( 'First' ) ) );

		$this->assertSame( 'First', $repository->loadPreview()['nodes']['n_title1']['props']['content'] );
		$this->assertSame( '1700000000', self::raw( $kind, 'preview_modified' ) );
		$this->assertNull( self::raw( $kind, 'published' ) );
		$this->assertNull( self::raw( $kind, 'published_at' ) );
		$this->assertNull( $repository->loadPublished() );
	}

	#[DataProvider( 'storages' )]
	public function testAutosaveNeverTouchesPublished( string $kind ): void {
		$repository = self::repository( $kind );
		$repository->savePreview( self::edited( 'Live' ) );
		$repository->publish();
		$published   = self::raw( $kind, 'published' );
		$publishedAt = self::raw( $kind, 'published_at' );

		self::$now += 60;
		$repository->savePreview( self::edited( 'Draft 1' ) );
		$repository->savePreview( self::edited( 'Draft 2' ) );
		$repository->savePreview( TestElements::fixture( 'invalid-cycle' ) ); // Refused.

		$this->assertSame( $published, self::raw( $kind, 'published' ) );
		$this->assertSame( $publishedAt, self::raw( $kind, 'published_at' ) );
		$this->assertSame( 'Live', $repository->loadPublished()['nodes']['n_title1']['props']['content'] );
		$this->assertSame( 'Draft 2', $repository->loadPreview()['nodes']['n_title1']['props']['content'] );
		$this->assertSame( '1700000060', self::raw( $kind, 'preview_modified' ) );
	}

	#[DataProvider( 'storages' )]
	public function testPublishCopiesThePreviewExactly( string $kind ): void {
		$repository = self::repository( $kind );
		$repository->savePreview( TestElements::withSpecialCharacters() );
		self::$now += 5;

		$repository->publish();

		$this->assertSame( self::raw( $kind, 'preview' ), self::raw( $kind, 'published' ) );
		$this->assertSame( $repository->loadPreview(), $repository->loadPublished() );
		$this->assertSame( '1700000005', self::raw( $kind, 'published_at' ) );
	}

	#[DataProvider( 'storages' )]
	public function testPublishNeedsAPreview( string $kind ): void {
		$this->expectException( RuntimeException::class );
		self::repository( $kind )->publish();
	}

	#[DataProvider( 'storages' )]
	public function testStatusTracksUnpublishedChanges( string $kind ): void {
		$repository = self::repository( $kind );
		$this->assertSame( array( 'previewModified' => null, 'publishedAt' => null, 'hasUnpublished' => false ), $repository->status() );

		$repository->savePreview( self::edited( 'A' ) );
		$this->assertSame( array( 'previewModified' => 1700000000, 'publishedAt' => null, 'hasUnpublished' => true ), $repository->status() );

		self::$now += 10;
		$repository->publish();
		$this->assertSame( array( 'previewModified' => 1700000000, 'publishedAt' => 1700000010, 'hasUnpublished' => false ), $repository->status() );

		self::$now += 10;
		$repository->savePreview( self::edited( 'B' ) );
		$this->assertSame( array( 'previewModified' => 1700000020, 'publishedAt' => 1700000010, 'hasUnpublished' => true ), $repository->status() );

		// Back to what is published: nothing to publish.
		$repository->savePreview( self::edited( 'A' ) );
		$this->assertFalse( $repository->status()['hasUnpublished'] );
	}

	#[DataProvider( 'storages' )]
	public function testTheOldSingleSlotBecomesThePreview( string $kind ): void {
		$legacy = DocumentJson::encode( TestElements::withSpecialCharacters() );
		self::storeLegacy( $kind, $legacy );
		$repository = self::repository( $kind );

		$this->assertSame( TestElements::withSpecialCharacters(), $repository->loadPreview() );
		$this->assertSame( $legacy, self::raw( $kind, 'preview' ) );
		$this->assertSame( '1700000000', self::raw( $kind, 'preview_modified' ) );

		// Published stays empty until the first publish.
		$this->assertNull( self::raw( $kind, 'published' ) );
		$this->assertNull( $repository->loadPublished() );
		$this->assertSame( array( 'previewModified' => 1700000000, 'publishedAt' => null, 'hasUnpublished' => true ), $repository->status() );
	}

	#[DataProvider( 'storages' )]
	public function testTheMigrationRunsWhicheverMethodIsCalledFirst( string $kind ): void {
		self::storeLegacy( $kind, DocumentJson::encode( TestElements::fixture( 'minimal' ) ) );

		// loadPublished() first: the old document is not taken for a published one.
		$this->assertNull( self::repository( $kind )->loadPublished() );
		$this->assertSame( TestElements::fixture( 'minimal' ), self::repository( $kind )->loadPreview() );
	}

	#[DataProvider( 'storages' )]
	public function testTheMigrationRunsOnce( string $kind ): void {
		self::storeLegacy( $kind, DocumentJson::encode( self::edited( 'Old' ) ) );
		$repository = self::repository( $kind );
		$repository->loadPreview();
		$repository->savePreview( self::edited( 'New' ) );
		$repository->publish();

		// A later request (a new storage object) keeps the published document.
		$fresh = self::repository( $kind );
		$this->assertSame( 'New', $fresh->loadPublished()['nodes']['n_title1']['props']['content'] );
		$this->assertSame( 'New', $fresh->loadPreview()['nodes']['n_title1']['props']['content'] );
	}

	#[DataProvider( 'storages' )]
	public function testAnExistingPreviewIsNotOverwrittenByOldData( string $kind ): void {
		$repository = self::repository( $kind );
		$repository->savePreview( self::edited( 'Preview' ) );
		self::storeLegacy( $kind, DocumentJson::encode( self::edited( 'Stray' ) ) );

		$fresh = self::repository( $kind );
		$this->assertSame( 'Preview', $fresh->loadPreview()['nodes']['n_title1']['props']['content'] );
		$this->assertNull( $fresh->loadPublished() );
	}
}
