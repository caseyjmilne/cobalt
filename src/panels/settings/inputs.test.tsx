import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { NumberUnitInput, SegmentedInput } from './inputs';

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

describe('NumberUnitInput', () => {
  it('shows a unit picked while empty, and uses it for the number typed next', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const commit = vi.fn();
    act(() => root.render(<NumberUnitInput label="Width" value="" units={['px', '%', 'rem']} commit={commit} />));
    const unit = () => container.querySelector('.cobalt-select--appended')!.textContent;
    expect(unit()).toBe('px');

    act(() => container.querySelector<HTMLButtonElement>('.cobalt-select--appended')!.click());
    act(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent === '%')!.click());
    expect(unit()).toBe('%');
    expect(commit).not.toHaveBeenCalled();

    const input = container.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '50');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => vi.advanceTimersByTime(400));
    expect(commit).toHaveBeenCalledWith('50%');

    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('changes the unit of a number', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const commit = vi.fn();
    act(() => root.render(<NumberUnitInput label="Gap" value="16px" units={['px', 'rem']} commit={commit} />));
    act(() => container.querySelector<HTMLButtonElement>('.cobalt-select--appended')!.click());
    act(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent === 'rem')!.click());
    expect(commit).toHaveBeenCalledWith('16rem');
    act(() => root.render(<NumberUnitInput label="Gap" value="16rem" units={['px', 'rem']} commit={commit} />));
    expect(container.querySelector('.cobalt-select--appended')!.textContent).toBe('rem');
    act(() => root.unmount());
    container.remove();
  });
});
