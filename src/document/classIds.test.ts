import { describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { replaceTempClassIds, replaceTempIdsInList } from './classIds';
import type { Document } from './types';

function withClasses(hero: string[], title: string[] = []): Document {
  const document = structuredClone(minimal) as Document;
  Object.assign(document.nodes.n_hero01, { classes: hero });
  Object.assign(document.nodes.n_title1, { classes: title });
  return document;
}

const classesOf = (document: Document, id: string) => (document.nodes[id] as { classes?: string[] }).classes;

describe('replaceTempClassIds', () => {
  it('replaces temporary ids in every node, keeping order and saved ids', () => {
    const document = replaceTempClassIds(withClasses(['12', 'tmp_a1'], ['tmp_b2', 'tmp_a1']), { tmp_a1: 31, tmp_b2: 32 });

    expect(classesOf(document, 'n_hero01')).toEqual(['12', '31']);
    expect(classesOf(document, 'n_title1')).toEqual(['32', '31']);
  });

  it('keeps unchanged nodes, and the document when nothing changes', () => {
    const before = withClasses(['tmp_a1'], ['12']);
    const after = replaceTempClassIds(before, { tmp_a1: 31 });

    expect(after).not.toBe(before);
    expect(after.nodes.n_title1).toBe(before.nodes.n_title1);
    expect(after.nodes.root).toBe(before.nodes.root);
    expect(classesOf(before, 'n_hero01')).toEqual(['tmp_a1']);

    expect(replaceTempClassIds(before, { tmp_other: 40 })).toBe(before);
    expect(replaceTempClassIds(before, {})).toBe(before);
  });
});

describe('replaceTempIdsInList', () => {
  it('replaces temporary ids in a class list', () => {
    const list = [{ id: 12, name: 'card' }, { id: 'tmp_a1', name: 'button' }];

    expect(replaceTempIdsInList(list, { tmp_a1: 31 })).toEqual([{ id: 12, name: 'card' }, { id: 31, name: 'button' }]);
  });

  it('keeps the list when nothing changes', () => {
    const list = [{ id: 12, name: 'card' }];
    expect(replaceTempIdsInList(list, { tmp_a1: 31 })).toBe(list);
  });
});
