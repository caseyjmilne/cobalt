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

		$this->assertSame( array(), $this->repository->save( $document ) );

		$this->assertSame( $this->normalizer->normalize( $document ), $this->repository->load() );
	}

	public function testStoresJsonInTheCobaltOptionWithoutAutoload(): void {
		$this->repository->save( TestElements::fixture( 'minimal' ) );

		$raw = get_option( 'cobalt_test_document' );

		$this->assertIsString( $raw );
		$this->assertSame( DocumentJson::encode( TestElements::fixture( 'minimal' ) ), $raw );
		$this->assertFalse( $GLOBALS['cobalt_test_autoload']['cobalt_test_document'] );
	}

	public function testMissingOptionLoadsABlankPage(): void {
		$this->assertSame( Document::emptyDocument(), $this->repository->load() );
	}

	public function testInvalidOptionLoadsABlankPage(): void {
		update_option( OptionDocumentStorage::OPTION_KEY, '{"schemaVersion": 1,', false );

		$log = ini_set( 'error_log', '/dev/null' );
		$this->assertSame( Document::emptyDocument(), $this->repository->load() );
		ini_set( 'error_log', (string) $log );
	}

	public function testInvalidDocumentIsNotWritten(): void {
		$this->repository->save( TestElements::fixture( 'minimal' ) );
		$before = get_option( OptionDocumentStorage::OPTION_KEY );

		$errors = $this->repository->save( TestElements::fixture( 'invalid-cycle' ) );

		$this->assertNotEmpty( $errors );
		$this->assertSame( $before, get_option( OptionDocumentStorage::OPTION_KEY ) );
	}
}
