import { classesInGlobalOrder } from '../document/styles';
import type { ClassState } from '../document/classes';
import type { Document } from '../document/types';
import type { CssClass } from './generateCss';

/** The classes a document's nodes use, in the site-wide class order, for generateCss(). */
export function cssClassesFor(document: Document, classes: ClassState): CssClass[] {
  const used = new Set(Object.values(document.nodes).flatMap((node) => node.classes ?? []));
  return classesInGlobalOrder([...used], classes).flatMap((id) => {
    const item = classes.classes[id];
    return item ? [{ id, name: item.name, styles: item.styles }] : [];
  });
}

/**
 * A node's class attribute: its own class (co-<id>), then the names of its classes. Classes not
 * loaded are left out. Mirrors ElementRenderer.php.
 */
export function classAttribute(id: string, classIds: string[] | undefined, classes: ClassState): string {
  const names = (classIds ?? []).flatMap((classId) => (classes.classes[classId] ? [classes.classes[classId].name] : []));
  return [`co-${id}`, ...names].join(' ');
}
