<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\DocumentMigrator;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class DocumentMigratorTest extends TestCase {

	public function testCurrentVersionIsReturnedUnchanged(): void {
		$document = TestElements::fixture( 'minimal' );

		$migrator = new DocumentMigrator();

		$this->assertFalse( $migrator->needsMigration( $document ) );
		$this->assertSame( $document, $migrator->migrate( $document ) );
	}

	public function testMigrationsRunInOrderAndBumpTheVersion(): void {
		$migrator = new DocumentMigrator(
			array(
				1 => function ( array $document ): array {
					$document['steps'][] = '1_to_2';
					return $document;
				},
				2 => function ( array $document ): array {
					$document['steps'][] = '2_to_3';
					return $document;
				},
			),
			3
		);

		$migrated = $migrator->migrate( array( 'schemaVersion' => 1 ) );

		$this->assertSame( 3, $migrated['schemaVersion'] );
		$this->assertSame( array( '1_to_2', '2_to_3' ), $migrated['steps'] );
	}

	public function testMissingMigrationStepThrows(): void {
		$this->expectException( RuntimeException::class );

		( new DocumentMigrator( array(), 2 ) )->migrate( array( 'schemaVersion' => 1 ) );
	}
}
