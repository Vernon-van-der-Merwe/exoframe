/**
 * What a page writes down for the next one: first in this tab, which keeps it when the page loads again, and also for the
 * whole browser, where it outlives the tab. Imports nothing.
 */
const boxes = ['sessionStorage', 'localStorage'] as const;

export function leaveNote(key: string, what: object) {
  for (const box of boxes) {
    try {
      window[box].setItem(key, JSON.stringify(what));
    } catch {
      // Storage blocked: the next page starts from nothing
    }
  }
}

/** The notes there are, this tab's own one first. Any part of them can be missing or wrong. */
export function findNotes<T extends object>(key: string): Partial<T>[] {
  return boxes.flatMap((box) => {
    try {
      const note = JSON.parse(window[box].getItem(key) ?? 'null');
      return note && typeof note === 'object' ? [note] : [];
    } catch {
      return [];
    }
  });
}
