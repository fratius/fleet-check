import { Component, type ReactNode } from 'react';

/** Whatever goes wrong inside shows nothing and says so once (`onFail`), instead of taking the page with it. */
export class Boundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('3D model not shown', e); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}
