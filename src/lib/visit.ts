import { daysTo, fmtDay } from './fleet';
import { comma, t } from './i18n';

type When = { day: string; time: string };

/** "25 Nov 2026, 09:30". */
export const apptWhen = (a: When) => `${fmtDay(a.day)}${comma()}${a.time}`;

/**
 * When a garage visit is, once its time has come: "Today, 09:30", "Yesterday, 22:00", else the day and time. The van
 * card on Fleet and the driver's garage card say this, not "Now" (fix plan, 1 Dec 2026).
 */
export function visitWhen(a: When, now = Date.now()): string {
  const days = daysTo(a.day, now);
  if (days === 0) return t('Today, {time}', { time: a.time });
  if (days === -1) return t('Yesterday, {time}', { time: a.time });
  return apptWhen(a);
}
