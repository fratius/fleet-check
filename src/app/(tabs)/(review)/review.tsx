import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { dur } from '@/components/history';
import { Button, Card, F, Screen, T, Tabs, fmtWhen, frame, hs, useColors } from '@/components/ui';
import { useNameOf } from '@/lib/names';
import { useNow } from '@/lib/now';
import { useUnsent } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { approvedDamage, type Check, type FollowAbout, type FollowKind, type ReviewDone } from '@/lib/types';
import { pressing } from '@/lib/fleet';
import { type FollowUp } from '@/lib/followups';
import { apptState, apptWhen, serviceName } from '@/lib/service';
import { sameDay } from '@/lib/says';
import { useReviewQueue } from '@/lib/reviewqueue';
import { JoinRow } from '@/components/joins';
import { BUY_NAME, WaitingCard, buyState, buyTitle, flagText, litresText } from '@/components/buy';
import { uncheckedSpots } from '@/lib/damage';
import { comma, fmtTime, fwd, loc, t, tp } from '@/lib/i18n';
import { routineName } from '@/components/routines';
import { vanName } from '@/lib/vans';

// Once an item is cleared the next one moves up under the finger, so for half a second a tap on "Done", "Undo" or a
// row does nothing: a double tap clears one item (blind test, 28 Dec 2026).
let settledAt = 0;
const moving = () => Date.now() < settledAt;
const settle = () => { settledAt = Date.now() + 500; };

/** What a follow-up or a cleared one is about: enough to name it and open it. */
type Followed = { id: string; kind: FollowKind; vehicleId: string; about: FollowAbout; vehicleName?: string; plate?: string | null };

/**
 * The fleet manager's queue (product owner, 28 Dec 2026: the same calm design as the van's history). "To do": what to
 * decide, what to follow up (each with Done) and what is due soon, with two lines per item; what is only waiting on
 * drivers is folded away. "Done": what was cleared (with Undo) and the damage reviewed lately.
 */
export default function ReviewQueue() {
  const s = useSession();
  const c = useColors();
  const now = useNow();
  const [view, setView] = useState<'todo' | 'done'>('todo');
  const [open, setOpen] = useState({ theirs: false, later: false, photos: false });
  const [allCleared, setAllCleared] = useState(false);
  const [allDone, setAllDone] = useState(false);
  // Names by account id: vans and checks keep only who, since drivers read them (lib/names.ts).
  const nameOf = useNameOf();
  // "Done" and "Undo" still on this phone (no connection): said on the item, in place of its button, so it doesn't
  // look sent (blind test, 28 Dec 2026).
  const held = new Set(useUnsent().map((j) => (j.change?.kind === 'write' && j.change.path[2] === 'reviewDone' ? j.change.path[3] : '')));
  // The same lists and counts as the tab's badge (lib/reviewqueue.ts).
  const q = useReviewQueue();
  if (!s.staff) return <Screen><T v="h1">{t('Review')}</T><Card dashed><T v="hint">{t('Fleet managers and owners review damage checks.')}</T></Card></Screen>;
  const { waiting, atVan, done, gaps, follow, cleared, appts, pump, unfinished, todo, joins, counts } = q;
  const dueNow = q.due.filter((d) => pressing(d.x)), dueLater = q.due.filter((d) => !pressing(d.x));
  const pdueNow = q.pdue.filter((d) => pressing(d.x)), pdueLater = q.pdue.filter((d) => !pressing(d.x));
  const later = pdueLater.length + dueLater.length;
  const theirs = todo.length + atVan.length + unfinished.length;
  // The station is named only to someone who sees more than one.
  const where = (stationId: string | null | undefined) => (s.myStations.length > 1 ? s.stationName(stationId) : '');
  const facts = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(comma());
  // A sentence and what follows it ("…, 22 Dec"): without its full stop when something does.
  const after = (sentence: string, ...rest: (string | null | undefined)[]) => facts(rest.some(Boolean) ? sentence.replace(/[.\u0964]$/, '') : sentence, ...rest);
  const day = (ms: number) => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
  // The automatic comparison: whose photos they were (nobody ran it); at a pick-up or drop-off they take the close-ups.
  const byOf = (k: Check) => (k.auto === 'compare' ? nameOf(k.walkBy) || null : nameOf(k.createdBy) || k.createdByName || null);
  const checkTitle = (k: Check) => (byOf(k) ? `${byOf(k)} – ${s.vanName(k)}` : s.vanName(k));

  /** The title, the line and (under "Done") the few words for a follow-up, from what it says (FollowAbout). */
  const says = (f: Followed) => {
    const a = f.about;
    const van = s.vanName({ vehicleId: f.vehicleId, vehicleName: f.vehicleName, plate: f.plate });
    const who = nameOf(a.driver) || a.name || '';
    const person = who ? `${who} – ${van}` : van;
    const lights = (a.lights || []).map((w) => t(w)).join(comma());
    switch (f.kind) {
      case 'missing':
        return a.what === 'still-out' ? { title: person, line: facts(t('Not dropped off'), t('out for {time}', { time: dur(now - (a.since || now)) })), short: t('Not dropped off'), bad: true }
          : a.what === 'no-dropoff' ? { title: person, line: t('No drop-off video or photos.'), short: t('No drop-off video'), bad: true }
            : { title: person, line: t('No pick-up video or photos yet.'), short: t('No pick-up video'), bad: true };
      case 'warn': return { title: van, line: t('Warning light: {lights}', { lights }), short: lights, bad: false };
      case 'km': return { title: person, line: t('Km typed lower: {km} (van has {kept})', { km: (a.typed || 0).toLocaleString(loc()), kept: (a.kept || 0).toLocaleString(loc()) }), short: t('Km typed lower'), bad: false };
      case 'problem': {
        const check = routineName({ key: a.key || null, name: a.routine || '' });
        return { title: person, line: t('{what}: {name}', { what: check, name: a.note || t('Problem') }), short: check, bad: false };
      }
      default: {
        const kind = a.buyKind || 'fuel';
        return { title: van, line: buyTitle(kind, (a.flags || []).map((x) => flagText(x)).join(' ')),
          short: [t(BUY_NAME[kind]), kind === 'fuel' ? litresText(a.litres) : ''].filter(Boolean).join(' '), bad: false };
      }
    }
  };
  /** Where an item leads: the van, the refuel, or the van's checks. */
  const go = (f: Followed) => {
    if (f.kind === 'buy') router.push(`/buy/${f.id.split('~')[2]}`);
    else if (f.kind === 'problem') router.push({ pathname: '/vehicle/[id]', params: { id: f.vehicleId, tab: 'details' } });
    else router.push(`/vehicle/${f.vehicleId}`);
  };
  /**
   * Done (and Undo) through the outbox, so it shows at once and also goes without a connection. The whole record is
   * written each time, under the item's own id. It only hides the item: nothing on the van or driver changes.
   */
  const mark = (id: string, record: Omit<ReviewDone, 'id' | 'by' | 'byName' | 'at' | 'createdAt'>) => {
    const at = Date.now();
    const data = { ...record, by: s.user?.uid || '', byName: s.user?.name || '', at, createdAt: at };
    const have = s.reviewDone.some((m) => m.id === id);
    const write = have ? s.store!.reviewDone.update(id, data) : s.store!.reviewDone.add(data, id);
    // A refusal is said by the strip about what waits on the phone (the outbox keeps it).
    write.catch((e) => console.warn('Not saved:', e));
  };
  const clear = (f: FollowUp) => {
    if (moving()) return;
    settle();
    // The name too, for a cleared one shown when the person isn't in the lists any more.
    const name = nameOf(f.about.driver) || f.about.name || null;
    mark(f.id, { vehicleId: f.vehicleId, stationId: f.stationId, kind: f.kind, done: true, about: { ...f.about, name } });
  };
  const undo = (m: ReviewDone) => {
    if (moving()) return;
    settle();
    mark(m.id, { vehicleId: m.vehicleId, stationId: m.stationId, kind: m.kind, done: false, about: m.about });
  };
  // "Undo" only where it brings the item back (worked out for the "Done" tab alone).
  const back = view === 'done' ? q.undoable() : null;

  const dueCard = appts.length || pdueNow.length || dueNow.length || later;
  const shownCleared = allCleared ? cleared : cleared.slice(0, 8);
  const shownDone = allDone ? done : done.slice(0, 8);
  const personDue = (d: (typeof q.pdue)[number], first: boolean) => (
    <Item key={`${d.uid}-${d.x.key}`} first={first} title={d.name} line={facts(d.x.label, d.x.note, where(d.stationId))} bad={d.x.state === 'overdue'}
      onPress={() => router.push({ pathname: '/person/[uid]', params: { uid: d.uid, tab: 'record' } })} />
  );
  const vanDue = (d: (typeof q.due)[number], first: boolean) => (
    <Item key={`${d.v.id}-${d.x.key}`} first={first} title={vanName(d.v)} line={facts(d.x.label, d.x.note, where(d.v.stationId))} bad={d.x.state === 'overdue'}
      onPress={() => router.push({ pathname: '/vehicle/[id]', params: { id: d.v.id, tab: ['hu', 'service', 'serviceKm', 'tyres'].includes(d.x.key) ? 'service' : 'details' } })} />
  );

  return (
    <Screen>
      <T v="h1">{t('Review')}</T>
      <Tabs value={view} onChange={setView} items={[['todo', t('To do'), counts.decide + counts.follow + counts.due], ['done', t('Done'), null]]} />

      {view === 'todo' ? (
        <>
          {!(counts.decide + counts.follow + counts.due) ? <Card dashed><T v="hint">{t('Nothing to do right now.')}</T></Card> : null}

          {counts.decide ? (
            <Group title={t('Decide')} n={counts.decide}>
              {pump.map((p) => <WaitingCard key={p.id} p={p} where={where(p.stationId)} />)}
              {waiting.length || joins.length ? (
                <Box>
                  {waiting.map((k, i) => {
                    // The comparison's own answer, or the driver's check; and what close-ups showed at a pick-up or drop-off.
                    const auto = k.auto === 'compare';
                    const n = k.spots.filter((p) => ((auto && p.cmp?.verdict) || p.verdict?.verdict) === 'damage').length;
                    const shot = auto ? k.spots.filter((p) => p.closeups?.length) : [];
                    const shotN = shot.filter((p) => p.verdict?.verdict === 'damage').length;
                    // Spots nobody checked aren't "no damage": the row says how many.
                    const blind = uncheckedSpots(k);
                    const note = facts(k.missedNote ? t('Note from the driver') : '',
                      shot.length ? (shotN ? tp(shotN, 'Close-ups: {n} damage', 'Close-ups: {n} damages') : t('Close-ups: no damage')) : auto && k.closeupBy ? t('No close-ups') : '');
                    return (
                      <Item key={k.id} first={i === 0} title={checkTitle(k)} note={note} onPress={() => router.push(`/check/${k.id}`)}
                        line={facts(n ? tp(n, '{n} new damage', '{n} new damages') : auto ? t('AI comparison: not sure') : blind ? '' : t('AI found no damage'),
                          blind ? tp(blind, '{n} spot not checked', '{n} spots not checked') : '',
                          t('waiting {time}', { time: dur(now - (k.submittedAt || k.createdAt)) }), where(k.stationId))} />
                    );
                  })}
                  {joins.map((r, i) => (
                    <View key={r.uid} style={{ paddingVertical: 10, borderTopWidth: i || waiting.length ? 1 : 0, borderColor: c.rule }}>
                      <JoinRow r={r} first showStation={s.myStations.length > 1} />
                    </View>
                  ))}
                </Box>
              ) : null}
            </Group>
          ) : null}

          {follow.length ? (
            <Group title={t('Follow up')} n={follow.length}>
              <Box>
                {follow.map((f, i) => {
                  const x = says(f);
                  // The day, when it isn't today's (a car still out already says for how long).
                  const when = sameDay(f.at, now) || f.about.what === 'still-out' ? '' : day(f.at);
                  const waits = held.has(f.id);
                  return (
                    <Item key={f.id} first={i === 0} title={x.title} line={after(x.line, when, where(f.stationId))} bad={x.bad} onPress={() => go(f)}
                      note={waits ? t('Waiting to be sent') : ''} right={waits ? null : <DoneButton label={facts(t('Done'), x.title, x.line)} onPress={() => clear(f)} />} />
                  );
                })}
              </Box>
            </Group>
          ) : null}

          {dueCard ? (
            <Group title={t('Due soon')} n={counts.due}>
              <Box>
                {appts.map((a, i) => {
                  const st = apptState(a);
                  return (
                    <Item key={`appt-${a.id}`} first={i === 0} title={s.vanName(a)} bad={st.v === 'bad'}
                      line={facts(t('Appointment: {what}', { what: serviceName(a) }), st.v === 'bad' ? st.text : '', apptWhen(a), a.garage, where(a.stationId))}
                      onPress={() => router.push({ pathname: '/vehicle/[id]', params: { id: a.vehicleId, tab: 'service' } })} />
                  );
                })}
                {pdueNow.map((d, i) => personDue(d, i === 0 && !appts.length))}
                {dueNow.map((d, i) => vanDue(d, i === 0 && !appts.length && !pdueNow.length))}
                {later ? (
                  <Fold title={t('Later')} n={later} first={!appts.length && !pdueNow.length && !dueNow.length} open={open.later} onPress={() => setOpen({ ...open, later: !open.later })}>
                    {pdueLater.map((d) => personDue(d, false))}
                    {dueLater.map((d) => vanDue(d, false))}
                  </Fold>
                ) : null}
              </Box>
            </Group>
          ) : null}

          {theirs ? (
            <Box>
              <Fold title={t('Waiting on drivers')} n={theirs} first open={open.theirs} onPress={() => setOpen({ ...open, theirs: !open.theirs })}>
                {todo.map(({ v, x }) => (
                  <Item key={`${v.id}-${x.id}`} title={v.assignedTo ? `${nameOf(v.assignedTo.driverId) || v.assignedTo.driverName || t('A driver')} – ${vanName(v)}` : vanName(v)}
                    line={facts(routineName(x), t('due since {when}', { when: fmtWhen(x.since) }), where(v.stationId))} bad={now - x.since > 3 * 3600_000} onPress={() => router.push(`/vehicle/${v.id}`)} />
                ))}
                {atVan.map((k) => (
                  <Item key={k.id} title={checkTitle(k)} onPress={() => router.push(`/check/${k.id}`)}
                    line={facts(t('started {time} ago', { time: dur(now - k.createdAt) }), tp(k.spots.length, '{done} of {n} spot', '{done} of {n} spots', { done: k.spots.filter((p) => p.verdict).length }),
                      k.closeupBy ? t('to the review by {time} at the latest', { time: fmtTime(k.closeupBy) }) : '', where(k.stationId))} />
                ))}
                {unfinished.map((p) => (
                  <Item key={p.id} title={buyTitle(p.kind, s.vanName(p))} line={facts(nameOf(p.by) || p.byName, buyState(p).text, fmtWhen(p.createdAt), where(p.stationId))} onPress={() => router.push(`/buy/${p.id}`)} />
                ))}
              </Fold>
            </Box>
          ) : null}

          {s.org?.dashScans && gaps.length ? (
            <Box>
              <Fold title={t('Dashboard photos')} n={gaps.length} first open={open.photos} onPress={() => setOpen({ ...open, photos: !open.photos })}>
                {gaps.map((g) => (
                  <Item key={`${g.vehicleId}-${g.driverId}-${g.at}-${g.kind}`} title={`${nameOf(g.driverId) || g.driverName} – ${s.vanName(g)}`} onPress={() => router.push(`/vehicle/${g.vehicleId}`)}
                    line={facts(g.kind === 'no-end' ? t('No end-of-tour photo') : g.kind === 'no-start' ? t('No start-of-tour photo') : t('On tour for {time}', { time: dur(now - g.at) }), fmtWhen(g.at), where(g.stationId))} />
                ))}
              </Fold>
            </Box>
          ) : null}

          <Pressable accessibilityRole="button" onPress={() => router.push('/checks')} style={{ minHeight: 44, justifyContent: 'center' }}>
            <T v="small" style={{ textDecorationLine: 'underline' }}>{t('See and change checks')}</T>
          </Pressable>
        </>
      ) : (
        <>
          <Group title={t('Cleared')} n={cleared.length}>
            <Box>
              {!cleared.length ? <View style={{ paddingVertical: 10 }}><T v="hint">{t('Nothing cleared yet.')}</T></View> : null}
              {shownCleared.map((m, i) => {
                const x = says(m);
                const by = (nameOf(m.by) || m.byName || '').split(' ')[0];
                const waits = held.has(m.id);
                return (
                  <Item key={m.id} first={i === 0} title={x.title} onPress={() => go(m)}
                    line={facts(x.short, `${by} ${sameDay(m.at, now) ? fmtTime(m.at) : day(m.at)}`.trim(), where(m.stationId))}
                    note={waits ? t('Waiting to be sent') : ''} right={waits || !back?.has(m.id) ? null : <Button small v="link" title={t('Undo')} onPress={() => undo(m)} style={{ alignSelf: 'center' }} />} />
                );
              })}
              {cleared.length > shownCleared.length ? <More n={cleared.length} onPress={() => setAllCleared(true)} /> : null}
            </Box>
          </Group>

          <Group title={t('Reviewed')} n={done.length}>
            <Box>
              {!done.length ? <View style={{ paddingVertical: 10 }}><T v="hint">{t('Nothing reviewed yet.')}</T></View> : null}
              {shownDone.map((k, i) => {
                const n = approvedDamage(k).length;
                const by = (nameOf(k.review?.by) || k.review?.byName || '').split(' ')[0];
                return (
                  <Item key={k.id} first={i === 0} title={checkTitle(k)} onPress={() => router.push(`/check/${k.id}`)}
                    line={facts(n ? tp(n, '{n} damage', '{n} damages') : t('No damage'), `${by} ${k.review?.at ? day(k.review.at) : ''}`.trim(), where(k.stationId))} />
                );
              })}
              {done.length > shownDone.length ? <More n={done.length} onPress={() => setAllDone(true)} /> : null}
            </Box>
          </Group>
        </>
      )}
    </Screen>
  );
}

/** A heading with its number, and what belongs under it. */
function Group({ title, n, children }: { title: string; n: number; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T v="h2" style={{ flexShrink: 1 }}>{title}</T>
        {/* No "0" beside a heading (nothing cleared yet, or only later dates under "Due soon"). */}
        {n ? <Count n={n} /> : null}
      </View>
      {children}
    </View>
  );
}

function Count({ n }: { n: number }) {
  const c = useColors();
  return <Text style={{ fontFamily: F.condBold, fontSize: hs(20), color: c.ink2, fontVariant: ['tabular-nums'] }}>{n}</Text>;
}

/** One thin frame round the lines of a group. */
function Box({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ backgroundColor: c.paper, ...frame(c), paddingHorizontal: 12 }}>{children}</View>;
}

/** A closed line with its number; a tap shows what's under it. */
function Fold({ title, n, first, open, onPress, children }: { title: string; n: number; first?: boolean; open: boolean; onPress: () => void; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderColor: c.rule }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 }}>
        <T v="h3" style={{ flex: 1 }}>{title}</T>
        <Count n={n} />
        <Text style={{ fontFamily: F.cond, fontSize: hs(22), color: c.ink2 }}>{open ? '⌃' : '⌄'}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/** One item: what it's about and what happened, on two lines, and at most one thing to do on the right. */
function Item({ title, line, note, bad, first, right, onPress }: { title: string; line: string; note?: string; bad?: boolean; first?: boolean; right?: React.ReactNode; onPress: () => void }) {
  const c = useColors();
  return (
    <View testID="review-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: first ? 0 : 1, borderColor: c.rule, paddingVertical: 10 }}>
      <Pressable accessibilityRole="button" onPress={() => { if (!moving()) onPress(); }} style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 2, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <T v="medium">{title}</T>
        <T v="small" color={bad ? c.alert : undefined}>{line}</T>
        {note ? <T v="small" color={c.amber}>{note}</T> : null}
      </Pressable>
      {right ?? <Text style={{ fontFamily: F.cond, fontSize: hs(24), color: c.ink2 }}>{fwd()}</Text>}
    </View>
  );
}

/** A quiet "Done": the same thin frame as the lists, so a list of them doesn't shout. */
function DoneButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 68, paddingHorizontal: 10, ...frame(c), alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontFamily: F.cond, fontSize: hs(17), color: c.ink }}>{t('Done')}</Text>
    </Pressable>
  );
}

function More({ n, onPress }: { n: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ borderTopWidth: 1, borderColor: c.rule, minHeight: 44, justifyContent: 'center' }}>
      <T v="medium" style={{ textDecorationLine: 'underline' }}>{t('Show all {n}', { n })}</T>
    </Pressable>
  );
}
