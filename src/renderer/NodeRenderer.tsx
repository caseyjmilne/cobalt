import { createElement } from 'react';
import { useDocumentStore, selectNode } from '../document/store';
import { getElement } from '../elements/registry';
import type { NodeId } from '../document/types';
import { classAttribute } from './classCss';

export default function NodeRenderer({ id }: { id: NodeId }) {
  const node = useDocumentStore(selectNode(id));
  // Its own class, then its global classes' names (drafts: renames show at once).
  const className = useDocumentStore((state) => classAttribute(id, state.document.nodes[id]?.classes, state.classes));

  if (!node || node.flags.hidden) {
    return null;
  }

  const element = getElement(node.type);
  if (!element) {
    console.warn(`[cobalt] No element registered for type "${node.type}" (node ${id}).`);
    return null;
  }

  const Render = element.render;

  return (
    <Render node={node} props={{ ...element.defaultProps, ...node.props }} attributes={{ className, 'data-co-id': id, 'data-co-type': node.type, ...(node.htmlId && { id: node.htmlId }) }} h={createElement}>
      {node.children.length > 0
        ? node.children.map((childId) => <NodeRenderer key={childId} id={childId} />)
        : undefined}
    </Render>
  );
}
