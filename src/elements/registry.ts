import { boxElement } from './box';
import { rootElement } from './root';
import { textElement } from './text';
import type { ElementDefinition } from './types';

const elements = [rootElement, boxElement, textElement] as ElementDefinition[];

export const registry: ReadonlyMap<string, ElementDefinition> = new Map(elements.map((element) => [element.type, element]));

export function getElement(type: string): ElementDefinition | undefined {
  return registry.get(type);
}
