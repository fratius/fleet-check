import { Stack, router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Notice, Screen, T } from '@/components/ui';
import { t } from '@/lib/i18n';
import { looksOnline } from '@/lib/net';
import { useSession } from '@/lib/session';

/**
 * Pages opened by a link (a person, a van, a check, a walk-around, a video, a refuel) when what they open can't be
 * shown (blind test, 26 Nov 2026, cause 5; qa/FEATURES.md MUST 14.17):
 *   - not allowed and not there read the same, so a link can't be used to find out what exists, and nothing of what it
 *     is shows (no name, no plate, no "Refuel" heading);
 *   - without a connection, something this phone doesn't have isn't called gone: it opens once back online.
 * tests/links.e2e.mjs opens every kind of page this way as every role, another company, a made-up link and offline.
 */
export function Unavailable({ offline, note }: { offline?: boolean; note?: string | null }) {
  const s = useSession();
  const home = <Button small title={router.canGoBack() ? t('Back') : s.staff ? t('Fleet') : t('Vans')}
    onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ alignSelf: 'flex-start' }} />;
  // What was just done here says it instead ("You dropped off QUIET 3.": the van isn't the driver's any more).
  // (Headed "Van", not "Not available": nothing is wrong. Blind test, 23 Dec 2026.)
  if (note && !offline) return <Screen edges={[]}><Stack.Screen options={{ title: t('Van') }} /><Notice text={note} />{home}</Screen>;
  const title = offline ? t('No connection') : t('Not available');
  const text = offline ? t('This page opens once you\'re back online.')
    : s.role === 'driver' ? t('Drivers see only their own van and their own records.') : t('This isn\'t in your company or at your station.');
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title }} />
      <Card dashed>
        <View style={{ gap: 6 }}>
          <T v="h3">{title}</T>
          <T v="hint">{text}</T>
        </View>
        {home}
      </Card>
    </Screen>
  );
}

/** A list that isn't there yet: on its way, or, without a connection, once there is one again. */
export function NotYet() {
  const offline = useOffline();
  return <T v="hint">{offline ? t('This comes once you\'re back online.') : t('Loading…')}</T>;
}

/** Still asking the server: a line that says so, never a bare spinner. */
export function Opening() {
  return <Screen edges={[]}><Card dashed><T v="hint">{t('Loading…')}</T></Card></Screen>;
}

/**
 * No connection right now: the browser says so, or the app shows this phone's saved copy because the server didn't
 * answer (session.offlineAt).
 */
export function useOffline() {
  const s = useSession();
  return s.offlineAt != null || !looksOnline();
}
