<?php

namespace Cobalt\Tests\Unit\Fonts;

use Cobalt\Fonts\FontCache;
use PHPUnit\Framework\TestCase;

class FontCacheTest extends TestCase {

	const GOOGLE = 'https://fonts.googleapis.com/css2?family=Lobster&display=swap';
	const FILE   = 'https://fonts.gstatic.com/s/lobster/v30/abc.woff2';

	/** @var string */
	private $dir;

	/** @var string[] URLs fetched */
	private $fetched = array();

	/** @var array<string, string|null> URL => body */
	private $responses = array();

	/** @var int */
	private $now = 1000000;

	protected function setUp(): void {
		$this->dir       = sys_get_temp_dir() . '/cobalt-fonts-test-' . uniqid();
		$this->responses = array(
			self::GOOGLE => "@font-face {\n  font-family: 'Lobster';\n  src: url(" . self::FILE . ") format('woff2');\n}\n",
			self::FILE   => 'WOFF2-BYTES',
		);
	}

	protected function tearDown(): void {
		exec( 'rm -rf ' . escapeshellarg( $this->dir ) );
	}

	private function cache(): FontCache {
		return new FontCache(
			$this->dir,
			'https://site.test/wp-content/uploads/cobalt-fonts/',
			function ( string $url ): ?string {
				$this->fetched[] = $url;
				return $this->responses[ $url ] ?? null;
			},
			fn(): int => $this->now
		);
	}

	public function testDownloadsTheStylesheetAndItsFontsOnceAndPointsAtTheCopies(): void {
		$url = $this->cache()->localUrl( self::GOOGLE );

		$name = md5( self::GOOGLE );
		$this->assertSame( "https://site.test/wp-content/uploads/cobalt-fonts/$name.css", $url );
		$css = file_get_contents( "{$this->dir}/$name.css" );
		$this->assertStringContainsString( 'src: url(files/' . md5( self::FILE ) . ".woff2) format('woff2');", $css );
		$this->assertStringNotContainsString( 'url(https://', $css, 'Visitors never contact Google' );
		$this->assertSame( 'WOFF2-BYTES', file_get_contents( "{$this->dir}/files/" . md5( self::FILE ) . '.woff2' ) );

		$this->assertSame( $url, $this->cache()->localUrl( self::GOOGLE ) );
		$this->assertSame( array( self::GOOGLE, self::FILE ), $this->fetched, 'Downloaded once' );
	}

	public function testAFailedDownloadIsRetriedAnHourLaterAndNeverFallsBackToGoogle(): void {
		$this->responses[ self::FILE ] = null;
		$this->assertNull( $this->cache()->localUrl( self::GOOGLE ) );
		$this->assertFileDoesNotExist( "{$this->dir}/" . md5( self::GOOGLE ) . '.css' );

		$this->responses[ self::FILE ] = 'WOFF2-BYTES';
		$this->fetched                 = array();
		$this->assertNull( $this->cache()->localUrl( self::GOOGLE ), 'Not before an hour' );
		$this->assertSame( array(), $this->fetched );

		$this->now += 3600;
		$this->assertNotNull( $this->cache()->localUrl( self::GOOGLE ) );
	}

	public function testOnlyGoogleStylesheetsAndGoogleFontFilesAreDownloaded(): void {
		$this->assertNull( $this->cache()->localUrl( 'https://evil.test/css2?family=Lobster' ) );
		$this->responses[ self::GOOGLE ] = '@font-face { src: url(https://evil.test/x.woff2); }';
		$this->assertNull( $this->cache()->localUrl( self::GOOGLE ) );
		$this->assertNotContains( 'https://evil.test/x.woff2', $this->fetched );
	}
}
