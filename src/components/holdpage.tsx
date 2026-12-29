import type { ReactElement } from 'react';

import type * as Gestures from './holdgestures';

// Loaded with the first page that needs it: the package for gestures is large, and no start of the app waits for it.
let loaded: typeof Gestures | undefined;
const gestures = () => (loaded ??= require('./holdgestures') as typeof Gestures);

/**
 * While a finger is on `children` (one view), the page stays where it is: it doesn't scroll, and on an iPhone the swipe
 * that goes back a page doesn't start (since iOS 26 it starts anywhere on a page, not only at its edge). The phone
 * decides about both by itself, before the app hears of the finger, so only a gesture of the phone's own can keep them
 * out (holdgestures.tsx). In a browser it's `touch-action` (holdpage.web.tsx). The page needs HoldRoot around it.
 */
export function HoldPage({ children }: { children: ReactElement }) {
  const { Hold } = gestures();
  return <Hold>{children}</Hold>;
}

/** Around a page with a HoldPage in it, outside of what scrolls: only from there does Android ask the gesture first. */
export function HoldRoot({ children }: { children: ReactElement }) {
  const { Root } = gestures();
  return <Root>{children}</Root>;
}
