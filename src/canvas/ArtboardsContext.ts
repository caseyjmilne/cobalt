import { createContext, useContext } from 'react';
import type { ArtboardLayout } from './artboardLayout';

/** The artboards currently placed on the canvas, provided by Canvas. */
export const ArtboardsContext = createContext<ArtboardLayout[]>([]);

export function useArtboards(): ArtboardLayout[] {
  return useContext(ArtboardsContext);
}
