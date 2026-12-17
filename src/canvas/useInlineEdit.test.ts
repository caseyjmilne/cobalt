import { beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { canEditInline } from './useInlineEdit';

beforeEach(() => useDocumentStore.getState().setDocument(structuredClone(minimal) as Document));

describe('canEditInline', () => {
  it('lets text be typed in on the desktop artboard only, since text is the same everywhere', () => {
    expect(canEditInline('n_title1', 'desktop')).toBe(true);
    expect(canEditInline('n_title1', 'tablet')).toBe(false);
    expect(canEditInline('n_title1', 'mobile')).toBe(false);
  });

  it('never for boxes, the page or locked text', () => {
    expect(canEditInline('n_hero01', 'desktop')).toBe(false);
    expect(canEditInline('root', 'desktop')).toBe(false);
    useDocumentStore.getState().setNodeFlags('n_title1', { locked: true });
    expect(canEditInline('n_title1', 'desktop')).toBe(false);
  });
});
