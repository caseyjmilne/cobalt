/**
 * "Edit with Cobalt" in the block editor's header toolbar. The header has no slot for plugins,
 * so the button is added to the toolbar's DOM and put back whenever the editor re-renders it.
 * Unsaved changes (or a new page) are saved first, so the editor opens on a page that exists.
 */
(function (wp, config) {
	if (!wp || !wp.data || !config) return;

	var BUTTON_ID = 'cobalt-edit-button';
	var TOOLBARS = '.editor-header__toolbar, .edit-post-header-toolbar';

	function editor() {
		return wp.data.select('core/editor');
	}

	function open() {
		var id = editor().getCurrentPostId();
		var go = function () {
			window.location.href = config.editorUrl + editor().getCurrentPostId();
		};
		if (!id) return;
		if (editor().isEditedPostDirty() || editor().isEditedPostNew()) {
			wp.data.dispatch('core/editor').savePost().then(go);
			return;
		}
		go();
	}

	function ensureButton() {
		if (document.getElementById(BUTTON_ID)) return;
		var toolbar = document.querySelector(TOOLBARS);
		if (!toolbar) return;

		var button = document.createElement('button');
		button.id = BUTTON_ID;
		button.type = 'button';
		button.className = 'components-button is-primary is-compact cobalt-edit-button';
		button.textContent = config.label;
		button.addEventListener('click', function () {
			button.disabled = true;
			button.textContent = config.savingLabel;
			open();
		});
		toolbar.appendChild(button);
	}

	wp.domReady(function () {
		ensureButton();
		// The toolbar mounts after domReady and re-mounts when the layout changes.
		new MutationObserver(ensureButton).observe(document.body, { childList: true, subtree: true });
	});
})(window.wp, window.cobaltBlockEditor);
