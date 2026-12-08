// No imports: tested in Node as it is (tests/photos.test.mjs).

/**
 * What went wrong opening or writing a photo on this phone, as a code the screens put in words (whyFailed in
 * lib/store.ts): `photo/nospace` (the phone is full), `photo/missing` (the file isn't there any more: Android empties
 * the app's temporary folder when storage runs low), else `photo/unreadable` (a format it doesn't read, too big for
 * its memory). `detail` is the phone's own reason, shortened, shown in small print so a report says what happened.
 */
export function photoError(cause: unknown, n?: number): Error {
  const c = cause as { code?: string; message?: string; n?: number } | null;
  if (c && typeof c.code === 'string' && c.code.startsWith('photo/')) { if (n != null && c.n == null) Object.assign(c, { n }); return c as Error; }
  const why = String(c?.message || cause || '');
  const code = /ENOSPC|no space left|not enough (free )?space|insufficient storage|disk full/i.test(why) ? 'photo/nospace'
    : /ENOENT|FileNotFound|no such file|does ?n[o']t exist/i.test(why) ? 'photo/missing'
    : 'photo/unreadable';
  const detail = why.replace(/file:\/\/\S+/g, '…').replace(/\s+/g, ' ').trim().slice(0, 140) || null;
  return Object.assign(new Error('The photo could not be opened'), { code, cause, detail, ...(n != null ? { n } : {}) });
}
