import { requireOptionalNativeModule } from 'expo';
import { View } from 'react-native';

import { webAppUrl } from '@/lib/people';

import { Boundary } from './boundary';
import type StageView from './stage';
import type { StageProps } from './stage';

/**
 * The 3D model's picture in the phone apps: components/model3d/stage.tsx in a web view that takes no touches (the
 * turning is components/van3d.tsx's). Its web view comes with Expo: Expo Go and every store app have it; without it, or
 * when it fails, `onState` says so and the drawing stays.
 */
let Stage: typeof StageView | null | undefined;
function stage() {
  if (Stage === undefined) {
    try { Stage = requireOptionalNativeModule('ExpoDomWebViewModule') ? (require('./stage') as { default: typeof StageView }).default : null; } catch { Stage = null; }
  }
  return Stage;
}
/** Whether this phone can show the models at all. */
export const canShowModel = () => !!stage();
/** The address of the model's picture from one of the view buttons (Look.still). */
export const stillUrl = (file: string, view: string) => webAppUrl() + file.replace(/\.glb$/, `-${view}.webp`);

export function ModelView(props: Omit<StageProps, 'base' | 'dom'>) {
  const S = stage();
  if (!S) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: props.w, height: props.h }}>
      <Boundary onFail={() => props.onState('failed')}>
        <S {...props} base={webAppUrl()} onState={async (s) => props.onState(s)}
          dom={{ scrollEnabled: false, bounces: false, overScrollMode: 'never', showsHorizontalScrollIndicator: false, showsVerticalScrollIndicator: false, contentInsetAdjustmentBehavior: 'never' }} />
      </Boundary>
    </View>
  );
}
