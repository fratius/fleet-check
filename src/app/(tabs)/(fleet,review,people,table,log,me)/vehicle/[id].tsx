import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View, type ScrollViewInstance } from 'react-native';

import { CheckPill, MyHandoverCompare } from '@/components/compare';
import { DamageBubble, DamageList, useVanRecords } from '@/components/damage';
import { AnywayAsk, DriverPicker, HistoryList, VanMoves, askAnyway, kmLine, sinceText, useHistory } from '@/components/history';
import { Button, Card, Chip, ConfirmButton, Field, MoreOptions, Notice, Pill, Plate, Row, Screen, T, Tabs, fmtWhen, mmss, secs, usd, useColors, frame } from '@/components/ui';
import { Deadlines, VanRecord } from '@/components/vanfacts';
import { Van3D } from '@/components/van3d';
import { PickupRequest, usePickupRequest, usePickupWay } from '@/components/pickup';
import { TourCard, TourLine, VanNow } from '@/components/dash';
import { GarageVisitCard } from '@/components/service';
import { DueChecks, VanRoutines } from '@/components/routines';
import { BuyActions, BuyNow, BuyRow } from '@/components/buy';
import { VanService } from '@/components/service';
import { useHolder, useWhoDid } from '@/lib/names';
import { HandoverWaiting, PendingChanges, useWaitingFor, Waiting } from '@/components/uploads';
import { VIDEO_HOW, VideoHandover, VideoRow } from '@/components/video';
import { ScanChoice } from '@/components/scanchoice';
import { Opening, Unavailable, useOffline } from '@/components/unavailable';
import { reviewResult, reviewsResult } from '@/lib/compare';
import { buildDamages, openSpots, uncheckedSpots } from '@/lib/damage';
import { CLASSES, CLS, REAR_PILL, SLIDE_BODIES, attrPills, buildFrames, makeSpec, type RearKind } from '@/lib/frames';
import { watchDamageNotes } from '@/lib/people';
import { useFlash } from '@/lib/flash';
import { pendingHandover, sendCall, useOutbox } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { AiError, ai, failText } from '@/lib/store';
import type { DamageNote, Vehicle } from '@/lib/types';
import { saveWalk } from '@/lib/walks';
import { capital, comma, fwd, loc, t, tp } from '@/lib/i18n';
import { plateKey, tidyPlate, vanAlias, vanName } from '@/lib/vans';

export default function VehicleScreen() {
  const { id, tab: openTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const s = useSession();
  const c = useColors();
  const v = s.vehicles.find((x) => x.id === id);
  const offline = useOffline();
  const history = useHistory({ vehicleId: id });
  // Given to someone, made free, retired or moved from this phone and not sent yet (or stopped): not offered again
  // (blind test, cause 3b; tests/waiting.test.mjs).
  const giving = useWaitingFor('assignVan', (d) => d.vehicleId === id);
  const retiring = useWaitingFor('retireVan', (d) => d.vehicleId === id);
  const moving = useWaitingFor('moveVan', (d) => d.vehicleId === id);
  // "You picked up …" after the camera closes, "Ali has … now" after a give: only while it's still so (cause 3b).
  // It goes at once when the van is given again, made free, retired or moved from here (also before the server
  // answers), or the page shows another handover.
  const done = useFlash(`van:${id}`, (tag, at) => {
    if (tag === 'queued') return !!giving && giving.status !== 'failed' ? true : giving ? false : null;
    if (!tag.startsWith('a:')) return true;
    if ([giving, retiring, moving].some((j) => j && j.createdAt >= at)) return false;
    if (!v || v.retired) return false;
    return (v.assignedTo?.assignmentId ?? '') === tag.slice(2) ? true : null;
  });
  const pickup = usePickupRequest(v);
  // How the driver picked up this van, when it's theirs: the drop-off is offered only after it, and the same way.
  const way = usePickupWay(v);
  const whoDid = useWhoDid();
  const holder = useHolder();
  // The damage record: every damage on the van with where it is, when it happened and who had the van.
  const recs = useVanRecords(id);
  const damages = useMemo(() => (v ? buildDamages(v, recs.checks, recs.walks) : []), [v, recs.checks, recs.walks]);
  const [notes, setNotes] = useState<DamageNote[]>([]);
  const orgId = s.org?.id;
  const scope = s.role === 'owner' ? '*' : s.myStations.map((st) => st.id).join(',');
  useEffect(() => {
    if (!orgId || !id || !s.staff || s.mode !== 'firebase') return;
    return watchDamageNotes(orgId, id, scope === '*' ? null : scope ? scope.split(',') : [], setNotes);
  }, [orgId, id, s.staff, s.mode, scope]);
  const [sel, setSel] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ key: string; n: number } | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  // Where the model, the damage section, the list inside it and each damage are, to scroll between them.
  const spots = useRef({ model: 0, list: 0, inner: 0, items: new Map<string, number>() });
  const [editing, setEditing] = useState(false);
  // The page in parts below the van's status and actions: its damage, its record, its drivers, and (owners and the
  // station's fleet managers) its service history and TÜV.
  const [tab, setTab] = useState<'damage' | 'details' | 'history' | 'service'>(openTab === 'details' || openTab === 'history' || openTab === 'service' ? openTab : 'damage');
  const tabTop = useRef(0);
  const [picking, setPicking] = useState(false);
  // Pick-up or drop-off photos or videos still on their way from this phone (lib/outbox.ts).
  const ob = useOutbox();
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // "Ali has this van now. Make it free anyway?" when the page was out of date (cause 3b).
  const [ask, setAsk] = useState<{ text: string; expect: string } | null>(null);
  const act = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k); setErr(null);
    try { await fn(); } catch (e) { setErr(failText(e, `The van page (${k})`)); } finally { setBusy(null); }
  };

  if (!v || !CLS[v.cls]) {
    // The app has every van this person may see (drivers only their own: cause 3a), retired ones too: one it doesn't
    // have is another station's, another company's or no van at all, and reads the same (blind test, cause 5). Without
    // a connection it isn't called gone: this phone may just not have it.
    // Just dropped off from this phone: "You dropped off …" rather than a refusal (blind test, cause 5.5).
    return offline ? <Unavailable offline /> : !s.loaded.vehicles ? <Opening /> : <Unavailable note={done} />;
  }
  const sp = makeSpec(v.cls, v);
  const frames = buildFrames(sp);
  // Drivers pick up and drop off vans themselves where the station allows it.
  const selfOn = !!s.stations.find((st) => st.id === v.stationId)?.selfAssign;
  const canSelf = selfOn && !s.runs(v.stationId) && s.myStations.some((st) => st.id === v.stationId);
  // Who doesn't run this station (drivers) has the short page: no "Start scanning", damage checks or walk-around list.
  // Damage shows on the model and under Damage (product owner, 2026-12-23).
  const driverPage = s.mode === 'firebase' && !s.runs(v.stationId);
  // Makes the van free; refused with a question when someone else has it now (the page was out of date).
  const makeFree = async (expect?: string) => {
    setBusy('end'); setErr(null);
    try {
      await sendCall('assignVan', { orgId: s.org!.id, vehicleId: v.id, driverId: null, expect: expect !== undefined ? expect : v.assignedTo?.assignmentId ?? null },
        { title: t('Make {van} free', { van: vanName(v) }), vehicleId: v.id, vehicleName: vanName(v) });
      setAsk(null);
    } catch (e) {
      const a = askAnyway(e);
      if (a) setAsk(a); else { setAsk(null); setErr(failText(e, 'The van page (end)')); }
    } finally { setBusy(null); }
  };
  const mine = v.assignedTo?.driverId === s.user?.uid;
  const dropping = !!pendingHandover(ob.jobs, s.user?.uid, v.id, 'dropoff');
  const picking2 = !!pendingHandover(ob.jobs, s.user?.uid, v.id, 'pickup');
  // The driver's own van is being dropped off from this phone: this one can be picked up after it (in that order).
  const myVanDropping = !!s.myVan && !!pendingHandover(ob.jobs, s.user?.uid, s.myVan.id, 'dropoff');
  const walks = s.walks.filter((w) => w.vehicleId === v.id);
  const vids = s.videos.filter((x) => x.vehicleId === v.id);
  const checks = s.checks.filter((k) => k.vehicleId === v.id);
  const vanTours = s.tours.filter((t) => t.vehicleId === v.id);
  const vanBuys = s.purchases.filter((p) => p.vehicleId === v.id);
  const perPhoto = (() => { const xs = s.walks.filter((w) => w.cls === v.cls && w.taken && w.totalMs).map((w) => w.totalMs! / w.taken).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)] : 12000; })();
  const est = Math.max(1, Math.round((frames.length * perPhoto) / 60000));
  const makeModel = [v.make, v.model].filter(Boolean).join(' ');
  const selD = sel ? damages.find((d) => d.key === sel) || null : null;
  const showOnVan = (key: string) => {
    setSel(key); setFocus({ key, n: Date.now() });
    scroller.current?.scrollTo({ y: Math.max(0, spots.current.model - 8), animated: true });
  };
  const showInList = (key: string) => {
    const go = () => {
      const at = spots.current;
      scroller.current?.scrollTo({ y: Math.max(0, at.list + at.inner + (at.items.get(key) ?? 0) - 8), animated: true });
    };
    if (tab !== 'damage') { setTab('damage'); setTimeout(go, 120); } else go();
  };
  // A van of another station (or a driver) has no Service tab: a link to it shows Damage.
  const view = tab === 'service' && !s.runs(v.stationId) ? 'damage' : tab;
  const openDetails = () => { setTab('details'); setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, tabTop.current - 8), animated: true }), 80); };

  const checkLibrary = async () => {
    setErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 12, quality: 1, orderedSelection: true });
      if (r.canceled || !r.assets.length) return;
      const assets = r.assets.slice(0, 12).sort((a, b) => (a.fileName || '').localeCompare(b.fileName || '', undefined, { numeric: true }));
      const shots = assets.map((a, i) => ({ n: i + 1, label: `Photo ${i + 1}${a.fileName ? ' (' + a.fileName + ')' : ''}`, uri: a.uri, w: a.width, h: a.height, takenAt: Date.now() }));
      setUpload(t('Uploading {done} of {total}', { done: 0, total: shots.length }));
      const walkId = await saveWalk(s.store!, v, s.user?.uid ?? null, shots, { source: 'library', frames: shots.length, skipped: 0, retakes: 0, totalMs: null },
        (d, total) => setUpload(t('Uploading {done} of {total}', { done: d, total })));
      setUpload(null);
      router.push({ pathname: '/check/[id]', params: { id: 'new', walk: walkId } });
    } catch (e) { setUpload(null); setErr(failText(e, 'Photos from the library for a damage check')); }
  };

  return (
    <Screen scrollRef={scroller} edges={[]}>
      <Stack.Screen options={{ title: vanName(v) }} />
      {/* A van a manager just gave this driver: the pick-up video or photos come first (the notification opens here). */}
      {pickup && !v.retired ? <PickupRequest v={v} a={pickup} /> : <TourCard v={v} />}
      {/* A refuel left half done, or (staff) a driver waiting at the pump for an answer. */}
      <BuyNow v={v} />
      {/* Changes to this van made on this phone and still on their way (no connection): not to be done again. */}
      <PendingChanges vehicleId={v.id} />
      {/* The AI comparison of this driver's pick-up or drop-off photos of this van: the result, or close-ups to take. */}
      <MyHandoverCompare vehicleId={v.id} />
      {/* Checks for drivers due on this van now (the driver who has it, and the station's managers). */}
      <DueChecks v={v} />
      <View style={{ zIndex: 5 }} onLayout={(e) => { spots.current.model = e.nativeEvent.layout.y; }}>
        <Van3D sp={sp} plate={v.plate} dots={damages.map((d) => ({ key: d.key, label: String(d.no), pos: d.pos }))} selected={sel} onSelect={setSel} focus={focus}
          bubble={selD ? <DamageBubble d={selD} history={history.rows} notes={notes} vehicleId={v.id} onClose={() => setSel(null)} onMore={() => showInList(selD.key)} /> : null} />
      </View>
      <View style={{ gap: 6 }}>
        {v.plate ? <Plate big text={v.plate} /> : <T v="h1">{vanName(v)}</T>}
        {v.plate || !s.runs(v.stationId) ? null : <T v="hint" color={c.alert}>{t('No number plate yet. Add it under Details: the plate is how this van is shown everywhere.')}</T>}
        <T v="hint">{[vanAlias(v), makeModel || t(CLS[v.cls].name), s.stations.length > 1 ? s.stationName(v.stationId) : ''].filter(Boolean).join(comma())}</T>
        {v.heightM || v.fuel ? <T v="small">{[v.fuel ? { diesel: t('Diesel'), electric: t('Electric'), petrol: t('Petrol'), hybrid: t('Hybrid'), cng: t('Gas') }[v.fuel] : '',
          v.heightM ? t('{m} m high', { m: v.heightM.toLocaleString(loc(), { maximumFractionDigits: 2 }) }) : ''].filter(Boolean).join(comma())}</T> : null}
      </View>

      {/* What the dashboard showed last: km, fuel or battery, range, warning lights. */}
      {!v.retired || v.dash ? <VanNow v={v} /> : null}
      {/* Drivers: the van is booked at the garage (unless the appointment says not to). Owners and managers have the
          appointments themselves on the Service tab. */}
      {s.staff ? null : <GarageVisitCard v={v} />}

      {done ? <Notice text={done} /> : null}
      {s.runs(v.stationId) && !v.retired ? <Deadlines v={v} d={s.details.find((x) => x.id === v.id)} compact onOpen={openDetails} /> : null}
      {v.retired ? (
        <Card dashed>
          <T v="h3">{t('Retired')}</T>
          <T v="hint">{v.retiredBy
            ? t('Taken out of the fleet {when} by {name}. Its walk-arounds, damage checks and driver history stay.', { when: fmtWhen(v.retiredAt), name: v.retiredBy })
            : t('Taken out of the fleet {when}. Its walk-arounds, damage checks and driver history stay.', { when: fmtWhen(v.retiredAt) })}</T>
        </Card>
      ) : driverPage || pickup ? null : (
        <View style={{ backgroundColor: '#E2FF1C', borderRadius: 4, padding: 14, gap: 8 }}>
          {/* One button; it asks whether to scan with the photos or a video. Not while the pick-up card asks for them. */}
          <ScanChoice v={v} minutes={est} caption={s.mode === 'firebase'
            ? tp(frames.length, 'A walk-around with {n} photo (about {min} min) or one video.', 'A walk-around with {n} photos (about {min} min) or one video.', { min: est })
            : tp(frames.length, '{n} photo for this {cls}, about {min} min. The camera shows the outline to fit for each one.', '{n} photos for this {cls}, about {min} min. The camera shows the outline to fit for each one.', { cls: t(CLS[v.cls].lower), min: est })} />
        </View>
      )}
      {/* Refuel, wash and (owners and the station's managers) parts. */}
      <BuyActions v={v} />

      {s.mode === 'firebase' && !v.retired ? (
        <Card>
          <T v="hint">{t('Driver')}</T>
          {v.assignedTo ? (
            <Pressable disabled={!s.staff && v.assignedTo.driverId !== s.user?.uid} onPress={() => router.push(`/person/${v.assignedTo!.driverId}`)}>
              <T v="h2">{holder(v)}{s.staff ? ` ${fwd()}` : ''}</T>
              <T v="hint">{sinceText(v.assignedTo.since)}</T>
              {kmLine({ ...v.assignedTo, end: null }) ? <T v="small">{kmLine({ ...v.assignedTo, end: null })}</T> : null}
            </Pressable>
          ) : <><T v="h2">{t('Free')}</T><T v="hint">{t('Nobody has this van.')}</T></>}
          {canSelf ? (
            mine ? (dropping || (way && way !== 'todo') ? (
              <View style={{ gap: 8, borderTopWidth: 1, borderColor: c.rule, paddingTop: 10 }}>
                <T v="medium">{t('Drop off')}</T>
                {/* The drop-off photos or video on their way (lib/outbox.ts) instead of the buttons. */}
                {dropping ? <HandoverWaiting vehicleId={v.id} what="dropoff" /> : (
                  <>
                    {/* The way of the pick-up only; photos first where none was asked for (an older handover). */}
                    {way === 'video' ? <VideoHandover v={v} kind="dropoff" title={t('Drop off with a video')} primary />
                      : <Button v="primary" title={tp(frames.length, 'Drop off with {n} photo', 'Drop off with {n} photos')} onPress={() => router.push({ pathname: '/scan/[id]', params: { id: v.id, handover: 'dropoff' } })} />}
                    {way === 'any' ? (
                      <MoreOptions>
                        <VideoHandover v={v} kind="dropoff" title={t('Drop off with a video')} />
                        <T v="small">{t(VIDEO_HOW)}</T>
                      </MoreOptions>
                    ) : null}
                    <T v="small">{way === 'photos' ? t('You picked it up with photos, so drop it off with photos too.')
                      : way === 'video' ? `${t('You picked it up with a video, so drop it off with a video too.')} ${t(VIDEO_HOW)}`
                        : t('A video or the photos are needed to drop it off.')}</T>
                  </>
                )}
              </View>
            ) : null) : picking2 ? (
              <View style={{ gap: 8, borderTopWidth: 1, borderColor: c.rule, paddingTop: 10 }}>
                <T v="medium">{t('Pick up')}</T>
                <HandoverWaiting vehicleId={v.id} what="pickup" />
              </View>
            ) : s.myVan && !myVanDropping ? (
              <T v="small">{t('You have {van}. Drop it off first, with a video or its photos, then you can pick up this one.', { van: vanName(s.myVan) })}</T>
            ) : (
              <View style={{ gap: 8, borderTopWidth: 1, borderColor: c.rule, paddingTop: 10 }}>
                <T v="medium">{t('Pick up')}</T>
                {/* Its last driver didn't drop it off: the same button, photos only (product owner, 28 Dec 2026). */}
                {v.assignedTo ? <T>{t('The last driver didn\'t drop it off. Your fleet manager will be told.')}</T> : null}
                <Button v="primary" title={tp(frames.length, 'Pick up with {n} photo', 'Pick up with {n} photos')}
                  onPress={() => router.push({ pathname: '/scan/[id]', params: { id: v.id, handover: 'pickup', ...(v.assignedTo ? { takeOver: '1', expect: v.assignedTo.assignmentId } : {}) } })} />
                {v.assignedTo ? null : (
                  <>
                    <T v="small">{t('First a video or the photos, so damage that was already there isn\'t put on you. The pick-up goes on the van\'s history under your name.')}</T>
                    <MoreOptions>
                      <VideoHandover v={v} kind="pickup" title={t('Pick up with a video')} />
                      <T v="small">{t(VIDEO_HOW)}</T>
                    </MoreOptions>
                  </>
                )}
              </View>
            )
          ) : s.role === 'driver' && !mine ? <T v="small">{t('Your fleet manager gives out the vans at this station.')}</T> : null}
          {/* The picker stays while it sends its give (it asks there if the van changed meanwhile). */}
          {s.runs(v.stationId) && giving && !picking ? <T v="small">{giving.status === 'failed' ? t('This change stopped. See above for why.') : t('A change to who has this van is waiting to be sent (at the top of this page).')}</T>
            : s.runs(v.stationId) ? (picking ? <DriverPicker v={v} onDone={() => setPicking(false)} /> : ask ? (
              <AnywayAsk free text={ask.text} busy={busy === 'end'} onAnyway={() => makeFree(ask.expect)} onCancel={() => setAsk(null)} />
            ) : (
            <Row>
              <Button small v={v.assignedTo ? 'secondary' : 'primary'} title={v.assignedTo ? t('Give to someone else') : t('Give to a driver')} onPress={() => setPicking(true)} />
              {v.assignedTo ? (
                <ConfirmButton small v="link" title={t('Make the van free')} armedTitle={t('Tap again: the van becomes free')} loading={busy === 'end'} onConfirm={() => { void makeFree(); }} />
              ) : null}
            </Row>
          )) : null}
        </Card>
      ) : null}

      <View onLayout={(e) => { tabTop.current = e.nativeEvent.layout.y; }}>
        <Tabs value={view} onChange={(k) => { setTab(k); router.setParams({ tab: k }); }} items={[['damage', t('Damage'), damages.length], ['details', t('Details'), null], ['history', t('Drivers'), null],
          ...(s.runs(v.stationId) ? [['service', t('Service'), null] as ['service', string, null]] : [])]} />
      </View>

      {view === 'damage' ? (<>
      <View style={{ gap: 8 }} onLayout={(e) => { spots.current.list = e.nativeEvent.layout.y; }}>
        <T v="h2">{damages.length ? t('Damage ({n})', { n: damages.length }) : t('Damage')}</T>
        {damages.length ? <T v="hint">{t('Newest first. The numbers match the dots on the van.')}</T> : null}
        {recs.error ? <T v="hint" color={c.alert}>{recs.error}</T> : null}
        <View onLayout={(e) => { spots.current.inner = e.nativeEvent.layout.y; }}>
          <DamageList damages={damages} history={history.rows} notes={notes} vehicleId={v.id} stationId={v.stationId || null} selected={sel}
            onShow={showOnVan} onLayoutItem={(key, y) => { spots.current.items.set(key, y); }} />
        </View>
      </View>

      {driverPage ? null : (
      <View style={{ gap: 8 }}>
        <T v="h2">{t('Damage checks')}</T>
        {s.mode === 'firebase' ? (
          <>
            <T v="hint">{t('Run one from a walk-around below, or check photos you already have.')}</T>
            {!v.retired ? <Button title={upload || t('Check photos from your library')} loading={!!upload} disabled={!!upload} onPress={checkLibrary} /> : null}
          </>
        ) : <T v="hint">{t('Damage checks need the Firebase backend.')}</T>}
        {err ? <T v="hint" color={c.alert}>{err}</T> : null}
        {checks.slice(0, 6).map((k) => {
          const dmg = k.spots.filter((p) => p.verdict?.verdict === 'damage').length;
          // "0 damage" would be wrong while spots are unchecked (blind test, 28 Dec 2026).
          const open = dmg ? 0 : openSpots(k);
          const unchecked = !open ? '' : k.status === 'checking' ? tp(open, '{n} spot to check', '{n} spots to check') : tp(open, '{n} spot not checked', '{n} spots not checked');
          return (
            <Pressable key={k.id} onPress={() => router.push(`/check/${k.id}`)} style={{ backgroundColor: c.paper, ...frame(c), padding: 12, gap: 4 }}>
              <Row>
                <T v="h3" style={{ flex: 1 }}>{reviewResult(k) ?? (k.auto ? tp(k.spots.length, 'AI comparison: {n} spot to review', 'AI comparison: {n} spots to review')
                  : unchecked || tp(k.spots.length, '{n} spot, {dmg} damage by the AI', '{n} spots, {dmg} damage by the AI', { dmg }))}</T>
                <CheckPill status={k.status} />
              </Row>
              <T v="hint">{capital([(k.auto ? whoDid(k.walkBy) : whoDid(k.createdBy, k.createdByName)) || '', tp(k.photos, '{n} photo', '{n} photos'), !unchecked && uncheckedSpots(k) ? tp(uncheckedSpots(k), '{n} spot not checked', '{n} spots not checked') : '', s.seesAiStats && k.pass1 ? t('found in {time}', { time: secs(k.pass1.ms) }) : '', s.seesAiStats && k.pass1 ? usd((k.pass1?.cost || 0) + (k.pass2?.cost || 0)) : '', fmtWhen(k.createdAt)].filter(Boolean).join(comma()))}</T>
            </Pressable>
          );
        })}
      </View>
      )}

      {vids.length ? (
        <View style={{ gap: 8 }}>
          <T v="h2">{t('Videos')}</T>
          {vids.slice(0, 6).map((x) => <VideoRow key={x.id} v={x} />)}
        </View>
      ) : null}

      {driverPage ? null : (
      <View style={{ gap: 8 }}>
        <T v="h2">{t('Walk-arounds')}</T>
        {!walks.length ? <T v="hint">{t('No walk-around yet. Start one above.')}</T> : null}
        {walks.slice(0, 8).map((w) => {
          // What its reviewed checks found, in the words of "Damage checks" above: the comparison's and those started by
          // hand (blind test, 29 Dec 2026, F01). "Reviewed" only when none of them still waits.
          const its = s.staff ? recs.checks.filter((k) => k.walkId === w.id) : [];
          const result = reviewsResult(its);
          const status = (['submitted', 'checking'] as const).find((x) => its.some((k) => k.status === x)) || 'reviewed';
          // The comparison's check, still to review. Not on this phone yet: nothing is said about it, rather than asking
          // for a review that may be done.
          const cmpK = w.cmp?.checkId ? its.find((k) => k.id === w.cmp!.checkId) : null;
          const toReview = cmpK === null || (!!cmpK && cmpK.status !== 'reviewed');
          return (
          <Pressable key={w.id} onPress={() => router.push(`/walk/${w.id}`)} style={{ backgroundColor: c.paper, ...frame(c), padding: 12, gap: 2 }}>
            {/* "You – 30 Nov", never a lower-case "you" starting the line (blind QA of cause 5, round 1). */}
            <T v="h3">{capital([whoDid(w.createdBy), fmtWhen(w.createdAt)].filter(Boolean).join(' – '))}</T>
            <T v="hint">{[tp(w.frames, '{taken} of {n} photo', '{taken} of {n} photos', { taken: w.taken }), w.totalMs ? mmss(w.totalMs) : '',
              w.source === 'library' ? t('from library') : tp(w.retakes, '{n} retake', '{n} retakes'),
              w.chosen ? t('Chosen photos') : '',
              // The automatic comparison, for the station's staff (drivers scan; the fleet manager decides).
              s.staff && toReview && w.cmp?.status === 'done' && w.cmp.found + w.cmp.unsure ? tp(w.cmp.found + w.cmp.unsure, 'AI comparison: {n} spot to review', 'AI comparison: {n} spots to review') : '',
            ].filter(Boolean).join(comma())}</T>
            {result ? <Row style={{ marginTop: 4 }}><T v="medium" style={{ flex: 1 }}>{result}</T><CheckPill status={status} /></Row> : null}
          </Pressable>
          );
        })}
      </View>
      )}
      </>) : null}

      {view === 'history' && vanTours.length ? (
        <View style={{ gap: 8 }}>
          <T v="h2">{t('Tours')}</T>
          <T v="hint">{s.role === 'driver' ? t('Your tours with this van, from the dashboard photos.') : t('From the dashboard photos at the start and end of each tour, newest first.')}</T>
          <Card>
            {vanTours.slice(0, 10).map((tour, i) => (
              <View key={tour.id} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.rule, paddingTop: i ? 8 : 0 }}><TourLine t={tour} show="driver" /></View>
            ))}
          </Card>
        </View>
      ) : null}
      {view === 'history' && vanBuys.length ? (
        <View style={{ gap: 8 }}>
          <T v="h2">{t('Fuel, wash and parts')}</T>
          <T v="hint">{s.role === 'driver' ? t('Yours for this van.') : t('Every refuel, wash and parts purchase, with the ones refused or given up. Kept for good.')}</T>
          <Card style={{ paddingVertical: 6 }}>{vanBuys.slice(0, 15).map((p, i) => <BuyRow key={p.id} p={p} show="driver" first={i === 0} />)}</Card>
        </View>
      ) : null}
      {view === 'history' ? (s.mode === 'firebase' ? (
        <View style={{ gap: 8 }}>
          <T v="h2">{t('Drivers of this van')}</T>
          {/* A van's records go with it when it moves (1 Dec 2026), so its managers see everyone who had it. */}
          <Card><HistoryList rows={history.rows} error={history.error} show="driver" empty={s.role === 'driver' ? t('You haven\'t had this van yet.') : t('Nobody has had this van yet.')} /></Card>
        </View>
      ) : <Card dashed><T v="hint">{t('The drivers of each van need the Firebase backend.')}</T></Card>) : null}
      {view === 'history' ? <VanMoves vehicleId={v.id} /> : null}

      {/* Service history and the TÜV: owners and this station's fleet managers only (costs are in it). */}
      {view === 'service' && s.runs(v.stationId) ? <VanService v={v} /> : null}

      {view === 'details' && s.mode === 'firebase' ? <VanRoutines v={v} /> : null}
      {view === 'details' ? <VanRecord v={v} /> : null}
      {view === 'details' && s.runs(v.stationId) ? (
        <View style={{ gap: 6 }}>
          <T v="h3">{t('Body')}</T>
          <Row gap={6}>{attrPills(sp, v, undefined).map((p) => <Pill key={p} text={t(p)} />)}</Row>
          <T v="small">{t('Sets the photo frames of a walk-around. Change it under Plate, name and type.')}</T>
        </View>
      ) : null}

      {view !== 'details' || !s.runs(v.stationId) ? null : retiring || moving ? <Waiting j={(retiring || moving)!} above /> : editing ? <EditVehicle v={v} onDone={() => setEditing(false)} /> : (
        <Row>
          {!v.retired ? <Button title={t('Plate, name and type')} onPress={() => setEditing(true)} /> : null}
          {s.mode === 'local' ? (
            <ConfirmButton v="danger" title={t('Remove from fleet')} armedTitle={t('Tap again to remove')} onConfirm={async () => {
              try { await s.store!.vehicles.remove(v.id); router.back(); } catch (e) { setErr(failText(e, 'Removing the vehicle')); }
            }} />
          ) : v.retired ? (
            <Button title={t('Bring back into the fleet')} loading={busy === 'retire'} onPress={() => act('retire', () => sendCall('retireVan', { orgId: s.org!.id, vehicleId: v.id, expect: v.assignedTo?.assignmentId ?? null, restore: true }, { title: t('Bring {van} back into the fleet', { van: vanName(v) }), vehicleId: v.id, vehicleName: vanName(v) }))} />
          ) : (
            <ConfirmButton v="danger" title={t('Retire van')} armedTitle={t('Tap again to retire')} loading={busy === 'retire'}
              onConfirm={() => act('retire', () => sendCall('retireVan', { orgId: s.org!.id, vehicleId: v.id, expect: v.assignedTo?.assignmentId ?? null }, { title: t('Retire {van}', { van: vanName(v) }), vehicleId: v.id, vehicleName: vanName(v) }))} />
          )}
        </Row>
      )}
      {view === 'details' && s.runs(v.stationId) && s.mode === 'firebase' && !v.retired && !editing ? (
        <T v="small">{t('Retiring takes a van out of the fleet (sold, returned, written off). Vans are never deleted: their checks and driver history stay.')}</T>
      ) : null}
      {s.mode === 'local' ? <Notice text={t('Saved on this phone only until Firebase is connected.')} /> : null}
    </Screen>
  );
}

function EditVehicle({ v, onDone }: { v: Vehicle; onDone: () => void }) {
  const holder = useHolder();
  const s = useSession();
  const c = useColors();
  const [name, setName] = useState(v.name);
  const [plate, setPlate] = useState(v.plate || '');
  const [cls, setCls] = useState(v.cls);
  const sl = v.slideL === 'yes' && v.slideR === 'yes' ? 'both' : v.slideL === 'yes' ? 'left' : v.slideR === 'yes' ? 'right' : v.slideL === 'no' && v.slideR === 'no' ? 'none' : 'unknown';
  const [slide, setSlide] = useState(sl);
  const [rear, setRear] = useState<RearKind>(v.rear !== 'unknown' ? (v.rear as RearKind) : CLS[v.cls].rear);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [station, setStation] = useState(v.stationId || s.stations[0]?.id || '');
  const save = async () => {
    const pk = plateKey(plate);
    if (!pk) { setErr(t('Enter the number plate: it\'s how this van is shown everywhere.')); return; }
    const same = s.vehicles.find((x) => x.id !== v.id && plateKey(x.plate) === pk);
    if (same) { setErr(t('{plate} is already in your fleet.', { plate: vanName(same) })); return; }
    const sd = ({ right: ['no', 'yes'], left: ['yes', 'no'], both: ['yes', 'yes'], none: ['no', 'no'], unknown: ['unknown', 'unknown'] } as const)[slide as 'right'];
    const vans = !!SLIDE_BODIES[CLS[cls].body];
    setBusy(true);
    try {
      await s.store!.vehicles.update(v.id, {
        name: name.trim().slice(0, 60), plate: tidyPlate(plate), cls, rear,
        slideL: vans ? sd[0] : 'no', slideR: vans ? sd[1] : 'no',
        ...(CLS[cls].body !== CLS[v.cls].body ? { roof: 'unknown' as const } : {}),
      });
      // Moving to another station ends the van's assignment (its driver stays at theirs): done on the server.
      if (station && station !== v.stationId) {
        await sendCall('moveVan', { orgId: s.org!.id, vehicleId: v.id, stationId: station, expect: v.assignedTo?.assignmentId ?? null }, { title: t('Move {van} to {station}', { van: vanName(v), station: s.stationName(station) }), vehicleId: v.id, vehicleName: vanName(v) });
      }
      onDone();
    } catch (e) { setErr(e instanceof AiError ? e.message : t('Couldn\'t save the changes.')); } finally { setBusy(false); }
  };
  return (
    <Card>
      <T v="h2">{t('Edit vehicle')}</T>
      <Field label={t('Number plate')} value={plate} onChangeText={(x) => setPlate(x.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={14} />
      <Field label={t('Own name or fleet number')} hint={t('optional')} value={name} onChangeText={setName} maxLength={60} />
      <T v="medium">{t('Type')}</T>
      <Row>{CLASSES.map((k) => <Chip key={k.id} text={t(k.name)} on={k.id === cls} onPress={() => { setCls(k.id); if (CLS[k.id].body !== CLS[cls].body) { setRear(k.rear); setSlide('unknown'); } }} />)}</Row>
      <T v="hint">{t('Changing the type changes the photo frames.')}</T>
      {SLIDE_BODIES[CLS[cls].body] ? (
        <><T v="medium">{t('Sliding doors')}</T>
          <Row>{([['right', t('Right side')], ['left', t('Left side')], ['both', t('Both sides')], ['none', t('None')], ['unknown', t('Not sure')]] as const).map(([k, label]) => <Chip key={k} text={label} on={slide === k} onPress={() => setSlide(k)} />)}</Row></>
      ) : null}
      {s.role === 'owner' && s.stations.length > 1 ? (
        <><T v="medium">{t('Station')}</T><Row>{s.stations.map((st) => <Chip key={st.id} text={st.name} on={st.id === station} onPress={() => setStation(st.id)} />)}</Row>
          {station !== v.stationId && v.assignedTo ? <T v="hint" color={c.alert}>{t('{name} stays at {station}, so the van becomes free.', { name: holder(v), station: s.stationName(v.stationId) })}</T> : null}</>
      ) : null}
      <T v="medium">{t('Rear')}</T>
      <Row>{(Object.keys(REAR_PILL) as RearKind[]).map((k) => <Chip key={k} text={t(REAR_PILL[k])} on={rear === k} onPress={() => setRear(k)} />)}</Row>
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      <Row><Button v="primary" title={t('Save changes')} loading={busy} onPress={save} /><Button v="link" title={t('Cancel')} onPress={onDone} /></Row>
    </Card>
  );
}
