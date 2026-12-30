import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckPill, CompareCard, DriverCompareCard, useCheck } from '@/components/compare';
import { KeepCard, useMediaGone } from '@/components/keep';
import { Button, Card, Pill, Row, Screen, ZoomPhoto, Stat, Stats, T, fmtWhen, mmss, secs, usd, useColors, frame } from '@/components/ui';
import { reviewResult } from '@/lib/compare';
import { openSpots, uncheckedSpots } from '@/lib/damage';
import { comma, t, tp } from '@/lib/i18n';
import { usePageWidth } from '@/lib/layout';
import { useWhoDid } from '@/lib/names';
import { watchWalk } from '@/lib/people';
import { Opening, Unavailable, useOffline } from '@/components/unavailable';
import { useSession } from '@/lib/session';
import type { Walkaround } from '@/lib/types';

export default function WalkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSession();
  const whoDid = useWhoDid();
  const c = useColors();
  const gone = useMediaGone();
  const width = usePageWidth();
  const loadedW = s.walks.find((x) => x.id === id);
  // Older walk-arounds (linked from a van's history) and any opened by a link aren't among the ones the app keeps
  // loaded: asked for at once, so a refusal shows within seconds (blind test, cause 5).
  const [older, setOlder] = useState<Walkaround | null | undefined>(undefined);
  // A double tap opens one check, not two (blind test, 28 Dec 2026; MUST 14.4).
  const openedAt = useRef(0);
  const offline = useOffline();
  const orgId = s.org?.id;
  useEffect(() => {
    if (loadedW || !orgId || s.mode !== 'firebase') return;
    return watchWalk(orgId, id, setOlder);
  }, [loadedW, orgId, id, s.mode]);
  const w = loadedW || older;
  // The comparison's check, also of a walk-around older than the checks the app keeps loaded: for the staff and the
  // driver who took the photos, never for a driver looking at someone else's.
  const compared = useCheck(w && (s.staff || (!!s.user && w.createdBy === s.user.uid)) ? w.cmp?.checkId : null);
  if (!w) return older === null || (s.mode !== 'firebase' && s.loaded.walks) ? <Unavailable /> : offline ? <Unavailable offline /> : <Opening />;
  const kept = s.checks.filter((k) => k.walkId === w.id);
  const checks = compared && !kept.some((k) => k.id === compared.id) ? [...kept, compared] : kept;
  const tile = (Math.min(width, 760) - 32 - 20) / 3;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: w.handover ? (w.handover.kind === 'pickup' ? t('Pick-up photos') : t('Drop-off photos')) : t('Walk-around') }} />
      <View style={{ gap: 4 }}>
        <T v="hint">{(() => {
          const what = w.handover ? (w.handover.kind === 'pickup' ? t('Pick-up photos') : t('Drop-off photos')) : w.source === 'library' ? t('Photos from the library') : t('Walk-around');
          const who = whoDid(w.createdBy);
          return who ? t('{what}, {van}, by {who}', { what, van: s.vanName(w), who }) : t('{what}, {van}', { what, van: s.vanName(w) });
        })()}</T>
        <T v="h1">{fmtWhen(w.createdAt)}</T>
        {w.chosen ? <Row><Pill v="amber" text={t('Chosen photos')} /></Row> : null}
      </View>
      <Stats>
        <Stat value={w.totalMs ? mmss(w.totalMs) : '–'} label={t('total time')} />
        <Stat value={`${w.taken}/${w.frames}`} label={w.skipped ? tp(w.skipped, 'photos, {n} skipped', 'photos, {n} skipped') : t('photos')} />
        <Stat value={String(w.retakes)} label={t('retakes')} />
      </Stats>
      <CompareCard w={w} />
      <DriverCompareCard w={w} />
      <KeepCard kind="walk" id={w.id} createdAt={w.createdAt} stationId={w.stationId} keepUntil={w.keepUntil} keepMark={w.keepMark} keepDamage={w.keepDamage} mediaDeletedAt={w.mediaDeletedAt}
        newest={w.source === 'camera' && !s.org?.closed && !s.vehicles.find((v) => v.id === w.vehicleId)?.retired
          && !s.walks.some((x) => x.vehicleId === w.vehicleId && x.source === 'camera' && x.createdAt > w.createdAt && x.id !== w.id)} />
      {/* Only the driver who took the photos, or the station's staff, checks them (the server refuses anyone else). */}
      {s.mode === 'firebase' && (gone(w.mediaDeletedAt) || !(s.runs(w.stationId) || s.tryOut || (!!s.user && w.createdBy === s.user.uid))) ? null : s.mode === 'firebase' ? (
        <View style={{ backgroundColor: '#E2FF1C', borderRadius: 4, padding: 14, gap: 8 }}>
          <Button v="primary" wide title={checks.length ? t('Check for damage again') : t('Check for damage')}
            onPress={() => {
              if (Date.now() - openedAt.current < 1000) return;
              openedAt.current = Date.now();
              router.push({ pathname: '/check/[id]', params: { id: 'new', walk: w.id } });
            }} />
          <T v="medium" color="#000" style={{ fontSize: 14 }}>{t('The AI marks possible damage, then asks for close-ups of each spot.')}</T>
        </View>
      ) : <T v="hint">{t('Damage checks need the Firebase backend.')}</T>}
      {checks.map((k) => {
        const result = reviewResult(k);
        const dmg = k.spots.filter((p) => p.verdict?.verdict === 'damage').length;
        const open = dmg ? 0 : openSpots(k);
        const unchecked = !open ? '' : k.status === 'checking' ? tp(open, '{n} spot to check', '{n} spots to check') : tp(open, '{n} spot not checked', '{n} spots not checked');
        return (
          <Pressable key={k.id} onPress={() => router.push(`/check/${k.id}`)} style={{ backgroundColor: c.paper, ...frame(c), padding: 12, gap: 2 }}>
            <Row>
              <T v="h3" style={{ flex: 1 }}>{result ?? (k.auto ? tp(k.spots.length, 'AI comparison: {n} spot to review', 'AI comparison: {n} spots to review')
                : unchecked ? t('Damage check') + comma() + unchecked : tp(k.spots.length, 'Check: {n} spot, {dmg} damage', 'Check: {n} spots, {dmg} damage', { dmg }))}</T>
              {result ? <CheckPill status="reviewed" /> : null}
            </Row>
            <T v="hint">{[s.seesAiStats && k.pass1 ? t('found in {time}', { time: secs(k.pass1.ms) }) : '', s.seesAiStats && k.pass1 ? t('{cost} est.', { cost: usd((k.pass1?.cost || 0) + (k.pass2?.cost || 0)) }) : '', !unchecked && uncheckedSpots(k) ? tp(uncheckedSpots(k), '{n} spot not checked', '{n} spots not checked') : '', fmtWhen(k.createdAt)].filter(Boolean).join(comma())}</T>
          </Pressable>
        );
      })}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {w.photos.map((p) => (
          <View key={p.n} style={{ width: tile, gap: 4 }}>
            <ZoomPhoto src={p} caption={`${p.n}. ${t(p.label)}`} style={{ width: tile, height: (tile * 4) / 3 }} />
            <T v="small" numberOfLines={2}>{p.n}. {t(p.label)}</T>
          </View>
        ))}
      </View>
    </Screen>
  );
}
