import { comma, t, tp } from './i18n';

/** What the Test log lists under "Damage it missed": what managers added at review, and what drivers noted. */
type Row = { id: string; missedNote?: string | null; review?: { manual?: unknown[] | null } | null };

/** How many spots the managers added and how many notes drivers wrote, and the checks that have either. */
export function missedCounts(rows: Row[]): { managers: number; drivers: number; rows: string[] } {
  let managers = 0, drivers = 0;
  const ids: string[] = [];
  for (const k of rows) {
    const m = k.review?.manual?.length || 0, d = k.missedNote?.trim() ? 1 : 0;
    managers += m; drivers += d;
    if (m || d) ids.push(k.id);
  }
  return { managers, drivers, rows: ids };
}

/**
 * The heading counts exactly what's listed under it (fix plan, 1 Dec 2026: it said "2 added by managers" over three
 * items, the third a driver's note): "Damage it missed: 2 added by managers, 1 noted by a driver".
 */
export function missedHeading(rows: Row[]): string {
  const { managers, drivers } = missedCounts(rows);
  const counts = [
    managers ? tp(managers, '{n} added by a manager', '{n} added by managers') : '',
    drivers ? tp(drivers, '{n} noted by a driver', '{n} noted by drivers') : '',
  ].filter(Boolean);
  return counts.length ? t('Damage it missed: {counts}', { counts: counts.join(comma()) }) : t('Damage it missed');
}
