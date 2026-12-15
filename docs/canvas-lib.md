# Canvas library: react-zoom-pan-pinch

Installed: **react-zoom-pan-pinch 4.4.0** (MIT). Inspected from `node_modules/react-zoom-pan-pinch/dist/index.d.ts` and `dist/index.esm.js`.

It is a **pan/zoom viewport only**. It has no concept of selectable or draggable items: selection, item drag, hit-testing and overlays are ours to build.

## Structure

```jsx
<TransformWrapper {...options}>          // state + gesture handling
  <TransformComponent>                   // wrapper div (overflow hidden) > content div (transformed)
    ...artboards...
  </TransformComponent>
  <Controls />                           // anything outside TransformComponent is not transformed
</TransformWrapper>
```

- The wrapper (`.transform-component-module_wrapper__…`) clips. The content div gets `transform: translate(positionX px, positionY px) scale(scale)` with `transform-origin: 0 0`.
- State is `{ scale, positionX, positionY }`, in wrapper pixels.
- The library injects its own stylesheet. The content div defaults to `display: flex; flex-wrap: wrap; width: fit-content`, which needs a more specific selector to override (we use `.cobalt-canvas .cobalt-canvas__content`).

## What it provides

| Area | Provided | API |
|---|---|---|
| **Pan** | Yes: mouse drag (left, middle or right button configurable), touch, trackpad two-finger, keyboard arrows (opt-in), with optional inertia | `panning`, `trackPadPanning`, `keyboard`, `velocityAnimation` props; `panBy(dx, dy)` |
| **Zoom** | Yes: wheel at cursor, pinch, double-click, keyboard +/- (opt-in), min/max scale | `wheel`, `pinch`, `doubleClick`, `minScale`, `maxScale`; `zoomIn`, `zoomOut`, `setTransform(x, y, scale)`, `zoomToPoint(scale, clientX, clientY)` |
| **Fit / focus** | Yes | `fitOnInit`, `fitToView({ mode })`, `centerView(scale)`, `zoomToElement(elOrId \| [..], options)`, `resetTransform()` |
| **Infinite canvas** | Yes | `limitToBounds={false}`; `<TransformComponent infinite>` draws a dot grid that follows the transform |
| **Selection** | **No** | — |
| **Item drag / resize** | **No.** It only pans. It ignores pan starts on `[draggable="true"]`, inputs and contenteditable, and on anything matching `excluded` class names | `panning.excluded`, `wheel.excluded`, `pinch.excluded`, … |
| **Coordinate transforms** | Yes, viewport ↔ content | `clientToContent(clientX, clientY)` → `{ x, y }` unscaled content px; `contentToClient(x, y)` → viewport px |
| **Transform state** | Yes | `useTransformComponent(({ state }) => …)` (re-renders), `useTransformEffect(cb)` (no re-render), `useTransformContext()` (instance), `ref` on `TransformWrapper` |
| **Events** | Yes | Props: `onInit`, `onTransform`, `onWheelStart/onWheel/onWheelStop`, `onPanningStart/onPanning/onPanningStop`, `onPinchStart/onPinch/onPinchStop`, `onZoomStart/onZoom/onZoomStop` |
| **Click vs pan** | Yes | `panning.suppressClickAfterPan` (default on) swallows the click after a pan of more than 5px |
| **Extras** | Yes | `<MiniMap>`, `<KeepScale>` (counter-scales its children, e.g. for handles), `<Virtualize>` (mounts children only when visible), `getTransformStyles` |

### Coordinate maths

From the source, with `rect` = the wrapper's `getBoundingClientRect()`:

```
content.x = (clientX - rect.left - positionX) / scale
client.x  = rect.left + positionX + content.x * scale
```

Content coordinates are the unscaled layout coordinates inside the content div, so an artboard's `offsetLeft`/`offsetTop` within the content div are already in content space.

## How it handles iframe content

- **It doesn't, specifically.** Its gesture listeners are on the wrapper (wheel, mousedown, touch) and the parent window (mousemove, mouseup). Events that happen **inside** an iframe go to the iframe's own document and never reach those listeners.
- So over an iframe with normal pointer events, **wheel zoom and drag-to-pan stop working**: the iframe swallows them.
- Two things in the source do refer to iframes:
  - `zoomToElement` resolves ids in the wrapper's own root, so it works when the library itself runs inside an iframe or portal window.
  - It detects a mouseup it missed (released over an iframe) via `event.buttons === 0` and ends the pan, so a pan never gets stuck.
- The iframe is scaled by the CSS transform like any element. Its own document keeps its unscaled layout (1440px stays 1440px inside), so media queries are unaffected by zoom.
- `getBoundingClientRect()` on an element **inside** the iframe returns coordinates in the iframe's viewport, unscaled. To place it on the canvas: add the iframe's position in content space, then apply the transform (`contentToClient`), or multiply by `scale` and add the iframe's own client rect.

### Implications for the builder

1. To keep pan/zoom working over artboards, either set `pointer-events: none` on iframes (what we do now) or forward the iframe's `wheel`/`pointerdown` events to the parent and drive the library ourselves (`zoomToPoint`, `panBy`).
2. Hover and selection inside the iframe need listeners **in the iframe document** (or hit-testing from the parent using the rect cache, if the iframe stays `pointer-events: none`).
3. Outlines can be drawn either inside the transformed content div (they scale with zoom; use `<KeepScale>` for constant-width handles) or in a parent overlay positioned with `contentToClient` and updated via `useTransformEffect`/`onTransform`.
