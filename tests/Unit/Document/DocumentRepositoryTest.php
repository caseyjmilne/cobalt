<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class DocumentRepositoryTest extends TestCase {

	private const POST_ID = 42;

	private DocumentRepository $repository;

	private DocumentNormalizer $normalizer;

	protected function setUp(): void {
		cobalt_test_reset_post_meta();

		$registry         = TestElements::registry();
		$this->normalizer = new DocumentNormalizer( $registry, 'https://example.test/wp-content/uploads' );
		$this->repository = new DocumentRepository(
			new DocumentValidator( $registry ),
			new DocumentMigrator(),
			$this->normalizer
		);
	}

	public function testRoundTripWithSlashesUnicodeAndHtmlReturnsIdenticalArray(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['content'] = 'Say "hi" <strong>to</strong> C:\\path\\new & <em>naïve</em> café — 日本語 🚀<br>it\'s \\"escaped\\"';
		$document['nodes']['n_title1']['bindings']['content']['fallback'] = 'Back\\slash \\u00e9 "quoted"';
		$document['nodes']['n_hero01']['styles']['base']['backgroundImage'] = 'url("https://example.test/wp-content/uploads/2026/12/hero.jpg")';

		$expected = $this->normalizer->normalize( $document );

		$this->assertSame( array(), $this->repository->save( self::POST_ID, $document ) );
		$loaded = $this->repository->load( self::POST_ID );

		$this->assertSame( $expected, $loaded );
		$this->assertSame( get_post_meta( self::POST_ID, DocumentRepository::META_KEY, true ), $this->repository->encode( $loaded ) );
	}

	public function testEmptyObjectsAreStoredAsJsonObjects(): void {
		$this->repository->save( self::POST_ID, TestElements::fixture( 'minimal' ) );

		$raw = get_post_meta( self::POST_ID, DocumentRepository::META_KEY, true );

		$this->assertStringContainsString( '"props":{}', $raw );
		$this->assertStringNotContainsString( '[]}', str_replace( '"children":[]', '', $raw ) );
	}

	public function testSaveIsBlockedByValidationErrors(): void {
		$errors = $this->repository->save( self::POST_ID, TestElements::fixture( 'invalid-orphan' ) );

		$this->assertSame( array( 'nodes.n_orphan1' ), array_column( $errors, 'path' ) );
		$this->assertSame( '', get_post_meta( self::POST_ID, DocumentRepository::META_KEY, true ) );
	}

	public function testSaveDropsUnknownPropsAndDisallowedStyles(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['legacy']              = 'x';
		$document['nodes']['n_title1']['styles']['base']['position']   = 'absolute';
		$document['nodes']['n_title1']['styles']['base']['color']      = 'red; background: url(evil)';
		$document['nodes']['n_hero01']['styles']['base']['background'] = 'url(https://evil.test/x.png)';
		$document['nodes']['n_hero01']['styles']['base']['backgroundImage'] = 'url(https://evil.test/x.png)';

		$this->assertSame( array(), $this->repository->save( self::POST_ID, $document ) );

		$this->assertSame( TestElements::fixture( 'minimal' ), $this->repository->load( self::POST_ID ) );
		$this->assertCount( 5, $this->normalizer->warnings() );
	}

	public function testMissingMetaLoadsEmptyDocument(): void {
		$this->assertSame( Document::emptyDocument(), $this->repository->load( self::POST_ID ) );
	}

	public function testInvalidJsonLoadsEmptyDocument(): void {
		update_post_meta( self::POST_ID, DocumentRepository::META_KEY, '{"schemaVersion": 1,' );

		$log = ini_set( 'error_log', '/dev/null' );
		$this->assertSame( Document::emptyDocument(), $this->repository->load( self::POST_ID ) );
		ini_set( 'error_log', (string) $log );
	}
}
