import { comma, fmtTime, loc, t } from './i18n';

/**
 * The version line in Account: "1.0.0-r14 (60a2dc5), built 30 Nov, 14:10, web app". The store version, the release
 * number of the Deploy it came from, the commit and when it was built, then where it runs. Store apps take every
 * Deploy's update without changing the store version, so the release number and the build time are what tell two
 * phones apart. A build that isn't a Deploy's (the test system) has no release number (blind test, 26 Nov 2026, fix
 * plan 6.1: an empty one showed as "[object Object]"). tests/other.test.mjs checks it.
 */
export function versionText(o: { version: string; release?: unknown; sha?: string | null; at?: string | null; where: string }) {
  const release = typeof o.release === 'number' && Number.isInteger(o.release) && o.release > 0 ? o.release : null;
  const version = o.version + (release ? `-r${release}` : '');
  const ms = o.at ? Date.parse(o.at) : NaN;
  const when = Number.isFinite(ms) ? new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + comma() + fmtTime(ms) : null;
  if (o.sha && when) return t('{version} ({build}), built {when}, {where}', { version, build: o.sha, when, where: o.where });
  if (o.sha) return t('{version} ({build}), {where}', { version, build: o.sha, where: o.where });
  return t('{version}, {where}', { version, where: o.where });
}
