import { Suspense, lazy } from 'react';
import { View } from 'react-native';

import { Boundary } from './boundary';
import type { StageProps } from './stage';

/** The 3D model's picture in the web app: loaded, with three.js, only when a vehicle that has a model is opened. */
const Stage = lazy(() => import('./stage'));
export const canShowModel = () => typeof WebGLRenderingContext !== 'undefined';
/** The address of the model's picture from one of the view buttons (Look.still). */
export const stillUrl = (file: string, view: string) => file.replace(/\.glb$/, `-${view}.webp`);

export function ModelView(props: Omit<StageProps, 'base' | 'dom'>) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: props.w, height: props.h }}>
      <Boundary onFail={() => props.onState('failed')}>
        <Suspense fallback={null}><Stage {...props} base="" /></Suspense>
      </Boundary>
    </View>
  );
}
