import { HTML_ID_PATTERN } from './mutations';
import { isSafeUrl } from '../elements/template';
import { getElement } from '../elements/registry';
import type { Document, ValidationError } from './types';

const ID_PATTERN = /^(root|n_[a-z0-9]{6,10})$/;

/**
 * The spec §10 invariants, mirroring the PHP DocumentValidator.
 * Returns errors as { path, message }; never throws.
 */
export function validateDocument(document: Document): ValidationError[] {
  const errors: ValidationError[] = [];
  const error = (path: string, message: string) => errors.push({ path, message });
  const { nodes, rootId } = document;
  const breakpointIds = new Set(document.breakpoints.map((breakpoint) => breakpoint.id));

  const root = nodes[rootId];
  if (!root) {
    error('rootId', 'must reference an existing node');
  } else {
    if (root.type !== 'root') error(`nodes.${rootId}.type`, 'the root node must have type "root"');
    if (root.parent !== null) error(`nodes.${rootId}.parent`, 'the root node must have a null parent');
  }

  const listedIn = new Map<string, string[]>();

  for (const [key, node] of Object.entries(nodes)) {
    // Class ids: unique numeric strings, none on the root. Whether they exist is checked on the server.
    if (!Array.isArray(node.classes)) {
      error(`nodes.${key}.classes`, 'must be an array of class ids');
    } else {
      const seen = new Set<string>();
      node.classes.forEach((classId, index) => {
        const path = `nodes.${key}.classes[${index}]`;
        if (key === rootId) error(path, 'the root node cannot have classes');
        else if (typeof classId !== 'string' || !/^[0-9]+$/.test(classId)) error(path, 'must be a class id (a numeric string)');
        else if (seen.has(classId)) error(path, `class "${classId}" is listed twice`);
        else seen.add(classId);
      });
    }

    if (node.id !== key) error(`nodes.${key}.id`, `must equal its key "${key}"`);
    else if (!ID_PATTERN.test(key)) error(`nodes.${key}.id`, 'must be n_ followed by 6-10 characters [a-z0-9]');

    node.children.forEach((childId, index) => {
      if (!nodes[childId]) error(`nodes.${key}.children.${index}`, `references missing node "${childId}"`);
      else if (childId === rootId) error(`nodes.${key}.children.${index}`, 'cannot list the root node');
      else listedIn.set(childId, [...(listedIn.get(childId) ?? []), key]);
    });
  }

  for (const [id, node] of Object.entries(nodes)) {
    if (id === rootId) continue;
    const parents = listedIn.get(id) ?? [];
    if (parents.length > 1) error(`nodes.${id}`, `is listed in the children of more than one node (${parents.join(', ')})`);
    else if (parents.length === 1 && node.parent !== parents[0]) error(`nodes.${id}.parent`, `must be "${parents[0]}"`);
    else if (node.parent === null || !nodes[node.parent]) error(`nodes.${id}.parent`, 'must reference an existing parent');
    else if (parents.length === 0) error(`nodes.${id}`, `is not listed in the children of its parent "${node.parent}"`);
  }

  // Reachability from the root also rules out cycles: a node in a cycle cannot be reached.
  if (root) {
    const reached = new Set([rootId]);
    const queue = [rootId];
    while (queue.length > 0) {
      for (const childId of nodes[queue.shift()!].children) {
        if (nodes[childId] && !reached.has(childId)) {
          reached.add(childId);
          queue.push(childId);
        }
      }
    }
    for (const id of Object.keys(nodes)) {
      if (!reached.has(id)) error(`nodes.${id}`, 'is not reachable from the root');
    }
  }

  const htmlIds = new Map<string, string>();
  for (const [id, node] of Object.entries(nodes)) {
    const element = getElement(node.type);
    if (!element) {
      error(`nodes.${id}.type`, `unknown element type "${node.type}"`);
      continue;
    }

    if (element.maxChildren !== null && node.children.length > element.maxChildren) {
      error(`nodes.${id}.children`, `"${node.type}" takes at most ${element.maxChildren} children`);
    }
    node.children.forEach((childId, index) => {
      const child = nodes[childId];
      const childElement = child && getElement(child.type);
      if (!child || !childElement) return;
      if (element.allowedChildren && !element.allowedChildren.includes(child.type)) {
        error(`nodes.${id}.children.${index}`, `"${child.type}" is not allowed inside "${node.type}"`);
      } else if (childElement.allowedParents && !childElement.allowedParents.includes(node.type)) {
        error(`nodes.${id}.children.${index}`, `"${child.type}" can only be placed inside "${childElement.allowedParents.join('", "')}"`);
      }
    });

    for (const key of ['layout', 'frame', 'styles', 'visibility'] as const) {
      for (const bucket of Object.keys(node[key] ?? {})) {
        if (bucket !== 'base' && bucket !== 'states' && !(key === 'styles' && bucket === 'parts') && !breakpointIds.has(bucket)) {
          error(`nodes.${id}.${key}.${bucket}`, `unknown breakpoint "${bucket}"`);
        }
      }
    }
    // Parts the element declares, each with breakpoint buckets (and states) but no parts of its own.
    for (const [part, partStyles] of Object.entries(node.styles.parts ?? {})) {
      if (!element.parts.some((declared) => declared.name === part)) {
        error(`nodes.${id}.styles.parts.${part}`, `not a part of "${node.type}"`);
        continue;
      }
      for (const bucket of Object.keys(partStyles ?? {})) {
        if (bucket !== 'base' && bucket !== 'states' && !breakpointIds.has(bucket)) error(`nodes.${id}.styles.parts.${part}.${bucket}`, `unknown breakpoint "${bucket}"`);
      }
    }

    if (node.htmlId !== undefined) {
      if (typeof node.htmlId !== 'string' || !HTML_ID_PATTERN.test(node.htmlId)) error(`nodes.${id}.htmlId`, 'must start with a letter, then letters, digits, - or _');
      else if (htmlIds.has(node.htmlId)) error(`nodes.${id}.htmlId`, `"${node.htmlId}" is already the ID of ${htmlIds.get(node.htmlId)}`);
      else htmlIds.set(node.htmlId, id);
    }
    if (node.link !== undefined) {
      if (!node.link || typeof node.link.url !== 'string') error(`nodes.${id}.link`, 'must be { url, newTab? }');
      else if (!element.link) error(`nodes.${id}.link`, `"${node.type}" has no link`);
      else if (!isSafeUrl(node.link.url.trim())) error(`nodes.${id}.link.url`, 'must be a relative, #, http(s), mailto or tel URL');
      else {
        for (let parent = node.parent; parent !== null && nodes[parent]; parent = nodes[parent].parent) {
          if (nodes[parent].link) {
            error(`nodes.${id}.link`, 'is inside another link');
            break;
          }
        }
      }
    }

    const propNames = Object.keys(element.defaultProps);
    for (const prop of Object.keys(node.bindings)) {
      if (!propNames.includes(prop)) error(`nodes.${id}.bindings.${prop}`, `binds "${prop}", which is not a prop of "${node.type}"`);
    }
  }

  return errors;
}
