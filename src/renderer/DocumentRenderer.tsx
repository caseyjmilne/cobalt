import { useDocumentStore, selectRootId } from '../document/store';
import NodeRenderer from './NodeRenderer';

export default function DocumentRenderer() {
  const rootId = useDocumentStore(selectRootId);
  return <NodeRenderer id={rootId} />;
}
