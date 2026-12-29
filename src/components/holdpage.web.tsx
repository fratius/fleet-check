import type { ReactElement } from 'react';

/** The phone apps' part is in holdpage.tsx. In a browser the held view says it itself, with `touchAction: 'none'`. */
export function HoldPage({ children }: { children: ReactElement }) { return children; }
export function HoldRoot({ children }: { children: ReactElement }) { return children; }
