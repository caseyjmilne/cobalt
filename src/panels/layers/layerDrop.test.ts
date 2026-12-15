import { describe, expect, it } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { insertNode, moveNode } from '../../document/mutations';
import type { Document } from '../../document/types';
import { validateDocument } from '../../document/validate';
import { resolveLayerDrop, zoneAt } from './layerDrop';

/** root > [hero > [title, text2], side (box)] */
function document(): Document {
  let doc = structuredClone(minimal) as Document;
  doc = insertNode(doc, { type: 'text', parentId: 'n_hero01', id: 'n_text002' }).document;
  doc = insertNode(doc, { type: 'box', parentId: 'root', id: 'n_side001' }).document;
  return doc;
}

describe('zoneAt', () => {
  it.each([
    [0.1, true, 'above'],
    [0.5, true, 'inside'],
    [0.9, true, 'below'],
    [0.3, false, 'above'],
    [0.7, false, 'below'],
  ] as const)('fraction %s, container %s -> %s', (fraction, container, zone) => {
    expect(zoneAt(fraction, container)).toBe(zone);
  });
});

describe('resolveLayerDrop', () => {
  it('reorders within a parent', () => {
    expect(resolveLayerDrop(document(), 'n_text002', 'n_title1', 'above')).toEqual({ parentId: 'n_hero01', index: 0 });
    expect(resolveLayerDrop(document(), 'n_title1', 'n_text002', 'below')).toEqual({ parentId: 'n_hero01', index: 1 });
  });

  it('reparents above, below or inside another container', () => {
    expect(resolveLayerDrop(document(), 'n_title1', 'n_side001', 'inside')).toEqual({ parentId: 'n_side001' });
    expect(resolveLayerDrop(document(), 'n_title1', 'n_side001', 'above')).toEqual({ parentId: 'root', index: 1 });
    expect(resolveLayerDrop(document(), 'n_side001', 'n_title1', 'below')).toEqual({ parentId: 'n_hero01', index: 1 });
  });

  it('gives moveNode arguments that keep the document valid', () => {
    const doc = document();
    const drop = resolveLayerDrop(doc, 'n_title1', 'n_side001', 'inside')!;
    expect(validateDocument(moveNode(doc, 'n_title1', drop.parentId, drop.index))).toEqual([]);
  });

  it('rejects invalid drops', () => {
    const doc = document();
    // The root cannot be dragged.
    expect(resolveLayerDrop(doc, 'root', 'n_side001', 'inside')).toBeNull();
    // Nothing goes above or below the root.
    expect(resolveLayerDrop(doc, 'n_title1', 'root', 'above')).toBeNull();
    // Not onto itself or into its own subtree.
    expect(resolveLayerDrop(doc, 'n_hero01', 'n_hero01', 'inside')).toBeNull();
    expect(resolveLayerDrop(doc, 'n_hero01', 'n_title1', 'below')).toBeNull();
    // Text does not accept children.
    expect(resolveLayerDrop(doc, 'n_side001', 'n_title1', 'inside')).toBeNull();
  });

  it('allows dropping inside the root', () => {
    expect(resolveLayerDrop(document(), 'n_title1', 'root', 'inside')).toEqual({ parentId: 'root' });
  });
});
