<?php

namespace Cobalt\Tests\Unit\Frontend;

use Cobalt\Frontend\CanvasStyles;
use PHPUnit\Framework\TestCase;

class CanvasStylesTest extends TestCase {

	protected function setUp(): void {
		$_GET = array();
		cobalt_test_set_caps( array( 'manage_options' ) );
		$GLOBALS['cobalt_test_wp_head'] = "<link rel='stylesheet' id='theme-css' href='http://site.test/style.css' />\n<style id='global-styles-inline-css'>body{font-family:Manrope}</style>";
	}

	protected function tearDown(): void {
		$_GET = array();
	}

	public function testUrlAsksTheFrontEndForTheStylesPage(): void {
		$this->assertSame( 'http://site.test/?cobalt_canvas_styles=1', CanvasStyles::url() );
	}

	public function testOnlyAnAdminRequestingItGetsTheStylesPage(): void {
		$styles = new CanvasStyles();
		$this->assertFalse( $styles->is_request() );

		$_GET['cobalt_canvas_styles'] = '1';
		$this->assertTrue( $styles->is_request() );

		cobalt_test_set_caps( array( 'edit_posts' ) );
		$this->assertFalse( $styles->is_request() );
	}

	public function testTurnsOffTheAdminBarOnlyForTheStylesPage(): void {
		$styles = new CanvasStyles();
		$this->assertTrue( $styles->filter_admin_bar( true ) );

		$_GET['cobalt_canvas_styles'] = '1';
		$this->assertFalse( $styles->filter_admin_bar( true ) );
	}

	public function testRendersTheThemeHeadAndBodyClassesWithoutContent(): void {
		$html = ( new CanvasStyles() )->render();

		$this->assertStringContainsString( "<link rel='stylesheet' id='theme-css' href='http://site.test/style.css' />", $html );
		$this->assertStringContainsString( "<style id='global-styles-inline-css'>body{font-family:Manrope}</style>", $html );
		$this->assertStringContainsString( '<body class="home blog cobalt-canvas-styles"></body>', $html );
		$this->assertStringContainsString( '<meta name="robots" content="noindex">', $html );
	}
}
