<?php

namespace Cobalt\Tests\Support;

use WP_Error;
use WP_REST_Request;
use WP_REST_Response;

/**
 * Dispatches a request to routes registered with the register_rest_route() stub, the way the
 * WordPress REST server does: permission_callback first (a WP_Error's status, or 403 for false),
 * then the callback. The response body goes through JSON as it would over HTTP.
 */
final class RestDispatcher {

	/**
	 * @return array{status: int, body: mixed}
	 */
	public static function dispatch( string $method, string $route, ?array $body = null ): array {
		$handlers = $GLOBALS['cobalt_test_routes'][ $route ] ?? null;
		if ( null === $handlers ) {
			return array( 'status' => 404, 'body' => null );
		}

		foreach ( $handlers as $handler ) {
			if ( $handler['methods'] !== $method ) {
				continue;
			}

			$request = new WP_REST_Request( $method, $route );
			if ( null !== $body ) {
				$request->set_body( json_encode( $body ) );
			}

			$allowed = call_user_func( $handler['permission_callback'], $request );
			if ( $allowed instanceof WP_Error ) {
				return array( 'status' => (int) ( $allowed->get_error_data()['status'] ?? 403 ), 'body' => array( 'code' => $allowed->code ) );
			}
			if ( true !== $allowed ) {
				return array( 'status' => 403, 'body' => array( 'code' => 'rest_forbidden' ) );
			}

			$response = call_user_func( $handler['callback'], $request );
			$status   = $response instanceof WP_REST_Response ? $response->get_status() : 200;
			$data     = $response instanceof WP_REST_Response ? $response->get_data() : $response;

			return array( 'status' => $status, 'body' => json_decode( wp_json_encode( $data ), true ) );
		}

		return array( 'status' => 405, 'body' => null );
	}
}
