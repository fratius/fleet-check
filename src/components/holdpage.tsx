import type { ReactElement } from 'react';
import { GestureDetector, GestureHandlerRootView, useLongPressGesture, usePanGesture, useSimultaneousGestures } from 'react-native-gesture-handler';

/** Around the whole app (app/_layout.tsx): Android asks the gestures first only inside it, before any page scrolls. */
export const GestureRoot = GestureHandlerRootView;

// The app's own handling of touches (taps, PanResponder) goes on as if these gestures weren't there.
const QUIET = { cancelsJSResponder: false, shouldCancelWhenOutside: false, disableReanimated: true } as const;

/**
 * While a finger is on `children` (one view), the page stays where it is: it doesn't scroll, and on an iPhone the swipe
 * that goes back a page doesn't start (since iOS 26 it starts anywhere on a page, not only at its edge). The phone
 * decides about both by itself, before the app hears of the finger, so only a gesture of the phone's own can keep them
 * out: `hold` has the finger from the moment it's down (iPhone), `pan` from its first movement and with any number of
 * fingers (Android asks it before the page). They do nothing else. In a browser it's `touch-action` (holdpage.web.tsx).
 */
export function HoldPage({ children }: { children: ReactElement }) {
  const hold = useLongPressGesture({ ...QUIET, minDuration: 0, maxDistance: 100_000 });
  const pan = usePanGesture({ ...QUIET, minDistance: 0 });
  return <GestureDetector gesture={useSimultaneousGestures(hold, pan)}>{children}</GestureDetector>;
}
