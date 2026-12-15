import { useState } from 'react';
import { createPortal } from 'react-dom';

const SRC_DOC = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';

export default function Frame({ breakpoint, children }) {
  const [body, setBody] = useState(null);

  return (
    <div className="cobalt-frame" id={`cobalt-frame-${breakpoint.id}`}>
      <div className="cobalt-frame__label">
        {breakpoint.label} <span>{breakpoint.width}px</span>
      </div>
      <iframe
        title={breakpoint.label}
        srcDoc={SRC_DOC}
        width={breakpoint.width}
        height={breakpoint.height}
        onLoad={(e) => setBody(e.currentTarget.contentDocument.body)}
      />
      {body && createPortal(children, body)}
    </div>
  );
}
