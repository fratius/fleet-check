import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Button, Card, Chip, Notice, PageHead, Pill, Plate, Row, Screen, SearchBox, Svg, T, fmtWhen, useColors, frame } from '@/components/ui';
import { sinceText } from '@/components/history';
import { Notifications, PickupRequest, usePickupRequest } from '@/components/pickup';
import { TourCard, kmText } from '@/components/dash';
import { BuyButtons, MyOpenBuy } from '@/components/buy';
import { MyHandoverCompare } from '@/components/compare';
import { ScanChoice } from '@/components/scanchoice';
import { DueChecks, dueOn } from '@/components/routines';
import { isOpen } from '@/lib/stats';
import { CLS, makeSpec } from '@/lib/frames';
import { SIDES } from '@/lib/looks/pictures';
import { keepPictures } from '@/components/van3d';
import { useHolder, useWhoDid } from '@/lib/names';
import { deadlines } from '@/lib/fleet';
import { comma, fwd, t, tp } from '@/lib/i18n';
import { apptState, visitOf, visitWhen } from '@/lib/service';
import { TWO_COLUMNS, TWO_FROM, usePageWidth, useRail } from '@/lib/layout';
import { useSession } from '@/lib/session';
import { ROLE_NAME, newDamage, type Check } from '@/lib/types';
import { plateKey, vanAlias, vanMatches, vanName } from '@/lib/vans';

export default function Fleet() {
  const s = useSession();
  const c = useColors();
  const [only, setOnly] = useState<string | null>(null);
  const [show, setShow] = useState<'all' | 'free' | 'taken' | 'retired'>('all');
  const [query, setQuery] = useState('');
  // A van a manager gave this driver that still needs its pick-up video or photos.
  const pickup = usePickupRequest(s.myVan);
  const whoDid = useWhoDid();
  const holder = useHolder();
  const rail = useRail();
  const pageWidth = usePageWidth();
  const selfOn = (stationId: string | null | undefined) => !!s.stations.find((st) => st.id === stationId)?.selfAssign;
  const canDrop = !!s.myVan && selfOn(s.myVan.stationId) && !s.runs(s.myVan.stationId);
  const showStations = s.myStations.length > 1;
  const here = s.vehicles.filter((v) => !only || v.stationId === only);
  const active = here.filter((v) => !v.retired);
  const free = active.filter((v) => !v.assignedTo);
  const taken = active.filter((v) => v.assignedTo);
  const retired = here.filter((v) => v.retired);
  const tracking = s.mode === 'firebase' && s.staff;
  // Searching looks through every van of the chosen station, retired ones too (product owner, 2026-11-23).
  const searching = !!plateKey(query);
  const vans = searching ? (tracking ? here : active).filter((v) => vanMatches(v, query))
    : !tracking ? active : show === 'free' ? free : show === 'taken' ? taken : show === 'retired' ? retired : active;
  const count = active.length;
  const canAdd = s.staff && (s.role === 'owner' || s.myStations.some((st) => s.runs(st.id)));
  const where = s.mode === 'local' ? t('Test mode, saved on this phone')
    : [s.org?.name, s.role === 'owner' ? (s.stations.length === 1 ? s.stations[0].name : tp(s.stations.length, '{n} station', '{n} stations')) : s.myStations.map((st) => st.name).join(comma())].filter(Boolean).join(comma());

  // The driver's last van, when the fleet manager or owner gave it to someone else or made it free in the last day.
  const lastMine = s.staff ? null : s.assignments.filter((a) => a.driverId === s.user?.uid).sort((a, b) => (b.end ?? Infinity) - (a.end ?? Infinity))[0];
  const lostVan = lastMine && lastMine.end != null && Date.now() - lastMine.end < 24 * 3600_000 && lastMine.endedBy !== s.user?.uid
    && (lastMine.endReason === 'reassigned' || lastMine.endReason === 'ended') ? lastMine : null;
  // A tour of mine still open on a van I no longer have (dropped off before the end photo).
  const myOpen = s.tours.find((x) => isOpen(x) && x.driverId === s.user?.uid && x.vehicleId !== s.myVan?.id);
  const tourElsewhere = myOpen ? s.vehicles.find((v) => v.id === myOpen.vehicleId) || null : null;
  // With the tour card on top, the "Your van" card steps back to plain paper.
  const touring = s.mode === 'firebase' && !!s.org?.dashScans && !!s.myVan && !pickup;
  // Latest check per van, for the status line.
  const lastCheck = new Map<string, Check>();
  s.checks.forEach((k) => { if (!lastCheck.has(k.vehicleId)) lastCheck.set(k.vehicleId, k); });

  // The sides of these vans, kept ahead for when there's no connection (components/van3d.tsx).
  const looks = s.vehicles.filter((v) => CLS[v.cls] && !v.retired).map((v) => makeSpec(v.cls, v).look);
  useEffect(() => { keepPictures(looks); }, [[...new Set(looks.map((l) => l.id))].sort().join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a computer the vans stand two to a row, where there's room and more than one van.
  const two = rail && pageWidth >= TWO_FROM && here.length > 1;
  const inColumns = (cards: React.ReactNode) => (two ? <View style={TWO_COLUMNS}>{cards}</View> : cards);

  return (
    <Screen style={two ? { maxWidth: 1100 } : undefined}>
      <PageHead title={s.staff ? t('Fleet') : t('Vans')}
        hint={<T v="hint">{where}{s.loaded.vehicles ? `${comma()}${tp(count, '{n} van', '{n} vans')}` : ''}</T>}
        action={canAdd ? <Button small title={t('Add vehicle')} onPress={() => router.push('/add')} /> : null} />
      {/* Search: the list follows each letter typed. */}
      {s.loaded.vehicles && here.length ? (
        <SearchBox value={query} onChange={setQuery} placeholder={t('Search by plate or fleet number')} label={t('Search vans')} caps />
      ) : null}
      {searching ? <T v="hint">{vans.length ? tp(vans.length, '{n} van matches', '{n} vans match') : t('No van matches {q}.', { q: query.trim() })}</T> : null}
      {s.creator && s.role === 'owner' && !s.companies.some((x) => x.id === s.org?.id) ? <Notice text={t('You\'re viewing {company} as the app creator.', { company: s.org?.name })} /> : null}
      {s.dataError ? <Notice tone="bad" text={s.dataError} /> : null}
      {showStations ? (
        <Row>
          <Chip text={t('All stations')} on={!only} onPress={() => setOnly(null)} />
          {s.myStations.map((st) => <Chip key={st.id} text={st.name} on={only === st.id} onPress={() => setOnly(st.id)} />)}
        </Row>
      ) : null}
      {/* The tour comes first when there is one to start or end (a dashboard photo, where the owner turned it on). */}
      {s.myVan && !pickup ? <TourCard v={s.myVan} compact /> : null}
      {tourElsewhere ? <TourCard v={tourElsewhere} compact /> : null}
      {/* A refuel, wash or parts purchase left half done (the app was closed at the pump). */}
      <MyOpenBuy />
      {/* The AI comparison of the driver's newest pick-up or drop-off photos: the result, or close-ups to take. */}
      <MyHandoverCompare />
      {/* Checks for drivers due on the driver's van now. */}
      {s.myVan && !pickup ? <DueChecks v={s.myVan} /> : null}
      {s.myVan && pickup ? <PickupRequest v={s.myVan} a={pickup} compact /> : s.myVan ? (
        <Pressable onPress={() => router.push(`/vehicle/${s.myVan!.id}`)}
          style={touring ? { backgroundColor: c.paper, ...frame(c), padding: 14, gap: 4 } : { backgroundColor: '#E2FF1C', borderRadius: 4, padding: 14, gap: 4 }}>
          <T v="medium" color={touring ? undefined : '#000'}>{t('Your van')}</T>
          <T v="h2" color={touring ? undefined : '#000'}>{vanName(s.myVan)}{vanAlias(s.myVan) ? `${comma()}${vanAlias(s.myVan)}` : ''} {fwd()}</T>
          <T v="small" color={touring ? undefined : '#000'}>{sinceText(s.myVan.assignedTo!.since)}</T>
          <Row>
            <ScanChoice v={s.myVan} small onMarker={!touring} />
            <BuyButtons v={s.myVan} />
            {canDrop ? <Button small title={t('Drop off')} onPress={() => router.push(`/vehicle/${s.myVan!.id}`)} /> : null}
          </Row>
        </Pressable>
      ) : null}
      {!s.staff ? <Notifications prompt /> : null}
      {/* Their van given to someone else or made free (in the last day): said here too, not only in a notification,
          which a phone with notifications off never shows (blind test, 26 Nov 2026, cause 3b). */}
      {!s.staff && !s.myVan && lostVan ? (
        <Card>
          <T v="h3">{t('{van} isn\'t yours any more', { van: s.vanName(lostVan) })}</T>
          <T v="body">{lostVan.endReason === 'reassigned' ? t('It was given to another driver.') : t('It was made free.')}</T>
        </Card>
      ) : null}
      {/* Drivers see only their own van (blind test, 26 Nov 2026, cause 3a): another van is picked up by its plate. */}
      {!s.staff && !s.myVan && s.mode === 'firebase' && s.loaded.vehicles && s.loaded.stations ? (s.myStations.some((st) => st.selfAssign) ? (
        <View style={{ backgroundColor: '#E2FF1C', borderRadius: 4, padding: 14, gap: 8 }}>
          <T v="h2" color="#000">{t('Pick up a van')}</T>
          <T color="#000">{t('Take a photo of the number plate of the van you were told to take, or type it. Then walk around it with the camera.')}</T>
          <Button v="primary" wide title={t('Pick up a van')} onPress={() => router.push('/pickup')} />
        </View>
      ) : <Notice text={t('You don\'t have a van now. Your fleet manager gives you one.')} />) : null}
      {s.mode === 'firebase' && s.user ? (
        <Button small v="link" title={s.staff ? t('Your own van history') : t('Your record, tours and vans')} onPress={() => router.push(`/person/${s.user!.uid}`)} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {tracking && s.loaded.vehicles && count + retired.length && !searching ? (
        <Row>
          <Chip text={t('All ({n})', { n: active.length })} on={show === 'all'} onPress={() => setShow('all')} />
          <Chip text={t('Free ({n})', { n: free.length })} on={show === 'free'} onPress={() => setShow('free')} />
          <Chip text={t('With a driver ({n})', { n: taken.length })} on={show === 'taken'} onPress={() => setShow('taken')} />
          {retired.length ? <Chip text={t('Retired ({n})', { n: retired.length })} on={show === 'retired'} onPress={() => setShow('retired')} /> : null}
        </Row>
      ) : null}
      {tracking && s.loaded.vehicles && count && !vans.length && !searching ? (
        <T v="hint">{show === 'free' ? t('Every van has a driver.') : show === 'taken' ? t('No van has a driver yet. Open a van to give it to one.') : t('Nothing here.')}</T>
      ) : null}
      {!s.loaded.vehicles ? <ActivityIndicator color={c.ink} style={{ marginTop: 24 }} /> : null}
      {s.loaded.vehicles && !count && s.staff ? (
        <Card dashed>
          {canAdd ? (
            <>
              <T v="hint">{t('No vans here yet. Add one by scanning it or picking its type. Each van keeps its own photo frames, walk-arounds and damage record.')}</T>
              <Row>
                <Button v="primary" title={t('Add vehicle')} onPress={() => router.push('/add')} />
                {s.mode === 'firebase' ? <Button title={t('Upload your fleet list')} onPress={() => router.push('/bulk')} /> : null}
              </Row>
            </>
          ) : (
            <T v="hint">{s.myStations.length ? t('No vans at {stations} yet. Your fleet manager adds them.', { stations: s.myStations.map((st) => st.name).join(comma()) })
              : t('You\'re signed in as {role} but not at a station yet. Ask your fleet manager to add you to one.', { role: t(ROLE_NAME[s.role || 'driver']) })}</T>
          )}
        </Card>
      ) : null}
      {inColumns(vans.map((v) => {
        if (!CLS[v.cls]) return null;
        const sp = makeSpec(v.cls, v);
        const last = s.walks.find((w) => w.vehicleId === v.id);
        const k = lastCheck.get(v.id);
        const damages = s.checks.filter((x) => x.vehicleId === v.id).reduce((n, x) => n + newDamage(x).length, 0);
        // Inspections, service, tax, insurance and contract end: owners and managers only.
        const due = s.runs(v.stationId) && !v.retired ? deadlines(v, s.details.find((d) => d.id === v.id)).filter((x) => x.state !== 'ok') : [];
        const badges = [
            tracking && !v.retired && !v.assignedTo ? <Pill key="p0" v="good" text={t('Free')} /> : null,
            v.retired ? <Pill key="p1" v="muted" text={t('Retired')} /> : null,
            !tracking && v.assignedTo?.driverId === s.user?.uid ? <Pill key="p2" v="solid" text={t('Your van')} /> : null,
            !tracking && s.mode === 'firebase' && selfOn(v.stationId) && v.assignedTo?.driverId !== s.user?.uid ? <Pill key="p3" v={v.assignedTo ? 'muted' : 'good'} text={v.assignedTo ? t('In use') : t('Free')} /> : null,
            k?.status === 'submitted' ? <Pill key="p4" v="amber" text={t('Waiting for review')} /> : null,
            k?.status === 'checking' ? <Pill key="p5" v="muted" text={t('Close-ups pending')} /> : null,
            dueOn(v).length ? <Pill key="p6" v="amber" text={tp(dueOn(v).length, '{n} check to do', '{n} checks to do')} /> : null,
            v.dash?.warnings?.length && Date.now() - v.dash.at < 7 * 86_400_000 ? <Pill key="p7" v="bad" text={tp(v.dash.warnings.length, '{n} warning light', '{n} warning lights')} /> : null,
            damages ? <Pill key="p8" v="bad" text={tp(damages, '{n} approved damage', '{n} approved damages')} /> : null,
            visitOf(v) ? <Pill key="p9" v={apptState(visitOf(v)!).soon ? 'amber' : 'muted'} text={t('Garage: {when}', { when: apptState(visitOf(v)!).v === 'bad' ? visitWhen(visitOf(v)!) : apptState(visitOf(v)!).text })} /> : null,
            due[0] ? <Pill key="p10" v={due[0].state === 'overdue' ? 'bad' : 'amber'} text={due[0].state === 'overdue' ? t('{label} overdue', { label: t(due[0].label) }) : t('{label} {when}', { label: t(due[0].label), when: t(due[0].note) })} /> : null,
            due.length > 1 ? <Pill key="p11" v="muted" text={tp(due.length - 1, '{n} more due', '{n} more due')} /> : null,
        ].filter(Boolean);
        return (
          <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={`${vanName(v)}${comma()}${t(CLS[v.cls].name)}`} onPress={() => router.push(`/vehicle/${v.id}`)}
            style={({ pressed }) => ({ gap: 8, backgroundColor: c.paper, ...frame(c), padding: 12, opacity: pressed ? 0.8 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={SIDES[sp.look.id]} style={{ width: 104, height: 49 }} contentFit="contain" loading="eager" />
              <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
                {v.plate ? <Plate text={v.plate} /> : <T v="h3" numberOfLines={2}>{vanName(v)}</T>}
                {vanAlias(v) || v.make || v.model ? <T v="small" numberOfLines={1}>{[vanAlias(v), [v.make, v.model].filter(Boolean).join(' ')].filter(Boolean).join(comma())}</T> : null}
                {/* The km on its latest dashboard photo (refuels count too). */}
                <T v="medium" style={{ fontSize: 15 }}>{[v.dash ? kmText(v.dash.km) : t('No km yet'), showStations ? s.stationName(v.stationId) : ''].filter(Boolean).join(comma())}</T>
                {tracking && !v.retired ? (
                  // A long name wraps, and "since …" stays (a name without spaces was cut with "…": blind QA of cause 4, round 1).
                  <T v="medium" style={{ fontSize: 14 }}>{v.assignedTo ? `${holder(v)}${comma()}${sinceText(v.assignedTo.since)}` : t('Free')}</T>
                ) : null}
                <T v="hint">{last ? (whoDid(last.createdBy) ? t('Last walk-around {when}, by {name}', { when: fmtWhen(last.createdAt), name: whoDid(last.createdBy) }) : t('Last walk-around {when}', { when: fmtWhen(last.createdAt) })) : t('No walk-around yet')}</T>
              </View>
              <T v="h2" color={c.ink2}>{fwd()}</T>
            </View>
            {/* The badges under the picture, across the whole card: a long word ("Versicherungsverlängerung") fits whole. */}
            {badges.length ? <Row gap={6}>{badges}</Row> : null}
          </Pressable>
        );
      }))}
    </Screen>
  );
}
