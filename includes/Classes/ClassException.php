<?php

namespace Cobalt\Classes;

use RuntimeException;

/**
 * A class operation that was refused (invalid or duplicate name, unknown class). The path names
 * the input at fault, as in validation errors: "name", "id".
 */
class ClassException extends RuntimeException {

	/** @var string */
	private $path;

	public function __construct( string $path, string $message ) {
		parent::__construct( $message );
		$this->path = $path;
	}

	public function path(): string {
		return $this->path;
	}

	/** @return array{path: string, message: string} */
	public function toError(): array {
		return array(
			'path'    => $this->path,
			'message' => $this->getMessage(),
		);
	}
}
