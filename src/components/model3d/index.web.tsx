import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Boundary } from './boundary';
import type StageView from './stage';
import type { StageProps } from './stage';

export const canShowModel = () => typeof WebGLRenderingContext !== 'undefined';
/** The address of the model's picture from one of the view buttons (Look.still). */
export const stillUrl = (file: string, view: string) => file.replace(/\.glb$/, `-${view}.webp`);

/** What draws the model (stage.tsx, with three.js), once it's loaded. */
let Stage: typeof StageView | null = null;

/**
 * The 3D model's picture in the web app. What draws it is a file of its own, loaded when the first vehicle is opened.
 * Without an answer (no connection) it's asked for again in a while, as the model is. Not React.lazy: that remembers a
 * failure, so after one van opened offline no van had its model until the page was loaded again (blind test, 28 Dec 2026).
 */
export function ModelView(props: Omit<StageProps, 'base' | 'dom'>) {
  const [here, setHere] = useState(!!Stage), tell = useRef(props.onState), S = here ? Stage : null;
  useEffect(() => { tell.current = props.onState; });
  useEffect(() => {
    if (here) return;
    let left = false, again: ReturnType<typeof setTimeout> | undefined;
    const get = () => {
      import('./stage').then((m) => { Stage = m.default; if (!left) setHere(true); }, () => {
        if (left) return;
        tell.current('waiting');
        again = setTimeout(get, 8000);
      });
    };
    get();
    return () => { left = true; clearTimeout(again); };
  }, [here]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: props.w, height: props.h }}>
      <Boundary onFail={() => props.onState('failed')}>{S ? <S {...props} base="" /> : null}</Boundary>
    </View>
  );
}
