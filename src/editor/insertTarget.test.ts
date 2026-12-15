import { describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import type { Document } from '../document/types';
import { resolveInsertTarget } from './insertTarget';

const document = minimal as Document;

describe('resolveInsertTarget', () => {
  it('uses the root when nothing is selected', () => {
    expect(resolveInsertTarget(document, null, 'text')).toEqual({ parentId: 'root' });
  });

  it('inserts into a selected container', () => {
    expect(resolveInsertTarget(document, 'n_hero01', 'box')).toEqual({ parentId: 'n_hero01' });
  });

  it('inserts after a selected node that cannot hold children', () => {
    expect(resolveInsertTarget(document, 'n_title1', 'text')).toEqual({ parentId: 'n_hero01', index: 1 });
  });

  it('falls back to the root for a selection that no longer exists', () => {
    expect(resolveInsertTarget(document, 'n_gone001', 'box')).toEqual({ parentId: 'root' });
  });

  it('returns null for a type nothing accepts', () => {
    expect(resolveInsertTarget(document, null, 'root')).toBeNull();
  });
});
