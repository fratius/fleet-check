import type { ReactElement } from 'react';
import { GestureDetector, GestureHandlerRootView, useLongPressGesture, usePanGesture, useSimultaneousGestures } from 'react-native-gesture-handler';

/** The phone's own gestures of HoldPage and HoldRoot (holdpage.tsx, which loads this file when it's first needed). */
export function Root({ children }: { children: ReactElement }) {
  return <GestureHandlerRootView>{children}</GestureHandlerRootView>;
}

/**
 * `hold` has the finger from the moment it's down (an iPhone gives it to one gesture only, the first that wants it), `pan`
 * from its first movement and with any number of fingers (Android asks it before the page). They do nothing else: the
 * app's own handling of touches (taps, PanResponder) goes on as if they weren't there (`cancelsJSResponder`).
 */
export function Hold({ children }: { children: ReactElement }) {
  // (Written out twice: these hooks' options can't be spread from a shared object, the phone apps don't build then.)
  const hold = useLongPressGesture({ minDuration: 0, maxDistance: 100_000, cancelsJSResponder: false, shouldCancelWhenOutside: false, disableReanimated: true });
  const pan = usePanGesture({ minDistance: 0, cancelsJSResponder: false, shouldCancelWhenOutside: false, disableReanimated: true });
  return <GestureDetector gesture={useSimultaneousGestures(hold, pan)}>{children}</GestureDetector>;
}
