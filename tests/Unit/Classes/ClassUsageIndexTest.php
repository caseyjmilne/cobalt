<?php

namespace Cobalt\Tests\Unit\Classes;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class ClassUsageIndexTest extends TestCase {

	private const PAGE_ID = 5;

	private ClassRepository $classes;

	private int $card;

	private int $button;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		cobalt_test_add_post( self::PAGE_ID );
		cobalt_test_add_post( 6 );

		$this->classes = new ClassRepository( new DocumentNormalizer( DefaultElements::registry() ) );
		$this->card    = $this->classes->create( 'card' );
		$this->button  = $this->classes->create( 'button' );
	}

	/** The minimal fixture with these classes on its hero and title nodes (stored as strings). */
	private static function documentWith( array $heroClasses, array $titleClasses = array() ): array {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['classes'] = array_map( 'strval', $heroClasses );
		$document['nodes']['n_title1']['classes'] = array_map( 'strval', $titleClasses );
		return $document;
	}

	private static function repository( $storage ): DocumentRepository {
		$registry = DefaultElements::registry();
		return new DocumentRepository( $storage, new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry ), new ClassUsageIndex() );
	}

	public function testClassIdsInCollectsEveryNodesClassesOnce(): void {
		$this->assertSame( array( 3, 1, 2 ), ClassUsageIndex::classIdsIn( self::documentWith( array( 3, 1 ), array( 1, 2 ) ) ) );
		$this->assertSame( array( 3, 1 ), ClassUsageIndex::classIdsIn( array( 'nodes' => array( 'n_aaaaaa' => array( 'classes' => array( 3, '1' ) ) ) ) ), 'Ints and numeric strings' );
		$this->assertSame( array(), ClassUsageIndex::classIdsIn( TestElements::fixture( 'minimal' ) ) );
	}

	public function testSavingADocumentIndexesItsClassesBothWays(): void {
		self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) )->savePreview( self::documentWith( array( $this->card ), array( $this->button, $this->card ) ) );

		$this->assertSame( array( $this->card, $this->button ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
		$this->assertSame( array( $this->card, $this->button ), get_post_meta( self::PAGE_ID, ClassUsageIndex::DOCUMENT_META_KEY, true ) );
		$this->assertSame( array( self::PAGE_ID ), $this->classes->usage( $this->card ) );
		$this->assertSame( array( self::PAGE_ID ), $this->classes->usage( $this->button ) );
	}

	public function testRemovingAClassFromTheDocumentRemovesTheDocumentFromThatClass(): void {
		$repository = self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) );
		$repository->savePreview( self::documentWith( array( $this->card, $this->button ) ) );

		$repository->savePreview( self::documentWith( array( $this->button ) ) );

		$this->assertSame( array( $this->button ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
		$this->assertSame( array(), $this->classes->usage( $this->card ) );
		$this->assertSame( array( self::PAGE_ID ), $this->classes->usage( $this->button ) );
	}

	public function testEachDocumentIsListedOnceAndOthersAreKept(): void {
		self::repository( new PostMetaDocumentStorage( 6 ) )->savePreview( self::documentWith( array( $this->card ) ) );
		$repository = self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) );
		$repository->savePreview( self::documentWith( array( $this->card ) ) );
		$repository->savePreview( self::documentWith( array( $this->card ), array( $this->card, $this->button ) ) );

		$this->assertSame( array( 6, self::PAGE_ID ), $this->classes->usage( $this->card ) );
		$this->assertSame( array( self::PAGE_ID ), $this->classes->usage( $this->button ) );

		$repository->savePreview( self::documentWith( array() ) );
		$this->assertSame( array( 6 ), $this->classes->usage( $this->card ) );
	}

	public function testTheTestDocumentIsIndexedByItsOptionKey(): void {
		$repository = self::repository( new OptionDocumentStorage() );
		$repository->savePreview( self::documentWith( array( $this->card ) ) );

		$this->assertSame( array( OptionDocumentStorage::OPTION_KEY ), $this->classes->usage( $this->card ) );
		$this->assertSame( array( $this->card ), ClassUsageIndex::classesUsedBy( OptionDocumentStorage::OPTION_KEY ) );
		$this->assertFalse( $GLOBALS['cobalt_test_autoload'][ OptionDocumentStorage::OPTION_KEY . '_used_classes' ] );

		$repository->savePreview( self::documentWith( array() ) );
		$this->assertSame( array(), $this->classes->usage( $this->card ) );
	}

	public function testUnknownClassIdsAreNotIndexed(): void {
		cobalt_test_add_post( 7 );
		self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) )->savePreview( self::documentWith( array( 999, 7, $this->card ) ) );

		$this->assertSame( array( $this->card ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
		$this->assertArrayNotHasKey( ClassUsageIndex::CLASS_META_KEY, $GLOBALS['cobalt_test_post_meta'][7] ?? array() );
	}

	public function testADeletedClassDropsOutOfTheDocumentIndexOnTheNextSave(): void {
		$repository = self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) );
		$repository->savePreview( self::documentWith( array( $this->card, $this->button ) ) );
		$this->classes->delete( $this->card );

		$repository->savePreview( self::documentWith( array( $this->card, $this->button ) ) );

		$this->assertSame( array( $this->button ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
	}

	public function testAnInvalidDocumentLeavesTheIndexAlone(): void {
		$repository = self::repository( new PostMetaDocumentStorage( self::PAGE_ID ) );
		$repository->savePreview( self::documentWith( array( $this->card ) ) );

		$invalid           = self::documentWith( array( $this->button ) );
		$invalid['rootId'] = 'missing';
		$this->assertNotEmpty( $repository->savePreview( $invalid ) );

		$this->assertSame( array( $this->card ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
		$this->assertSame( array(), $this->classes->usage( $this->button ) );
	}

	public function testARepositoryWithoutTheIndexDoesNotTouchIt(): void {
		$registry = DefaultElements::registry();
		( new DocumentRepository( new PostMetaDocumentStorage( self::PAGE_ID ), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry ) ) )
			->savePreview( self::documentWith( array( $this->card ) ) );

		$this->assertSame( array(), $this->classes->usage( $this->card ) );
	}
}
