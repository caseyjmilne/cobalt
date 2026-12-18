<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Classes\ClassPostType;
use Cobalt\Classes\ClassRepository;
use Cobalt\Document\Document;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentValidator;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class DocumentValidatorTest extends TestCase {

	private DocumentValidator $validator;

	/** The class the fixtures use: invalid-class-* fixtures reference it, and 999, which does not exist. */
	private const CLASS_ID = 41;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_add_post( self::CLASS_ID, ClassPostType::POST_TYPE, 'publish', 'card' );

		$this->validator = new DocumentValidator( TestElements::registry(), new ClassRepository( new DocumentNormalizer( TestElements::registry() ) ) );
	}

	public function testValidRenderFixturesHaveNoErrors(): void {
		$this->assertSame( array(), $this->validator->validate( TestElements::renderFixture( 'kitchen-sink' ) ) );
	}

	public function testExistingClassesAreValid(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['classes'] = array( '41' );
		$document['nodes']['n_title1']['classes'] = array( '41' );

		$this->assertSame( array(), $this->validator->validate( $document ) );
	}

	public function testClassesAreLookedUpInOneQuery(): void {
		cobalt_test_add_post( 42, ClassPostType::POST_TYPE, 'publish', 'button' );
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['classes'] = array( '41', '42' );
		$document['nodes']['n_title1']['classes'] = array( '42', '999' );
		$GLOBALS['cobalt_test_queries'] = array();

		$this->assertSame( array( 'nodes.n_title1.classes[1]' ), array_column( $this->validator->validate( $document ), 'path' ) );
		$this->assertCount( 1, $GLOBALS['cobalt_test_queries'] );
		$this->assertSame( array( 41, 42, 999 ), $GLOBALS['cobalt_test_queries'][0]['post__in'] );
	}

	public function testAClassIdMustBeAClassPost(): void {
		cobalt_test_add_post( 5 );
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['classes'] = array( '5' );

		$this->assertSame( array( 'nodes.n_title1.classes[0]' ), array_column( $this->validator->validate( $document ), 'path' ) );
	}

	public function testEveryNodeNeedsAClassesArray(): void {
		$document = TestElements::fixture( 'minimal' );
		unset( $document['nodes']['n_title1']['classes'] );
		$document['nodes']['n_hero01']['classes'] = array( 'a' => '41' );

		$this->assertSame( array( 'nodes.n_hero01.classes', 'nodes.n_title1.classes' ), array_column( $this->validator->validate( $document ), 'path' ) );
	}

	public function testWithoutAClassRepositoryOnlyTheFormatIsChecked(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['classes'] = array( '999', 'card' );

		$this->assertSame( array( 'nodes.n_title1.classes[1]' ), array_column( ( new DocumentValidator( TestElements::registry() ) )->validate( $document ), 'path' ) );
	}

	public function testANodeWithoutClassesLoadsWithAnEmptyList(): void {
		$document = TestElements::fixture( 'minimal' );
		unset( $document['nodes']['root']['classes'], $document['nodes']['n_title1']['classes'] );
		$document['nodes']['n_hero01']['classes'] = array( '41' );

		$loaded = ( new DocumentMigrator() )->migrate( $document );

		$this->assertSame( array(), $loaded['nodes']['root']['classes'] );
		$this->assertSame( array(), $loaded['nodes']['n_title1']['classes'] );
		$this->assertSame( array( '41' ), $loaded['nodes']['n_hero01']['classes'], 'Existing classes are kept' );
		$this->assertSame( DocumentMigrator::CURRENT_VERSION, $loaded['schemaVersion'], 'No version bump' );
		$this->assertSame( array(), $this->validator->validate( $loaded ) );
	}

	public function testMinimalExampleHasNoErrors(): void {
		$this->assertSame( array(), $this->validator->validate( TestElements::fixture( 'minimal' ) ) );
	}

	public function testEmptyDocumentHasNoErrors(): void {
		$this->assertSame( array(), $this->validator->validate( Document::emptyDocument() ) );
	}

	/**
	 * @param string[] $expectedPaths
	 */
	#[DataProvider( 'invalidFixtures' )]
	public function testInvalidFixtureProducesExpectedErrorPaths( string $fixture, array $expectedPaths ): void {
		$errors = $this->validator->validate( TestElements::fixture( $fixture ) );
		$paths  = array_column( $errors, 'path' );

		sort( $paths );
		sort( $expectedPaths );

		$this->assertSame( $expectedPaths, $paths, json_encode( $errors, JSON_PRETTY_PRINT ) );
	}

	public function testEveryInvalidFixtureIsCovered(): void {
		$files = glob( dirname( __DIR__, 2 ) . '/fixtures/documents/invalid-*.json' );
		$names = array_map(
			function ( $file ) {
				return basename( $file, '.json' );
			},
			$files
		);

		$covered = array_keys( self::invalidFixtures() );

		sort( $names );
		sort( $covered );

		$this->assertSame( $names, $covered );
	}

	/**
	 * @return array<string, array{0: string, 1: string[]}>
	 */
	public static function invalidFixtures(): array {
		return array(
			'invalid-root-missing'      => array( 'invalid-root-missing', array( 'rootId' ) ),
			'invalid-root-type'         => array( 'invalid-root-type', array( 'nodes.root.type' ) ),
			'invalid-root-parent'       => array( 'invalid-root-parent', array( 'nodes.root.parent' ) ),
			'invalid-id-mismatch'       => array( 'invalid-id-mismatch', array( 'nodes.n_title1.id' ) ),
			'invalid-missing-child'     => array( 'invalid-missing-child', array( 'nodes.n_hero01.children.1' ) ),
			'invalid-child-backref'     => array( 'invalid-child-backref', array( 'nodes.n_title1.parent' ) ),
			'invalid-multiple-parents'  => array( 'invalid-multiple-parents', array( 'nodes.n_title1' ) ),
			'invalid-cycle'             => array( 'invalid-cycle', array( 'nodes.n_loopa1.parent', 'nodes.n_loopb1.parent' ) ),
			'invalid-orphan'            => array( 'invalid-orphan', array( 'nodes.n_orphan1' ) ),
			'invalid-unregistered-type' => array( 'invalid-unregistered-type', array( 'nodes.n_title1.type' ) ),
			'invalid-disallowed-child'  => array( 'invalid-disallowed-child', array( 'nodes.n_title1.children.0' ) ),
			'invalid-breakpoint-ref'    => array( 'invalid-breakpoint-ref', array( 'nodes.n_title1.styles.wide' ) ),
			'invalid-binding-key'       => array( 'invalid-binding-key', array( 'nodes.n_title1.bindings.subtitle' ) ),
			'invalid-visibility-breakpoint' => array( 'invalid-visibility-breakpoint', array( 'nodes.n_title1.visibility.wide' ) ),
			'invalid-class-duplicate'   => array( 'invalid-class-duplicate', array( 'nodes.n_title1.classes[1]' ) ),
			'invalid-class-non-numeric' => array( 'invalid-class-non-numeric', array( 'nodes.n_title1.classes[1]' ) ),
			'invalid-class-unknown'     => array( 'invalid-class-unknown', array( 'nodes.n_title1.classes[1]' ) ),
			'invalid-class-on-root'     => array( 'invalid-class-on-root', array( 'nodes.root.classes[0]' ) ),
		);
	}
}
