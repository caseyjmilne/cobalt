import type { Document, Node } from './types';

/**
 * After a class batch saves, classes created in the editor get their real ids: the server's
 * idMap ({ tmp_a1: 31 }) is applied everywhere a temporary id was used.
 *
 * Nodes store class ids as strings (node.classes: string[]).
 */

type IdMap = Record<string, number>;

type WithClasses = Node & { classes?: string[] };

/** The document with temporary class ids replaced in every node.classes; unchanged nodes (and the document, if none changed) are kept as they are. */
export function replaceTempClassIds(document: Document, idMap: IdMap): Document {
  if (Object.keys(idMap).length === 0) return document;

  let nodes: Document['nodes'] | null = null;
  for (const [id, node] of Object.entries(document.nodes) as Array<[string, WithClasses]>) {
    const classes = node.classes;
    if (!classes?.some((classId) => classId in idMap)) continue;
    nodes ??= { ...document.nodes };
    nodes[id] = { ...node, classes: classes.map((classId) => (classId in idMap ? String(idMap[classId]) : classId)) } as Node;
  }

  return nodes ? { ...document, nodes } : document;
}

/** A class list with temporary ids replaced; unchanged items are kept as they are. */
export function replaceTempIdsInList<T extends { id: number | string }>(items: T[], idMap: IdMap): T[] {
  let changed = false;
  const next = items.map((item) => {
    const saved = idMap[String(item.id)];
    if (saved === undefined) return item;
    changed = true;
    return { ...item, id: saved };
  });
  return changed ? next : items;
}
