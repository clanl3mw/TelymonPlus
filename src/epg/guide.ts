import type { NowNext, Programme } from './types';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** Programme on air at [at] and the one after it. */
export function nowNext(
  list: Programme[] | null | undefined,
  at: number,
): NowNext {
  if (!list || list.length === 0) return {};
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.stop <= at) continue;
    if (p.start <= at) return { now: p, next: list[i + 1] };
    return { next: p }; // nothing on air right now (gap in the guide)
  }
  return {};
}

/** 0..1 */
export function progress(p: Programme, at: number): number {
  if (p.stop <= p.start) return 0;
  return Math.min(1, Math.max(0, (at - p.start) / (p.stop - p.start)));
}

export function formatTime(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const formatRange = (p: Programme) =>
  `${formatTime(p.start)} – ${formatTime(p.stop)}`;

/** "Hoy", "Mañana" or "sáb 14" relative to [now]. */
export function formatDay(ms: number, now: number): string {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const diff = Math.round((day(ms) - day(now)) / (24 * HOUR));
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  const d = new Date(ms);
  const names = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  return `${names[d.getDay()]} ${d.getDate()}`;
}

export function minutesLeft(p: Programme, at: number): number {
  return Math.max(0, Math.round((p.stop - at) / MINUTE));
}

/** Start of the half hour that contains [ms] (local time). */
export function floorToSlot(ms: number, slotMin = 30): number {
  const d = new Date(ms);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() - (d.getMinutes() % slotMin));
  return d.getTime();
}

export interface Cell {
  key: string;
  /** null = a gap or a channel without guide */
  programme: Programme | null;
  start: number;
  stop: number;
  /** Clipped to the visible window */
  from: number;
  to: number;
}

/**
 * Cells of one guide row inside [from, to): programmes clipped to the window,
 * with "no information" cells filling gaps so the row is always navigable.
 */
export function rowCells(
  list: Programme[] | null | undefined,
  from: number,
  to: number,
): Cell[] {
  const cells: Cell[] = [];
  const gap = (a: number, b: number) => {
    if (b - a >= MINUTE)
      cells.push({
        key: `gap-${a}`,
        programme: null,
        start: a,
        stop: b,
        from: a,
        to: b,
      });
  };
  let cursor = from;
  for (const p of list || []) {
    if (p.stop <= from) continue;
    if (p.start >= to) break;
    const a = Math.max(p.start, from);
    const b = Math.min(p.stop, to);
    if (a > cursor) gap(cursor, a);
    if (b > a) {
      cells.push({
        key: `p-${p.start}`,
        programme: p,
        start: p.start,
        stop: p.stop,
        from: a,
        to: b,
      });
      cursor = b;
    }
  }
  if (cursor < to) gap(cursor, to);
  return cells;
}

/** Index of the cell to focus for [at] (the one containing it, else the closest). */
export function cellAt(cells: Cell[], at: number): number {
  if (cells.length === 0) return -1;
  const i = cells.findIndex(c => c.from <= at && at < c.to);
  if (i >= 0) return i;
  return at < cells[0].from ? 0 : cells.length - 1;
}
