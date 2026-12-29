import { Stack } from 'expo-router';
import { HeaderBackButton } from 'expo-router/react-navigation';
import { Platform, Text } from 'react-native';

import { HoldRoot } from '@/components/holdpage';
import { F, Svg, fitSize, hs, textWidth, useColors, useFontsReady } from '@/components/ui';
import { N_, isRtl, t } from '@/lib/i18n';
import { usePageWidth } from '@/lib/layout';

/**
 * Each tab has its own stack, so the tab bar stays at the bottom on every page and each tab remembers where you
 * were. Vans, walk-arounds, checks and people open inside whichever tab you're in, with a fixed header and a back
 * button. Tapping the tab you're in goes back to its first page.
 */
// The Account tab's group is called (me) so that (fleet) sorts first: a link opened from outside the app
// (or a reloaded web page) lands in the first group, and that should be the Fleet tab.
export const unstable_settings = {
  fleet: { anchor: 'index' },
  review: { anchor: 'review' },
  people: { anchor: 'people' },
  table: { anchor: 'data' },
  log: { anchor: 'log' },
  me: { anchor: 'account' },
};

const ROOT: Record<string, { name: string; title: string }> = {
  '(fleet)': { name: 'index', title: N_('Fleet') },
  '(review)': { name: 'review', title: N_('Review') },
  '(people)': { name: 'people', title: N_('People') },
  '(table)': { name: 'data', title: N_('Data') },
  '(log)': { name: 'log', title: N_('Test log') },
  '(me)': { name: 'account', title: N_('Account') },
};

/**
 * The back arrow on the web, drawn: the usual one is a file, asked for when the first page with a header opens, so it
 * was missing where that happened without a connection (blind test, 23 Dec 2026).
 */
function BackArrow({ color }: { color: string }) {
  return <Svg width={24} height={24} style={{ margin: 3 }} xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M20 12H5.2M12 4.8 4.8 12l7.2 7.2" fill="none" stroke="${color}" stroke-width="2"/></svg>`} />;
}

/**
 * A page's title on the web: whole words on up to two lines at the usual size; a longer one (a person's name without
 * spaces) smaller, on up to three lines, so it is never cut with "…" (blind QA of cause 4, round 1). The room is the
 * header's width less its back button and edges.
 */
function HeaderTitle({ children }: { children: string }) {
  const c = useColors();
  const fonts = useFontsReady();
  const win = usePageWidth();
  const room = Math.min(win, 1400) - 120;
  const big = hs(21);
  const fits = fitSize(children, F.cond, big, room, { words: true, min: 1, fonts }) >= big && textWidth(children, F.cond, big, fonts) <= room * 1.8;
  const size = fits ? big : 16;
  return (
    <Text accessibilityRole="header" numberOfLines={fits ? 2 : 3} style={{ fontFamily: F.cond, fontSize: size, lineHeight: Math.round(size * 1.1), color: c.ink }}>{children}</Text>
  );
}

export default function TabStack({ segment }: { segment: string }) {
  const c = useColors();
  const root = ROOT[segment] || ROOT['(fleet)'];
  return (
    // A van's page stays where it is while a finger is on its 3D model (components/holdpage.tsx).
    <Stack screenLayout={({ route, children }) => (route.name === 'vehicle/[id]' ? <HoldRoot>{children}</HoldRoot> : children)} screenOptions={{
      headerStyle: { backgroundColor: c.page },
      headerShadowVisible: false,
      headerTintColor: c.ink,
      headerTitleStyle: { fontFamily: F.cond, fontSize: hs(21), color: c.ink },
      headerBackTitleStyle: { fontFamily: F.medium, fontSize: 16 },
      contentStyle: { backgroundColor: c.page },
      // The web's back button says "Back" to screen readers in the app's language (it said "Fleet, back" in English in
      // every language: blind test, cause 4.4). The phone apps keep their own, which follow the phone's language.
      ...(Platform.OS === 'web' ? {
        // In Arabic and Persian the arrow is turned round, to point back the way they read (blind QA of cause 4, round 1).
        headerLeft: (p: React.ComponentProps<typeof HeaderBackButton> & { canGoBack?: boolean }) => (p.canGoBack
          ? <HeaderBackButton {...p} backImage={() => <BackArrow color={c.ink} />} testID="header-back" accessibilityLabel={t('Back')} style={[p.style, isRtl() ? { transform: [{ scaleX: -1 }] } : null]} /> : null),
        // A long title (a person's name without spaces) wraps instead of being cut (cause 4.3).
        headerTitle: ({ children }: { children: string }) => <HeaderTitle>{children}</HeaderTitle>,
      } : null),
    }}>
      {/* The first page of the tab has its own big title. */}
      <Stack.Screen name={root.name} options={{ headerShown: false, title: t(root.title) }} />
      {segment === '(fleet)' ? <Stack.Screen name="add" options={{ title: t('Add vehicle') }} /> : null}
      {segment === '(fleet)' ? <Stack.Screen name="bulk" options={{ title: t('Add the whole fleet') }} /> : null}
      {segment === '(log)' ? <Stack.Screen name="aitest" options={{ title: t('AI test') }} /> : null}
      {segment === '(log)' ? <Stack.Screen name="aipair/[id]" options={{ title: t('AI test') }} /> : null}
      <Stack.Screen name="vehicle/[id]" options={{ title: t('Van') }} />
      <Stack.Screen name="walk/[id]" options={{ title: t('Walk-around') }} />
      <Stack.Screen name="check/[id]" options={{ title: t('Damage check') }} />
      <Stack.Screen name="person/[uid]" options={{ title: t('Person') }} />
      <Stack.Screen name="video/[id]" options={{ title: t('Video') }} />
      {/* Until the page knows what it is (a refuel, a wash, parts, or nothing this person may see): never "Refuel"
          over a parts page or a refusal (blind QA of cause 5, round 2). */}
      <Stack.Screen name="buy/[id]" options={{ title: t('Fuel, wash and parts') }} />
      <Stack.Screen name="checks" options={{ title: t('Checks for drivers') }} />
      <Stack.Screen name="uploads" options={{ title: t('Waiting to send') }} />
    </Stack>
  );
}
