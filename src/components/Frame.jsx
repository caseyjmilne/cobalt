import { useState } from 'react';
import { createPortal } from 'react-dom';

const SRC_DOC = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';

// Artboard height until frames size themselves to their content.
const FRAME_HEIGHT = 900;

export default function Frame({ breakpoint, head, children }) {
  const [doc, setDoc] = useState(null);

  return (
    <div className="cobalt-frame" id={`cobalt-frame-${breakpoint.id}`}>
      <div className="cobalt-frame__label">
        {breakpoint.label} <span>{breakpoint.width}px</span>
      </div>
      <iframe
        title={breakpoint.label}
        srcDoc={SRC_DOC}
        width={breakpoint.width}
        height={FRAME_HEIGHT}
        onLoad={(e) => setDoc(e.currentTarget.contentDocument)}
      />
      {doc && head && createPortal(head, doc.head)}
      {doc && createPortal(children, doc.body)}
    </div>
  );
}
