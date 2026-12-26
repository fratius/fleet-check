// Where the menu is (product owner, 26 Dec 2026: design). On a computer it is a column at the side. Phones, and the
// iPhone and Android apps, keep it at the bottom.
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/** The narrowest window that gets the side menu, and that menu's width. */
export const RAIL_FROM = 840;
export const RAIL_WIDTH = 200;

/** The narrowest page with room for two cards side by side. */
export const TWO_FROM = 800;
/** Cards two to a row, those in a row equally high. A grid of the browser's: only the web has the side menu. */
export const TWO_COLUMNS = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 } as unknown as ViewStyle;

/** A phone, also turned sideways in a browser: told by the short side of its screen, not of the window. */
const isPhone = () => typeof window !== 'undefined' && !!window.screen && Math.min(window.screen.width, window.screen.height) < 500;

export function useRail() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= RAIL_FROM && !isPhone();
}

/** The width a page has: the window's, less the side menu. */
export function usePageWidth() {
  const { width } = useWindowDimensions();
  const rail = useRail();
  return rail ? width - RAIL_WIDTH : width;
}
