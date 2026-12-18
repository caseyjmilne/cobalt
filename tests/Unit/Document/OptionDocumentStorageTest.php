<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class OptionDocumentStorageTest extends TestCase {

	private DocumentRepository $repository;

	private DocumentNormalizer $normalizer;

	protected function setUp(): void {
		cobalt_test_reset_options();

		$registry         = TestElements::registry();
		$this->normalizer = new DocumentNormalizer( $registry, TestElements::UPLOADS_URL );
		$this->repository = new DocumentRepository(
			new OptionDocumentStorage(),
			new DocumentValidator( $registry ),
			new DocumentMigrator(),
			$this->normalizer
		);
	}

	public function testSaveThenLoadReturnsIdenticalArrayWithUnicodeQuotesBackslashesAndHtml(): void {
		$document = TestElements::withSpecialCharacters();

		$this->assertSame( array(), $this->repository->savePreview( $document ) );

		$this->assertSame( $this->normalizer->normalize( $document ), $this->repository->loadPreview() );
	}

	public function testStoresJsonInThePreviewOptionWithoutAutoload(): void {
		$this->repository->savePreview( TestElements::fixture( 'minimal' ) );

		$raw = get_option( 'cobalt_test_document_preview' );

		$this->assertIsString( $raw );
		$this->assertSame( DocumentJson::encode( TestElements::fixture( 'minimal' ) ), $raw );
		$this->assertFalse( $GLOBALS['cobalt_test_autoload']['cobalt_test_document_preview'] );
		$this->assertFalse( $GLOBALS['cobalt_test_autoload']['cobalt_test_document_preview_modified'] );
		$this->assertFalse( get_option( 'cobalt_test_document' ), 'Published is untouched' );
	}

	public function testMissingOptionLoadsABlankPage(): void {
		$this->assertSame( Document::emptyDocument(), $this->repository->loadPreview() );
	}

	public function testInvalidOptionLoadsABlankPage(): void {
		update_option( OptionDocumentStorage::OPTION_KEY . '_preview', '{"schemaVersion": 1,', false );

		$log = ini_set( 'error_log', '/dev/null' );
		$this->assertSame( Document::emptyDocument(), $this->repository->loadPreview() );
		ini_set( 'error_log', (string) $log );
	}

	public function testInvalidDocumentIsNotWritten(): void {
		$this->repository->savePreview( TestElements::fixture( 'minimal' ) );
		$before = get_option( OptionDocumentStorage::OPTION_KEY . '_preview' );

		$errors = $this->repository->savePreview( TestElements::fixture( 'invalid-cycle' ) );

		$this->assertNotEmpty( $errors );
		$this->assertSame( $before, get_option( OptionDocumentStorage::OPTION_KEY . '_preview' ) );
	}
}
