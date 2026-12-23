import { create } from 'zustand';

/** Where the open sections are kept between page loads (this browser only). */
export const SECTIONS_STORAGE_KEY = 'cobalt:sections';
/** The most remembered sections; the oldest are forgotten first. */
const MAX_REMEMBERED = 500;

interface PanelState {
  /**
   * Settings sections the user toggled away from their default (open or closed), oldest first.
   * UI only, keyed by section id ("advanced:visibility"), or by element and section id
   * ("n_abc123|style:spacing") for sections remembered per element. Kept across page loads.
   */
  toggled: ReadonlySet<string>;
  toggleSection: (key: string) => void;
}

function load(): Set<string> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SECTIONS_STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

function save(toggled: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify([...toggled]));
  } catch {
    // Storage full or blocked: the sections are remembered until the page reloads.
  }
}

export const usePanelStore = create<PanelState>()((set) => ({
  toggled: load(),
  toggleSection: (key) =>
    set((state) => {
      const toggled = new Set(state.toggled);
      if (toggled.has(key)) toggled.delete(key);
      else toggled.add(key);
      while (toggled.size > MAX_REMEMBERED) toggled.delete(toggled.values().next().value!);
      save(toggled);
      return { toggled };
    }),
}));
