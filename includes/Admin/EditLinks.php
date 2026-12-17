<?php

namespace Cobalt\Admin;

use Cobalt\AdminPage;
use Cobalt\Document\BuilderMode;
use WP_Admin_Bar;
use WP_Post;

/**
 * "Edit with Cobalt" wherever a page can be edited: the pages list row actions, the admin bar on
 * the front end, the block editor's summary panel and the classic editor (below the title).
 */
class EditLinks {

	public function register(): void {
		add_filter( 'page_row_actions', array( $this, 'row_action' ), 10, 2 );
		add_filter( 'post_row_actions', array( $this, 'row_action' ), 10, 2 );
		add_action( 'admin_bar_menu', array( $this, 'admin_bar' ), 80 );
		add_action( 'enqueue_block_editor_assets', array( $this, 'block_editor_button' ) );
		add_action( 'edit_form_after_title', array( $this, 'classic_editor_button' ) );
	}

	public static function editor_url( int $postId ): string {
		return admin_url( 'admin.php?page=' . AdminPage::SLUG . '&post=' . $postId );
	}

	/** Whether the current user can edit this post with Cobalt. */
	public static function can_edit( $post ): bool {
		$post = get_post( $post );
		return $post instanceof WP_Post && BuilderMode::supports( $post ) && current_user_can( 'edit_post', $post->ID );
	}

	/**
	 * @param array<string, string> $actions
	 * @param WP_Post               $post
	 * @return array<string, string>
	 */
	public function row_action( $actions, $post ) {
		if ( 'trash' !== $post->post_status && self::can_edit( $post ) ) {
			$actions['edit_with_cobalt'] = sprintf( '<a href="%s">%s</a>', esc_url( self::editor_url( $post->ID ) ), esc_html__( 'Edit with Cobalt', 'cobalt' ) );
		}
		return $actions;
	}

	public function admin_bar( WP_Admin_Bar $bar ): void {
		if ( is_admin() || ! is_singular() ) {
			return;
		}
		$id = (int) get_queried_object_id();
		if ( self::can_edit( $id ) ) {
			$bar->add_node(
				array(
					'id'    => 'cobalt-edit',
					'title' => __( 'Edit with Cobalt', 'cobalt' ),
					'href'  => self::editor_url( $id ),
				)
			);
		}
	}

	/** A button in the block editor's post summary panel. */
	public function block_editor_button(): void {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || ! in_array( $screen->post_type, BuilderMode::postTypes(), true ) ) {
			return;
		}

		wp_register_script( 'cobalt-block-editor', false, array( 'wp-plugins', 'wp-element', 'wp-components', 'wp-data', 'wp-editor' ), COBALT_VERSION, true );
		wp_enqueue_script( 'cobalt-block-editor' );
		wp_add_inline_script(
			'cobalt-block-editor',
			sprintf(
				'(function (wp, editorUrl, label) {
					var el = wp.element.createElement;
					var Slot = (wp.editor && wp.editor.PluginPostStatusInfo) || (wp.editPost && wp.editPost.PluginPostStatusInfo);
					if (!Slot) return;
					wp.plugins.registerPlugin("cobalt-edit", {
						render: function () {
							var id = wp.data.useSelect(function (select) { return select("core/editor").getCurrentPostId(); }, []);
							return el(Slot, null, el(wp.components.Button, { variant: "primary", href: editorUrl + id, __next40pxDefaultSize: true }, label));
						}
					});
				})(window.wp, %s, %s);',
				wp_json_encode( admin_url( 'admin.php?page=' . AdminPage::SLUG . '&post=' ) ),
				wp_json_encode( __( 'Edit with Cobalt', 'cobalt' ) )
			)
		);
	}

	/**
	 * @param WP_Post $post
	 */
	public function classic_editor_button( $post ): void {
		if ( ! self::can_edit( $post ) ) {
			return;
		}
		printf(
			'<p><a class="button button-primary button-large" href="%s">%s</a></p>',
			esc_url( self::editor_url( $post->ID ) ),
			esc_html__( 'Edit with Cobalt', 'cobalt' )
		);
	}
}
