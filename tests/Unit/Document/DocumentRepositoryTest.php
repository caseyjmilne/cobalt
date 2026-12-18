<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

/**
 * The repository over post meta storage, where wp_slash() matters.
 */
class DocumentRepositoryTest extends TestCase {

	private const POST_ID = 42;

	private DocumentRepository $repository;

	private DocumentNormalizer $normalizer;

	protected function setUp(): void {
		cobalt_test_reset_post_meta();

		$registry         = TestElements::registry();
		$this->normalizer = new DocumentNormalizer( $registry, TestElements::UPLOADS_URL );
		$this->repository = new DocumentRepository(
			new PostMetaDocumentStorage( self::POST_ID ),
			new DocumentValidator( $registry ),
			new DocumentMigrator(),
			$this->normalizer
		);
	}

	public function testRoundTripWithSlashesUnicodeAndHtmlReturnsIdenticalArray(): void {
		$document = TestElements::withSpecialCharacters();

		$expected = $this->normalizer->normalize( $document );

		$this->assertSame( array(), $this->repository->savePreview( $document ) );
		$loaded = $this->repository->loadPreview();

		$this->assertSame( $expected, $loaded );
		$this->assertSame( get_post_meta( self::POST_ID, PostMetaDocumentStorage::PREVIEW_META_KEY, true ), DocumentJson::encode( $loaded ) );
	}

	public function testEmptyObjectsAreStoredAsJsonObjects(): void {
		$this->repository->savePreview( TestElements::fixture( 'minimal' ) );

		$raw = get_post_meta( self::POST_ID, PostMetaDocumentStorage::PREVIEW_META_KEY, true );

		$this->assertStringContainsString( '"props":{}', $raw );
		$this->assertStringNotContainsString( '[]}', str_replace( '"children":[]', '', $raw ) );
	}

	public function testSaveIsBlockedByValidationErrors(): void {
		$errors = $this->repository->savePreview( TestElements::fixture( 'invalid-orphan' ) );

		$this->assertSame( array( 'nodes.n_orphan1' ), array_column( $errors, 'path' ) );
		$this->assertSame( '', get_post_meta( self::POST_ID, PostMetaDocumentStorage::PREVIEW_META_KEY, true ) );
	}

	public function testSaveDropsUnknownPropsAndDisallowedStyles(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['legacy']              = 'x';
		$document['nodes']['n_title1']['styles']['base']['position']   = 'absolute';
		$document['nodes']['n_title1']['styles']['base']['color']      = 'red; background: url(evil)';
		$document['nodes']['n_hero01']['styles']['base']['background'] = 'url(https://evil.test/x.png)';
		$document['nodes']['n_hero01']['styles']['base']['backgroundImage'] = 'url(https://evil.test/x.png)';

		$this->assertSame( array(), $this->repository->savePreview( $document ) );

		$this->assertSame( TestElements::fixture( 'minimal' ), $this->repository->loadPreview() );
		$this->assertCount( 5, $this->normalizer->warnings() );
	}

	public function testMissingMetaLoadsEmptyDocument(): void {
		$this->assertSame( Document::emptyDocument(), $this->repository->loadPreview() );
	}

	public function testInvalidJsonLoadsEmptyDocument(): void {
		update_post_meta( self::POST_ID, PostMetaDocumentStorage::PREVIEW_META_KEY, '{"schemaVersion": 1,' );

		$log = ini_set( 'error_log', '/dev/null' );
		$this->assertSame( Document::emptyDocument(), $this->repository->loadPreview() );
		ini_set( 'error_log', (string) $log );
	}
}
