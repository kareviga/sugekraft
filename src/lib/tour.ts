import { useSyncExternalStore } from 'react';
import { config } from '../config';

/*
 * «Kom i gang» i demoen: fem små oppgaver som viser hele flyten. Oppgavene hukes av
 * automatisk når de er gjort. Lagres i nettleseren og nullstilles med «Start på nytt».
 */

export type TourKey = 'godta' | 'fordel' | 'sjafor' | 'kunde' | 'rapport';
interface Tour {
  done: TourKey[];
  hidden: boolean;
}

const KEY = `${config.storageKey}-tour`;
const ls = new Set<() => void>();

function load(): Tour {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (t && Array.isArray(t.done)) return { done: t.done, hidden: !!t.hidden };
  } catch {
    /* ignorer */
  }
  return { done: [], hidden: false };
}
let tour = load();

function save(next: Tour) {
  tour = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(tour));
  } catch {
    /* ignorer */
  }
  ls.forEach(l => l());
}

export function tourDone(k: TourKey) {
  if (!tour.done.includes(k)) save({ ...tour, done: [...tour.done, k] });
}
export const hideTour = (hidden = true) => save({ ...tour, hidden });
export const resetTour = () => save({ done: [], hidden: false });

export function useTour(): Tour {
  return useSyncExternalStore(
    l => {
      ls.add(l);
      return () => {
        ls.delete(l);
      };
    },
    () => tour,
  );
}
