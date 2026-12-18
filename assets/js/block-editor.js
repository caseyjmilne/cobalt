/**
 * "Edit with Cobalt" in the block editor's header toolbar. The header has no slot for plugins,
 * so the button is added to the toolbar's DOM and put back whenever the editor re-renders it.
 * Unsaved changes (or a new page) are saved first, so the editor opens on a page that exists.
 */
(function (wp, config) {
	if (!wp || !wp.data || !config) return;

	var BUTTON_ID = 'cobalt-edit-button';
	// The document tools toolbar (inserter, undo, redo, list view); page builders' switch buttons
	// go at its end, after the tools group.
	var TOOLBAR = '.editor-document-tools, .edit-post-header-toolbar';
	var TOOLS = '.editor-document-tools__left, .edit-post-header-toolbar__left';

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

	function createButton() {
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
		return button;
	}

	/** Puts the button right after the tools group, adding it or moving it back if the editor re-rendered. */
	function ensureButton() {
		var toolbar = document.querySelector(TOOLBAR);
		if (!toolbar) return;
		var button = document.getElementById(BUTTON_ID) || createButton();
		var tools = toolbar.querySelector(TOOLS);

		if (tools && tools.parentNode === toolbar) {
			if (tools.nextElementSibling !== button) tools.after(button);
		} else if (button.parentNode !== toolbar) {
			toolbar.appendChild(button);
		}
	}

	wp.domReady(function () {
		ensureButton();
		// The toolbar mounts after domReady and re-mounts when the layout changes.
		new MutationObserver(ensureButton).observe(document.body, { childList: true, subtree: true });
	});
})(window.wp, window.cobaltBlockEditor);
