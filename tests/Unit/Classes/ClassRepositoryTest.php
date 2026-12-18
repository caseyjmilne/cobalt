<?php

namespace Cobalt\Tests\Unit\Classes;

use Cobalt\Classes\ClassException;
use Cobalt\Classes\ClassPostType;
use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Elements\DefaultElements;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ClassRepositoryTest extends TestCase {

	private ClassRepository $classes;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		$this->classes = new ClassRepository( new DocumentNormalizer( DefaultElements::registry(), TestElements::UPLOADS_URL ) );
	}

	private function previewMeta( int $id ): ?string {
		return $GLOBALS['cobalt_test_post_meta'][ $id ][ ClassRepository::PREVIEW_META_KEY ] ?? null;
	}

	private function publishedMeta( int $id ): ?string {
		return $GLOBALS['cobalt_test_post_meta'][ $id ][ ClassRepository::DATA_META_KEY ] ?? null;
	}

	public function testThePostTypeIsHiddenAndTitleOnly(): void {
		ClassPostType::registerPostType();
		$args = $GLOBALS['cobalt_test_post_types'][ ClassPostType::POST_TYPE ];

		$this->assertFalse( $args['public'] );
		$this->assertFalse( $args['show_ui'] );
		$this->assertFalse( $args['show_in_rest'] );
		$this->assertSame( array( 'title' ), $args['supports'] );
	}

	public function testCreateStoresOnePublishedPostTitledWithTheName(): void {
		$id   = $this->classes->create( 'button-primary' );
		$post = get_post( $id );

		$this->assertSame( ClassPostType::POST_TYPE, $post->post_type );
		$this->assertSame( 'publish', $post->post_status );
		$this->assertSame( 'button-primary', $post->post_title );
		$this->assertNull( $this->previewMeta( $id ) );
	}

	public function testCreateDropsALeadingDot(): void {
		$this->assertSame( 'card', get_post( $this->classes->create( '.card' ) )->post_title );
	}

	/**
	 * @return array<string, array{string}>
	 */
	public static function invalidNames(): array {
		return array(
			'empty'      => array( '' ),
			'only a dot' => array( '.' ),
			'uppercase'  => array( 'Button' ),
			'space'      => array( 'big button' ),
			'other'      => array( 'card:hover' ),
			'too long'   => array( str_repeat( 'a', 65 ) ),
		);
	}

	#[DataProvider( 'invalidNames' )]
	public function testCreateRefusesInvalidNames( string $name ): void {
		try {
			$this->classes->create( $name );
			$this->fail( 'Expected a ClassException' );
		} catch ( ClassException $exception ) {
			$this->assertSame( 'name', $exception->path() );
		}
		$this->assertSame( array(), $this->classes->all() );
	}

	public function testNamesAreUniqueSiteWide(): void {
		$this->classes->create( 'card' );

		$this->expectException( ClassException::class );
		$this->classes->create( '.card' );
	}

	public function testAllListsIdAndNameInCreationOrder(): void {
		$b = $this->classes->create( 'b' );
		$a = $this->classes->create( 'a' );
		$c = $this->classes->create( 'c' );

		$this->assertSame(
			array(
				array( 'id' => $b, 'name' => 'b', 'order' => 0 ),
				array( 'id' => $a, 'name' => 'a', 'order' => 1 ),
				array( 'id' => $c, 'name' => 'c', 'order' => 2 ),
			),
			$this->classes->all()
		);
	}

	public function testAllIgnoresOtherPostTypes(): void {
		cobalt_test_add_post( 5 );
		$id = $this->classes->create( 'card' );

		$this->assertSame( array( array( 'id' => $id, 'name' => 'card', 'order' => 0 ) ), $this->classes->all() );
	}

	public function testFindReturnsTheClassWithItsPreviewStyles(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'padding' => '24px' ) ) );

		$this->assertSame( array( 'id' => $id, 'name' => 'card', 'order' => 0, 'styles' => array( 'base' => array( 'padding' => '24px' ) ) ), $this->classes->find( $id ) );
		$this->assertSame( array(), $this->classes->find( $id, false )['styles'], 'Nothing is published yet' );
	}

	public function testFindReturnsNullForUnknownIdsAndOtherPostTypes(): void {
		cobalt_test_add_post( 5 );

		$this->assertNull( $this->classes->find( 999 ) );
		$this->assertNull( $this->classes->find( 5 ) );
	}

	public function testANewDraftStartsFromThePublishedStyles(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => '#111' ) ), false );

		$this->assertSame( array( 'base' => array( 'color' => '#111' ) ), $this->classes->find( $id )['styles'] );
	}

	public function testFindManyKeepsTheGivenOrderAndSkipsUnknownIds(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );

		$this->assertSame( array( 'b', 'a' ), array_column( $this->classes->findMany( array( $b, 999, $a, $b ) ), 'name' ) );
	}

	public function testNewClassesGoAfterTheLastPosition(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );
		$this->classes->setOrder( $a, 5 );

		$c = $this->classes->create( 'c' );

		$this->assertSame( array( $b, $a, $c ), array_column( $this->classes->all(), 'id' ) );
		$this->assertSame( 6, $this->classes->find( $c )['order'] );
	}

	public function testRenameChangesTheName(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->rename( $id, '.card-large' );

		$this->assertSame( 'card-large', $this->classes->find( $id )['name'] );
	}

	public function testRenameToItsOwnNameIsAllowed(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->rename( $id, 'card' );

		$this->assertSame( 'card', $this->classes->find( $id )['name'] );
	}

	public function testRenameRefusesATakenName(): void {
		$this->classes->create( 'card' );
		$id = $this->classes->create( 'panel' );

		$this->expectException( ClassException::class );
		$this->classes->rename( $id, 'card' );
	}

	public function testRenameRefusesUnknownClasses(): void {
		$this->expectException( ClassException::class );
		$this->classes->rename( 999, 'card' );
	}

	public function testUpdateStylesWritesThePreviewOnly(): void {
		$id     = $this->classes->create( 'card' );
		$styles = array(
			'base'   => array( 'padding' => '24px', 'backgroundColor' => '#fff' ),
			'mobile' => array( 'padding' => '12px' ),
			'states' => array( 'hover' => array( 'base' => array( 'backgroundColor' => '#eee' ) ) ),
		);

		$this->assertSame( array(), $this->classes->updateStyles( $id, $styles ) );
		$this->assertSame( $styles, json_decode( $this->previewMeta( $id ), true ) );
		$this->assertNull( $this->publishedMeta( $id ) );
	}

	public function testUpdateStylesCanWriteThePublishedStyles(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ), false );

		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), json_decode( $this->publishedMeta( $id ), true ) );
		$this->assertNull( $this->previewMeta( $id ) );
	}

	public function testUpdateStylesUsesTheStyleAllowlistAndSanitizer(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles(
			$id,
			array(
				'base'   => array(
					'color'           => 'red',
					'notAProperty'    => '1px',
					'backgroundColor' => 'red; position: fixed',
					'backgroundImage' => 'url("https://evil.test/x.png")',
				),
				'states' => array( 'hover' => array( 'base' => array( 'width' => 'expression(alert(1))', 'opacity' => '0.5' ) ) ),
			)
		);

		$this->assertSame(
			array(
				'base'   => array( 'color' => 'red' ),
				'states' => array( 'hover' => array( 'base' => array( 'opacity' => '0.5' ) ) ),
			),
			$this->classes->find( $id )['styles']
		);
	}

	public function testUpdateStylesKeepsAttachmentUrlsAndBackslashes(): void {
		$id    = $this->classes->create( 'hero' );
		$value = 'url("' . TestElements::UPLOADS_URL . '/2026/12/hero.jpg")';
		$this->classes->updateStyles( $id, array( 'base' => array( 'backgroundImage' => $value, 'fontFamily' => '"A\\\\B", serif' ) ) );

		$this->assertSame( array( 'backgroundImage' => $value, 'fontFamily' => '"A\\\\B", serif' ), $this->classes->find( $id )['styles']['base'] );
	}

	public function testUpdateStylesRefusesUnknownBreakpointsAndStates(): void {
		$id = $this->classes->create( 'card' );

		$errors = $this->classes->updateStyles(
			$id,
			array(
				'watch'  => array( 'color' => 'red' ),
				'states' => array( 'visited' => array( 'base' => array() ) ),
			)
		);

		$this->assertSame( array( 'styles.watch', 'styles.states.visited' ), array_column( $errors, 'path' ) );
		$this->assertNull( $this->previewMeta( $id ), 'Nothing is written' );
	}

	public function testUpdateStylesRefusesUnknownClasses(): void {
		$this->expectException( ClassException::class );
		$this->classes->updateStyles( 999, array() );
	}

	public function testPublishCopiesThePreviewToThePublishedStyles(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );
		$this->classes->updateStyles( $a, array( 'base' => array( 'color' => 'red' ) ) );
		$this->classes->updateStyles( $b, array( 'base' => array( 'color' => 'blue' ) ) );

		$this->assertSame( array( $a ), $this->classes->publish( array( $a, 999 ) ) );

		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), $this->classes->find( $a, false )['styles'] );
		$this->assertSame( array(), $this->classes->find( $b, false )['styles'], 'Only the classes named are published' );
	}

	public function testPublishWithoutADraftKeepsThePublishedStyles(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ), false );

		$this->classes->publish( array( $id ) );

		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), $this->classes->find( $id, false )['styles'] );
	}

	public function testLaterDraftEditsDoNotChangeThePublishedStyles(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ) );
		$this->classes->publish( array( $id ) );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'green' ) ) );

		$this->assertSame( 'red', $this->classes->find( $id, false )['styles']['base']['color'] );
		$this->assertSame( 'green', $this->classes->find( $id )['styles']['base']['color'] );
	}

	public function testDeleteRemovesThePostAndItsMeta(): void {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ) );

		$this->classes->delete( $id );

		$this->assertNull( $this->classes->find( $id ) );
		$this->assertSame( array(), $this->classes->all() );
		$this->assertNull( $this->previewMeta( $id ) );
	}

	public function testDeleteRefusesOtherPostTypes(): void {
		cobalt_test_add_post( 5 );

		$this->expectException( ClassException::class );
		try {
			$this->classes->delete( 5 );
		} finally {
			$this->assertNotNull( get_post( 5 ) );
		}
	}

	public function testUsageListsTheDocumentsUsingTheClass(): void {
		$id = $this->classes->create( 'card' );
		$this->assertSame( array(), $this->classes->usage( $id ) );

		( new ClassUsageIndex() )->sync( 5, array( 'nodes' => array( 'n_aaaaaa' => array( 'classes' => array( $id ) ) ) ) );

		$this->assertSame( array( 5 ), $this->classes->usage( $id ) );
		$this->assertSame( array(), $this->classes->usage( 999 ) );
	}
}
