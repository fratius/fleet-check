import { BottomTabBar, Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Text, View, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { F, MARKER, fitSize, useColors, useFontsReady, hs } from '@/components/ui';
import { isRtl, t } from '@/lib/i18n';
import { RAIL_WIDTH, useRail } from '@/lib/layout';
import { UploadsStrip } from '@/components/uploads';
import { ClosedStrip } from '@/components/closed';
import { BillingGate, BillingStrip, useGate } from '@/components/billinggate';
import { ViewingStrip } from '@/components/viewas';
import { useSession } from '@/lib/session';
import { needsPickup } from '@/lib/videos';
import { useReviewQueue } from '@/lib/reviewqueue';

type IconName = 'fleet' | 'review' | 'people' | 'data' | 'log' | 'account';
function Icon({ name, color }: { name: IconName; color: ColorValue }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      {name === 'fleet' && <><Path {...p} d="M2 17V9.5L5 6h9v11M14 9h5l4 4v4H2" /><Circle {...p} cx="7" cy="18.5" r="2.2" /><Circle {...p} cx="18" cy="18.5" r="2.2" /></>}
      {name === 'review' && <><Rect {...p} x="4" y="3" width="18" height="21" rx="2.5" /><Path {...p} d="M9 13l3 3 5-6" /></>}
      {name === 'people' && <><Circle {...p} cx="9" cy="9" r="3.5" /><Path {...p} d="M2.5 21c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><Circle {...p} cx="18" cy="8" r="3" /><Path {...p} d="M17 13.6c3.1-.3 5.6 1.4 6.5 4.9" /></>}
      {name === 'data' && <><Rect {...p} x="3" y="4" width="20" height="18" rx="2" /><Path {...p} d="M3 10h20M3 16h20M10 4v18" /></>}
      {name === 'log' && <Path {...p} d="M8 6h14M8 13h14M8 20h14M3.5 6h.5M3.5 13h.5M3.5 20h.5" />}
      {name === 'account' && <><Circle {...p} cx="13" cy="9" r="4.5" /><Path {...p} d="M4 23c1.2-4.6 4.6-7 9-7s7.8 2.4 9 7" /></>}
    </Svg>
  );
}

/**
 * Drivers see their station's vans and their account. Fleet managers and owners also get the review
 * queue, people and the test log. Every tab is a stack (see (fleet,review,people,table,log,me)/_layout.tsx),
 * so this bar stays on every page.
 */
export default function TabsLayout() {
  const c = useColors();
  const s = useSession();
  const insets = useSafeAreaInsets();
  const gate = useGate();
  // On a computer the menu is a column at the side (lib/layout.ts).
  const rail = useRail();
  const staff = s.staff;
  // The badge: what needs the fleet manager, the sum of the counted chips on the Review tab (lib/reviewqueue.ts).
  const toReview = useReviewQueue().badge;
  // The driver's badge: a van they were given that still needs its pick-up video or photos.
  const toFilm = s.assignments.filter((a) => a.end == null && a.driverId === s.user?.uid && needsPickup(a, s.videos, s.walks, s.vehicles.find((v) => v.id === a.vehicleId))).length;
  // A company that waits for its owner's card or plan (payments on): that first, instead of the tabs.
  if (gate) return <BillingGate />;
  // How many tabs show (for the names beside their icons on a wide screen).
  const count = 2 + (staff ? 2 : 0) + (staff && s.mode === 'firebase' ? 1 : 0) + (s.seesAiStats ? 1 : 0);
  // While the app creator views the app as someone else, one of these strips says so, with the way back. They sit
  // above the bottom menu; with the side menu they run across the foot of the window.
  const strips = <><UploadsStrip /><ClosedStrip /><BillingStrip /><ViewingStrip /></>;
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingBottom: rail ? insets.bottom : 0 }}>
    <Tabs tabBar={(props) => (rail ? <BottomTabBar {...props} /> : <>{strips}<BottomTabBar {...props} /></>)} screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: c.ink,
      tabBarInactiveTintColor: c.ink2,
      tabBarPosition: rail ? 'left' : 'bottom',
      tabBarLabelPosition: rail ? 'beside-icon' : undefined,
      tabBarActiveBackgroundColor: rail ? c.page : undefined,
      // At the bottom: room for the icon and the label above the iPhone home bar (the default 49 points cuts the
      // labels off). A few more points than one line needs, for a name on two lines (cause 4.2).
      // overflow: the first and last tab names reach a little past the screen's edge (TabLabel), which would make the
      // page wider than the screen.
      tabBarStyle: rail
        ? { backgroundColor: c.paper, width: RAIL_WIDTH, minWidth: RAIL_WIDTH, borderColor: c.rule, borderRightWidth: isRtl() ? 0 : 1, borderLeftWidth: isRtl() ? 1 : 0 }
        : { backgroundColor: c.paper, borderTopColor: c.ink, borderTopWidth: 2, height: 68 + insets.bottom, overflow: 'hidden' },
      tabBarLabel: ({ color, children, position }) => <TabLabel color={color} text={children} rail={rail} beside={position === 'beside-icon'} count={count} />,
      tabBarBadgeStyle: { backgroundColor: MARKER, color: '#000', fontFamily: F.cond, fontSize: hs(13) },
      sceneStyle: { backgroundColor: c.page },
    }}>
      <Tabs.Screen name="(fleet)" options={{ title: staff ? t('Fleet') : t('Vans'), tabBarBadge: toFilm || undefined, tabBarIcon: ({ color }) => <Icon name="fleet" color={color} /> }} />
      <Tabs.Screen name="(review)" options={{ title: t('Review'), href: staff ? undefined : null, tabBarBadge: staff && toReview ? toReview : undefined, tabBarIcon: ({ color }) => <Icon name="review" color={color} /> }} />
      <Tabs.Screen name="(people)" options={{ title: t('People'), href: staff && s.mode === 'firebase' ? undefined : null, tabBarIcon: ({ color }) => <Icon name="people" color={color} /> }} />
      <Tabs.Screen name="(table)" options={{ title: t('Data'), href: staff ? undefined : null, tabBarIcon: ({ color }) => <Icon name="data" color={color} /> }} />
      <Tabs.Screen name="(log)" options={{ title: t('Test log'), href: s.seesAiStats ? undefined : null, tabBarIcon: ({ color }) => <Icon name="log" color={color} /> }} />
      <Tabs.Screen name="(me)" options={{ title: t('Account'), tabBarIcon: ({ color }) => <Icon name="account" color={color} /> }} />
    </Tabs>
    {rail ? strips : null}
    </View>
  );
}

/**
 * A tab's name. Tessera is wider than Barlow Condensed, so a long name (German "Bewertung", Danish "Gennemgang")
 * is drawn smaller to fit its tab: phones shrink it themselves, the web measures it (fitSize).
 */
const TAB_LABEL_MIN = 10;
/** The room for a name in the side menu: the menu less its padding, the icon and the gap. */
const RAIL_NAME = RAIL_WIDTH - 30 - 10 - 32 - 20;
function TabLabel({ color, text, rail, beside, count }: { color: ColorValue; text: string; rail: boolean; beside: boolean; count: number }) {
  const [w, setW] = useState(0);
  const fonts = useFontsReady();
  const { width: win } = useWindowDimensions();
  // The side menu: each name beside its icon, a long one on two lines.
  if (rail) {
    const px = fitSize(text, F.cond, hs(18), RAIL_NAME, { min: 12, words: true, fonts });
    return <Text numberOfLines={2} style={{ fontFamily: F.cond, fontSize: px, lineHeight: Math.round(px * 1.15), color, marginHorizontal: 10, flexShrink: 1 }}>{text}</Text>;
  }
  // A wide screen puts the name beside its icon: in the middle of the bar, as big as the tab's width allows (it was
  // drawn at 10 px at the top of the bar, partly over the icon: blind QA of cause 4, round 2). The room is the tab's
  // share of the window less its padding, the icon and the gap.
  if (beside) {
    const px = fitSize(text, F.cond, hs(16), win / Math.max(1, count) - 10 - 28 - 10, { min: 12, fonts });
    return <Text numberOfLines={1} style={{ fontFamily: F.cond, fontSize: px, color, marginHorizontal: 6, alignSelf: 'center' }}>{text}</Text>;
  }
  // On one line while it fits at 11 px or more; otherwise a name of several words goes on two lines rather than
  // shrinking further (German and Romanian came out at 9 px: blind test, cause 4.2). A single long word is drawn
  // smaller, never below 10 px.
  const one = fitSize(text, F.cond, hs(14), w - 4, { min: 1, fonts });
  const lines = one < 11 && /\s/.test(text.trim()) ? 2 : 1;
  const size = lines === 2 ? Math.min(12, fitSize(text, F.cond, hs(14), w - 4, { min: TAB_LABEL_MIN, words: true, fonts })) : Math.max(TAB_LABEL_MIN, one);
  return (
    // The whole width of the tab and a little of its neighbours' empty edge (each tab keeps 5 px on each side): a long
    // single word like Danish "Gennemgang" needs about 79 px at 10 px on some systems, and a tab is 78 px wide on a
    // phone with five tabs (blind test, cause 4.2).
    <View style={{ alignSelf: 'stretch', alignItems: 'center', marginHorizontal: -7 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Text numberOfLines={lines} adjustsFontSizeToFit minimumFontScale={0.8}
        style={{ fontFamily: F.cond, fontSize: size, lineHeight: Math.round(size * 1.1), color, textAlign: 'center', marginTop: 2 }}>{text}</Text>
    </View>
  );
}
