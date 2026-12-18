import { useEffect } from 'react';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import type { BreakpointId } from '../document/types';
import { useRectStore, type NodeRects } from './rectStore';

/**
 * Keeps the rect cache for one artboard up to date: measures every [data-co-id] element in the
 * iframe document, and measures again when any of them resizes (ResizeObserver) or the document
 * store changes (nodes added, removed or moved without changing size).
 */
export function useNodeRects(frameDocument: Document | null, breakpointId: BreakpointId): void {
  useEffect(() => {
    const view = frameDocument?.defaultView;
    if (!frameDocument || !view) {
      return;
    }

    const setRects = useRectStore.getState().setRects;
    let frame = 0;

    const measure = () => {
      frame = 0;
      const rects: NodeRects = {};
      for (const element of frameDocument.querySelectorAll<HTMLElement>('[data-co-id]')) {
        const box = element.getBoundingClientRect();
        const style = view.getComputedStyle(element);
        const left = parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        const top = parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
        const right = parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight);
        const bottom = parseFloat(style.borderBottomWidth) + parseFloat(style.paddingBottom);
        const x = box.left + view.scrollX;
        const y = box.top + view.scrollY;

        rects[element.dataset.coId!] = {
          x,
          y,
          width: box.width,
          height: box.height,
          content: {
            x: x + left,
            y: y + top,
            width: Math.max(0, box.width - left - right),
            height: Math.max(0, box.height - top - bottom),
          },
        };
      }
      setRects(breakpointId, rects);
    };

    const schedule = () => {
      if (!frame) {
        frame = view.requestAnimationFrame(measure);
      }
    };

    const observer = new view.ResizeObserver(schedule);
    const observeAll = () => {
      observer.disconnect();
      observer.observe(frameDocument.documentElement);
      frameDocument.querySelectorAll('[data-co-id]').forEach((element) => observer.observe(element));
      schedule();
    };

    // React commits store changes before the next frame, so re-scan after it.
    const unsubscribe = useDocumentStore.subscribe(() => view.requestAnimationFrame(observeAll));
    // A drag preview moves a node without resizing it, which ResizeObserver does not report.
    const unsubscribeDrag = useDragStore.subscribe((state, previous) => {
      if (state.session?.preview !== previous.session?.preview) view.requestAnimationFrame(schedule);
    });
    observeAll();

    return () => {
      unsubscribe();
      unsubscribeDrag();
      observer.disconnect();
      if (frame) {
        view.cancelAnimationFrame(frame);
      }
    };
  }, [frameDocument, breakpointId]);
}
