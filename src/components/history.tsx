import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, F, Pill, Row, T, fmtWhen, useColors } from '@/components/ui';
import { watchHistory, watchMembers, watchVanMoves, peopleScope } from '@/lib/people';
import { useSession } from '@/lib/session';
import { useHolder, useNameOf } from '@/lib/names';
import { QUEUED, sendCall } from '@/lib/outbox';
import { NotYet } from '@/components/unavailable';
import { useWaitingFor } from '@/components/uploads';
import { handoverMedia, needsPickup, noDropoff, stillOut } from '@/lib/videos';
import { VideoHandover } from '@/components/video';
import { flash } from '@/lib/flash';
import { comma, fwd, t, tp } from '@/lib/i18n';
import { AiError, ai, failText } from '@/lib/store';
import { duringHandover } from '@/lib/damage';
import { handoverText, stationThen } from '@/lib/says';
import { ROLE_NAME, approvedDamage, roleOf, type Assignment, type Member, type VanMove, type Vehicle } from '@/lib/types';
import { vanName, vanAlias } from '@/lib/vans';

/** "3 days", "5 h", "40 min". */
export function dur(ms: number) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return t('{n} min', { n: m });
  const h = Math.round(m / 60);
  if (h < 48) return t('{n} h', { n: h });
  const d = Math.round(h / 24);
  return tp(d, '{n} day', '{n} days');
}
/** Renders the caller again every minute, so "12 min ago" stays true while the page is open. */
export function useMinute() {
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(h); }, []);
}
export const sinceText = (ms: number) => t('since {when} ({ago})', { when: fmtWhen(ms), ago: dur(Date.now() - ms) });

/**
 * The km a driver had a van from and to, from the dashboard photos while they had it (null: no photo then). The
 * start is the van's last reading if it was from the 24 hours before, so the km of the driver before aren't theirs.
 */
export function kmLine(a: { kmStart?: number | null; kmEnd?: number | null; end: number | null }): string | null {
  const from = a.kmStart, to = a.kmEnd;
  if (from == null) return null;
  if (to != null && to > from) {
    return a.end == null ? t('{from} to {to} km so far: {km} km', { from, to, km: to - from }) : t('{from} to {to} km: {km} km driven', { from, to, km: to - from });
  }
  return a.end == null ? t('Got it at {km} km', { km: from }) : t('Got it at {km} km; no dashboard photo after that', { km: from });
}

/**
 * The full assignment history of one van or one person, newest first. Owners read all of it, managers what
 * happened at their stations, drivers only their own (the rules enforce the same).
 */
export function useHistory(by: { vehicleId?: string; driverId?: string }) {
  const s = useSession();
  const [rows, setRows] = useState<Assignment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const orgId = s.org?.id;
  const me = s.user?.uid;
  const own = s.role === 'driver' || (!!by.driverId && by.driverId === me);
  const scope = s.role === 'owner' ? '*' : s.myStations.map((st) => st.id).join(',');
  // Drivers can't query a van's history (it has other drivers in it), so they get their own rows from the session.
  const fromSession = s.mode !== 'firebase' || (s.role === 'driver' && !!by.vehicleId);
  // Which stations a fleet manager runs comes a moment after the page: still loading until then, not "nothing there"
  // (a person who left read "Not available" for that moment, now and then: tests/links.e2e.mjs, 23 Dec 2026).
  const known = own || !!scope || s.loaded.stations;
  useEffect(() => {
    if (fromSession || !orgId || !known) return;
    setRows(null); setError(null);
    const stations = own || scope === '*' ? null : scope ? scope.split(',') : [];
    if (stations && !stations.length) { setRows([]); return; }
    return watchHistory(orgId, by, stations, setRows,
      // The server refused the list (never the connection: without one the list just waits).
      () => setError(t('Couldn\'t load the history.')));
  }, [orgId, by.vehicleId, by.driverId, own, scope, fromSession, known]);
  const local = useMemo(() => s.assignments.filter((a) => (by.vehicleId ? a.vehicleId === by.vehicleId : a.driverId === by.driverId)),
    [s.assignments, by.vehicleId, by.driverId]);
  // Without a connection the list never comes: what this phone has of it (lib/offline.ts), if it has any.
  const saved = rows == null && s.offlineAt != null && local.length ? local : null;
  return { rows: fromSession ? local : rows ?? saved, error: fromSession ? null : error };
}

/** One line of history: who had the van (or which van the person had), from when to when, and why it ended. */
export function HistoryRow({ a, show, first, moves }: { a: Assignment; show: 'driver' | 'van'; first: boolean; moves: VanMove[] }) {
  const s = useSession();
  const nameOf = useNameOf();
  const c = useColors();
  const open = a.end == null;
  const end = a.end ?? Date.now();
  // What happened to the van while this person had it, with its pick-up and drop-off (from the records loaded in the app).
  const { walks, checks } = duringHandover(a, s.walks, s.checks, end);
  const damage = checks.reduce((n, k) => n + approvedDamage(k).length, 0);
  const canOpen = show === 'driver' ? s.staff || a.driverId === s.user?.uid : s.vehicles.some((v) => v.id === a.vehicleId);
  // The reader's own time with the van says "You", never their own name (blind test, cause 5.4; MUST 14.7).
  const mine = a.driverId === s.user?.uid;
  const title = show === 'driver' ? (mine ? t('You') : a.driverName) : s.vanName(a);
  // The proof at each end (photos or video, also videos added later), and whether the drop-off is missing.
  const m = handoverMedia(a, s.videos, s.walks);
  const missing = noDropoff(a, s.videos, s.walks, s.stations);
  const out = stillOut(a, s.stations);
  const van = s.vehicles.find((x) => x.id === a.vehicleId);
  const noPickup = needsPickup(a, s.videos, s.walks, van);
  // Who ended it: kept on the record, except a takeover by another driver, which the driver who had it reads
  // (lib/names.ts): owners and managers see that name from the company's names.
  const endedName = a.endedByName || (s.staff ? nameOf(a.endedBy) : null);
  return (
    <Pressable disabled={!canOpen} accessibilityRole={canOpen ? 'button' : undefined}
      onPress={() => router.push(show === 'driver' ? `/person/${a.driverId}` : `/vehicle/${a.vehicleId}`)}
      style={{ gap: 3, borderTopWidth: first ? 0 : 1, borderColor: c.rule, paddingTop: first ? 0 : 10 }}>
      <Row>
        <T v="medium" style={{ flex: 1 }} numberOfLines={3}>{title}</T>
        {open ? <Pill v="solid" text={t('Now')} /> : null}
        {canOpen ? <T v="h3" color={c.ink2}>{fwd()}</T> : null}
      </Row>
      <T v="small">{open ? t('{from} to now, {time}', { from: fmtWhen(a.start), time: dur(end - a.start) }) : t('{from} to {to}, {time}', { from: fmtWhen(a.start), to: fmtWhen(a.end), time: dur(end - a.start) })}</T>
      {kmLine(a) ? <T v="small" style={{ fontFamily: F.semi }} color={c.ink}>{kmLine(a)}</T> : null}
      {/* "Given by Jana Becker. Made free by Jana Becker": each sentence with its capital (cause 5.5; lib/says.ts). */}
      <T v="small">{handoverText(a, { endedName, station: s.stations.length > 1 && s.staff ? stationThen(a, moves, s.stationName) : null })}</T>
      {m.start.walkId || m.end.walkId || m.start.videoId || m.end.videoId ? (
        <Row gap={6}>
          {m.start.walkId ? <Button small v="link" title={m.start.late ? t('Pick-up photos (added later)') : t('Pick-up photos')} onPress={() => router.push(`/walk/${m.start.walkId}`)} /> : null}
          {m.start.videoId ? <Button small v="link" title={m.start.late ? t('Pick-up video (added later)') : t('Pick-up video')} onPress={() => router.push(`/video/${m.start.videoId}`)} /> : null}
          {m.end.walkId ? <Button small v="link" title={a.endReason === 'taken over' ? t('Photos at takeover') : t('Drop-off photos')} onPress={() => router.push(`/walk/${m.end.walkId}`)} /> : null}
          {m.end.videoId ? <Button small v="link" title={a.endReason === 'taken over' ? t('Video at takeover') : m.end.late ? t('Drop-off video (added later)') : t('Drop-off video')} onPress={() => router.push(`/video/${m.end.videoId}`)} /> : null}
        </Row>
      ) : null}
      {missing ? <T v="small" color={c.alert}>{a.endReason === 'taken over'
        ? (mine ? (endedName ? t('No drop-off video or photos: you didn\'t drop it off, {next} took it over.', { next: endedName })
          : t('No drop-off video or photos: you didn\'t drop it off, the next driver took it over.'))
          : endedName ? t('No drop-off video or photos: {driver} didn\'t drop it off, {next} took it over.', { driver: a.driverName, next: endedName })
            : t('No drop-off video or photos: {driver} didn\'t drop it off, the next driver took it over.', { driver: a.driverName }))
        : t('No drop-off video or photos.')}</T> : null}
      {out ? <T v="small" color={c.alert}>{t('Not dropped off after {time}.', { time: dur(Date.now() - a.start) })}</T> : null}
      {noPickup ? <T v="small" color={c.alert}>{t('No pick-up video or photos yet.')}</T> : null}
      {van && s.mode === 'firebase' && missing && s.runs(a.stationId) ? <VideoHandover v={van} kind="dropoff" assignmentId={a.id} title={t('Add the drop-off video')} /> : null}
      {/* Staff, or a driver who was never asked for it: a driver who was asked has the pick-up card, photos first. */}
      {van && s.mode === 'firebase' && open && !m.start.walkId && !m.start.videoId && (s.runs(a.stationId) || (a.driverId === s.user?.uid && !a.pickupRequested))
        ? <VideoHandover v={van} kind="pickup" assignmentId={a.id} title={t('Add a pick-up video')} /> : null}
      {walks.length || checks.length ? (
        <T v="small">{damage
          ? t('In this time: {walks}, {checks}, {damage} found', { walks: tp(walks.length, '{n} walk-around', '{n} walk-arounds'), checks: tp(checks.length, '{n} check', '{n} checks'), damage: tp(damage, '{n} approved damage', '{n} approved damages') })
          : t('In this time: {walks}, {checks}', { walks: tp(walks.length, '{n} walk-around', '{n} walk-arounds'), checks: tp(checks.length, '{n} check', '{n} checks') })}</T>
      ) : null}
    </Pressable>
  );
}

export function HistoryList({ rows, error, show, empty }: { rows: Assignment[] | null; error: string | null; show: 'driver' | 'van'; empty: string }) {
  const c = useColors();
  // The van's moves say at which station each earlier handover was.
  const moves = useVanMoves(show === 'driver' ? rows?.[0]?.vehicleId : undefined);
  if (error) return <T v="hint" color={c.alert}>{error}</T>;
  if (!rows) return <NotYet />;
  if (!rows.length) return <T v="hint">{empty}</T>;
  return <View style={{ gap: 10 }}>{rows.map((a, i) => <HistoryRow key={a.id} a={a} show={show} first={i === 0} moves={moves || []} />)}</View>;
}

/** What happened after giving a van: whether the driver got a notification on their phone. */
function given(person: string, van: string, r: { notified?: number; unchanged?: boolean }, self: boolean) {
  if (self) return t('You have {van}.', { van });
  if (r.unchanged) return t('{person} has {van}.', { person, van });
  return r.notified
    ? t('{person} has {van} now. Their phone got a notification asking for the pick-up video or photos.', { person, van })
    : t('{person} has {van} now. Their phone doesn\'t have notifications on, so they\'ll see it, and the request for the pick-up video or photos, when they open the app.', { person, van });
}

/**
 * A give or make-free refused because someone else has the van now (the screen was out of date): the server asks
 * "Ali has this van now. Give it to Ben anyway?" and names the handover it found, which "anyway" sends as `expect`
 * (blind test, 26 Nov 2026, cause 3b). Null for any other refusal.
 */
export function askAnyway(e: unknown): { text: string; expect: string } | null {
  const v = e instanceof AiError && e.code === 'already-exists' ? (e.details?.v as { expect?: unknown } | undefined) : undefined;
  return v && typeof v.expect === 'string' ? { text: e instanceof Error ? e.message : '', expect: v.expect } : null;
}
/** The question, with "Give it anyway" (or "Make it free anyway") and Cancel. Nothing changes until one is tapped. */
export function AnywayAsk({ text, free, busy, onAnyway, onCancel }: { text: string; free?: boolean; busy?: boolean; onAnyway: () => void; onCancel: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 8, borderWidth: 2, borderColor: c.alert, borderRadius: 4, padding: 10 }}>
      <T v="medium">{text}</T>
      <Row>
        <Button small v="primary" title={free ? t('Make it free anyway') : t('Give it anyway')} loading={busy} disabled={busy} onPress={onAnyway} />
        <Button small v="link" title={t('Cancel')} onPress={onCancel} />
      </Row>
    </View>
  );
}
/** What a give's message is about, so it goes once it isn't so any more (lib/flash.ts): the handover, or the wait. */
const givenTag = (r: { assignmentId?: string | null } | typeof QUEUED) => (r === QUEUED ? 'queued' : `a:${r.assignmentId ?? ''}`);

/** Owners and managers of the van's station give it to a driver (or a fleet manager) of that station. */
export function DriverPicker({ v, onDone }: { v: Vehicle; onDone: () => void }) {
  const s = useSession();
  const scopeKey = (peopleScope(s) || ['*']).join(',');
  const c = useColors();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const orgId = s.org?.id;
  useEffect(() => {
    if (!orgId) return;
    return watchMembers(orgId, peopleScope(s), setMembers, () => setErr(t('Couldn\'t load the people of this station.')));
  }, [orgId, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const vanOf = useMemo(() => new Map(s.vehicles.filter((x) => x.assignedTo && !x.retired).map((x) => [x.assignedTo!.driverId, x])), [s.vehicles]);
  const people = (members || [])
    .filter((m) => ['driver', 'manager'].includes(roleOf(m) || '') && (m.stationIds || []).includes(v.stationId || ''))
    .sort((a, b) => (roleOf(a) === roleOf(b) ? a.name.localeCompare(b.name) : roleOf(a) === 'driver' ? -1 : 1));
  // The app creator trying the app from their one sign-in: they give the van to themselves, then view the company as
  // a driver of this station and have it (ROLES.md, "View as"; the server allows it for that sign-in only). First in
  // the list, unless they really work at this station.
  const me = s.tryOut && s.user && v.stationId && !people.some((m) => m.uid === s.user!.uid)
    ? ({ uid: s.user.uid, name: s.member?.name || s.user.name, email: s.user.email, role: 'driver', stationIds: [v.stationId] } as Member) : null;
  const shown = me ? [me, ...people] : people;
  const [ask, setAsk] = useState<{ text: string; expect: string; m: Member } | null>(null);
  // A give of this van still waiting on this phone (or stopped): not made again from here (cause 3b).
  const waiting = useWaitingFor('assignVan', (d) => d.vehicleId === v.id);
  const give = async (m: Member, expect?: string) => {
    setBusy(m.uid); setErr(null);
    try {
      // Kept on the phone and sent by itself without a connection (lib/outbox.ts); only if the van hasn't changed
      // meanwhile, or "anyway" with the handover the server named.
      const r = await sendCall<{ notified?: number; unchanged?: boolean; assignmentId?: string | null }>('assignVan', { orgId: orgId!, vehicleId: v.id, driverId: m.uid, expect: expect !== undefined ? expect : v.assignedTo?.assignmentId ?? null },
        { title: t('Give {van} to {name}', { van: vanName(v), name: m.name }), vehicleId: v.id, vehicleName: vanName(v), personId: m.uid });
      flash(`van:${v.id}`, r === QUEUED ? t('Saved on this phone. It goes through by itself, you don\'t need to do it again.') : given(m.name, vanName(v), r, m.uid === s.user?.uid), givenTag(r));
      setAsk(null);
      onDone();
    }
    catch (e) {
      const a = askAnyway(e);
      if (a) setAsk({ ...a, m }); else { setAsk(null); setErr(failText(e, 'Giving the van')); }
    } finally { setBusy(null); }
  };
  if (ask) return <AnywayAsk text={ask.text} busy={!!busy} onAnyway={() => give(ask.m, ask.expect)} onCancel={() => { setAsk(null); onDone(); }} />;
  // Not while this picker sends it (it shows "Saving…" on the row, and asks here if the van changed meanwhile).
  if (waiting && !busy) return <T v="small">{t('A change to who has this van is waiting to be sent (at the top of this page).')}</T>;
  return (
    <View style={{ gap: 8 }}>
      <T v="medium">{t('Give {van} to', { van: vanName(v) })}</T>
      <T v="small">{t('People of {station}. Someone who already has a van hands it back: it becomes free.', { station: s.stationName(v.stationId) })}</T>
      {!members ? <T v="hint">{t('Loading…')}</T> : !shown.length ? <T v="hint">{t('Nobody at this station yet. Invite drivers under People.')}</T> : null}
      {(members ? shown : []).map((m) => {
        const has = vanOf.get(m.uid);
        const current = v.assignedTo?.driverId === m.uid;
        return (
          <Pressable key={m.uid} disabled={!!busy || current} onPress={() => give(m)} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: current ? c.ink : c.rule, borderRadius: 4, padding: 10, opacity: busy && busy !== m.uid ? 0.5 : 1 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="medium" numberOfLines={3}>{m === me ? t('{name} (you)', { name: m.name }) : m.name}</T>
              <T v="small" numberOfLines={1}>{[current ? t('Has this van now') : has ? t('Has {van} now', { van: vanName(has) }) : t('No van'), roleOf(m) === 'manager' ? t(ROLE_NAME.manager) : ''].filter(Boolean).join(comma())}</T>
            </View>
            {busy === m.uid ? <T v="small">{t('Saving…')}</T> : !current ? <Pill v={has ? 'amber' : 'good'} text={has ? t('Swap') : t('Give')} /> : null}
          </Pressable>
        );
      })}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      <Button v="link" small title={t('Cancel')} onPress={onDone} />
    </View>
  );
}

/** The other direction: owners and managers give a person a van of their station. */
export function VanPicker({ m, onDone }: { m: Member; onDone: () => void }) {
  const s = useSession();
  const holder = useHolder();
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const vans = s.vehicles
    .filter((v) => !v.retired && (m.stationIds || []).includes(v.stationId || '') && s.runs(v.stationId))
    .sort((a, b) => Number(!!a.assignedTo) - Number(!!b.assignedTo) || vanName(a).localeCompare(vanName(b)));
  const [ask, setAsk] = useState<{ text: string; expect: string; v: Vehicle } | null>(null);
  // A van given to this person from this phone, still waiting (or stopped): not given again from here (cause 3b).
  const waiting = useWaitingFor('assignVan', (d) => d.driverId === m.uid);
  const give = async (v: Vehicle, expect?: string) => {
    setBusy(v.id); setErr(null);
    try {
      const r = await sendCall<{ notified?: number; unchanged?: boolean; assignmentId?: string | null }>('assignVan', { orgId: s.org!.id, vehicleId: v.id, driverId: m.uid, expect: expect !== undefined ? expect : v.assignedTo?.assignmentId ?? null },
        { title: t('Give {van} to {name}', { van: vanName(v), name: m.name }), vehicleId: v.id, vehicleName: vanName(v), personId: m.uid });
      flash(`person:${m.uid}`, r === QUEUED ? t('Saved on this phone. It goes through by itself, you don\'t need to do it again.') : given(m.name, vanName(v), r, m.uid === s.user?.uid), givenTag(r));
      setAsk(null);
      onDone();
    }
    catch (e) {
      const a = askAnyway(e);
      if (a) setAsk({ ...a, v }); else { setAsk(null); setErr(failText(e, 'Giving the van')); }
    } finally { setBusy(null); }
  };
  if (ask) return <AnywayAsk text={ask.text} busy={!!busy} onAnyway={() => give(ask.v, ask.expect)} onCancel={() => { setAsk(null); onDone(); }} />;
  if (waiting && !busy) return <T v="small">{t('Giving {name} a van is waiting to be sent (at the top of this page).', { name: m.name })}</T>;
  return (
    <View style={{ gap: 8 }}>
      <T v="medium">{t('Give {name} a van', { name: m.name })}</T>
      <T v="small">{t('Free vans first. Taking a van from someone else leaves them without one.')}</T>
      {!vans.length ? <T v="hint">{t('No vans at {station}.', { station: s.stationName(m.stationIds?.[0]) })}</T> : null}
      {vans.map((v) => {
        const current = v.assignedTo?.driverId === m.uid;
        return (
          <Pressable key={v.id} disabled={!!busy || current} onPress={() => give(v)} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: current ? c.ink : c.rule, borderRadius: 4, padding: 10, opacity: busy && busy !== v.id ? 0.5 : 1 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="medium" numberOfLines={1}>{vanName(v)}{vanAlias(v) ? `${comma()}${vanAlias(v)}` : ''}</T>
              <T v="small" numberOfLines={1}>{current ? t('{name} has it now', { name: m.name }) : v.assignedTo ? t('{name} has it now', { name: holder(v) }) : t('Free')}</T>
            </View>
            {busy === v.id ? <T v="small">{t('Saving…')}</T> : !current ? <Pill v={v.assignedTo ? 'amber' : 'good'} text={v.assignedTo ? t('Take over') : t('Free')} /> : null}
          </Pressable>
        );
      })}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      <Button v="link" small title={t('Cancel')} onPress={onDone} />
    </View>
  );
}

/** A van's moves between stations, newest first, for owners and its station's managers (null: not known, or a driver). */
function useVanMoves(vehicleId: string | undefined): VanMove[] | null {
  const s = useSession();
  const [rows, setRows] = useState<VanMove[] | null>(null);
  const orgId = s.org?.id;
  const live = !!orgId && !!vehicleId && s.staff && s.mode === 'firebase';
  const scope = s.role === 'owner' ? '*' : s.myStations.map((st) => st.id).join(',');
  useEffect(() => {
    if (!live) return;
    return watchVanMoves(orgId!, vehicleId!, scope === '*' ? null : scope ? scope.split(',') : [], setRows, () => setRows([]));
  }, [live, orgId, vehicleId, scope]);
  return live ? rows : null;
}

/**
 * A van's moves between stations, newest first: from where, to where, who, when (product owner, 1 Dec 2026). The
 * van's records went with it (functions/src/vanmove.ts), so this is where it says the van was somewhere else.
 * Owners and the van's station's managers; drivers never.
 */
export function VanMoves({ vehicleId }: { vehicleId: string }) {
  const c = useColors();
  const nameOf = useNameOf();
  const rows = useVanMoves(vehicleId);
  if (!rows?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <T v="h2">{t('Moves between stations')}</T>
      <Card>
        {rows.map((m, i) => (
          <View key={m.id} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.rule, paddingTop: i ? 8 : 0, gap: 2 }}>
            <T>{t('Moved from {from} to {to} by {name}', { from: m.fromName || t('another station'), to: m.toName, name: nameOf(m.by) || m.byName })}</T>
            <T v="small">{fmtWhen(m.at)}</T>
          </View>
        ))}
      </Card>
    </View>
  );
}
