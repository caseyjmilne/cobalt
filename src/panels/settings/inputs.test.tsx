import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedInput } from './inputs';

const OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
];

function clickOption(muted: boolean, value: string, label: string) {
  const container = document.createElement('div');
  const root = createRoot(container);
  const commit = vi.fn();
  act(() => root.render(<SegmentedInput label="Align" value={value} muted={muted} options={OPTIONS} commit={commit} />));
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === label)!.click());
  act(() => root.unmount());
  return commit;
}

describe('SegmentedInput', () => {
  it('clears when the chosen option is clicked again: no separate clear button', () => {
    expect(clickOption(false, 'center', 'Center')).toHaveBeenCalledWith('');
    expect(clickOption(false, 'center', 'Left')).toHaveBeenCalledWith('left');
  });

  it('sets an inherited value here rather than clearing it', () => {
    expect(clickOption(true, 'center', 'Center')).toHaveBeenCalledWith('center');
  });
});
