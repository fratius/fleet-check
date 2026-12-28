import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { Card, F, MARKER, Photo, Pill, T, useColors } from '@/components/ui';
import { UploadRow, useWaitingFor } from '@/components/uploads';
import { TROUBLE, hits, type LabCheck, type LabChange, type LabPair, type Mark } from '@/lib/aitest';
import { useLabChanges } from '@/lib/aitestdata';
import { t } from '@/lib/i18n';

/** For everyone but the app creator, who opened the page by its address. */
export function OnlyCreator() {
  return <Card dashed><T v="hint">{t('Only the app creator sees the AI test.')}</T></Card>;
}

/**
 * A change to the AI test that waits on this phone or stopped, shown in place of the button that makes it. `id`: the
 * agent, pair or test it's about; null for one about none (a new agent, new photos, a new test, deleting all photos).
 */
export const useLabWaiting = (actions: string[], id: string | null) => useWaitingFor('aiTest', (d) => actions.includes(String(d.action)) && (d.id ?? null) === id);

/**
 * What was tapped here and waits for a connection, where the page itself can't show it (blind test, 28 Dec 2026, round
 * 2, F02): what was removed, and everything while the lists aren't there (`seen` false: the page was loaded again without
 * a connection). New photos and a new agent have their own row. `id`: only what's about this pair.
 */
export function LabWaits({ seen, id }: { seen: boolean; id?: string }) {
  const rows = useLabChanges().filter(({ j, data, later }) => (later || (!seen && j.status === 'failed')) && (!id || data.id === id)
    && data.action !== 'addPairs' && !(data.action === 'saveAgent' && !data.id) && (!seen || data.action === 'removeAgent' || data.action === 'removePairs'));
  return rows.length ? <View style={{ gap: 8 }}>{rows.map(({ j }) => <UploadRow key={j.id} j={j} />)}</View> : null;
}

/**
 * A photo of a pair in its own shape, with the marked new damage (numbered yellow rings) and an agent's spots (green on
 * a mark, red beside them). `onTap` says where it was tapped, as fractions of the photo.
 */
export function PairPhoto({ pair, which, marks, boxes, onTap, onMark, label }: {
  pair: LabPair; which: 'before' | 'now'; marks?: Mark[] | null; boxes?: LabChange['box'][]; label: string;
  onTap?: (m: Mark) => void; onMark?: (i: number) => void;
}) {
  const c = useColors();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const w = (which === 'now' ? pair.w : pair.bw) || 4, h = (which === 'now' ? pair.h : pair.bh) || 3;
  const tap = (e: GestureResponderEvent) => {
    // The phone apps say where in the box it was tapped; a browser calls it offsetX.
    const n = e.nativeEvent as unknown as { locationX?: number; locationY?: number; offsetX?: number; offsetY?: number; detail?: number };
    // Enter on the photo in a browser: a click without a place (it put a mark in the corner; blind test, 28 Dec 2026).
    if (n.detail === 0) return;
    const x = n.locationX ?? n.offsetX, y = n.locationY ?? n.offsetY;
    if (!onTap || x == null || y == null || !size.w || !size.h) return;
    onTap({ x: Math.max(0, Math.min(1, x / size.w)), y: Math.max(0, Math.min(1, y / size.h)) });
  };
  return (
    // (From the left in Arabic and Persian too: it's a photo.)
    <View style={{ direction: 'ltr', width: '100%', aspectRatio: w / h }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}><Photo src={which === 'now' ? pair.now : pair.before} style={{ flex: 1 }} contentFit="contain" /></View>
      <Pressable accessibilityRole={onTap ? 'button' : 'image'} accessibilityLabel={label} onPress={onTap ? tap : undefined} style={StyleSheet.absoluteFill} testID={`pair-${which}`} />
      {(boxes || []).map((b, i) => {
        const good = (marks || []).some((m) => hits(b, m));
        return <View key={`b${i}`} style={{ position: 'absolute', left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${(b[2] - b[0]) * 100}%`, height: `${(b[3] - b[1]) * 100}%`, borderWidth: 3, borderColor: good ? '#2FBF71' : c.alert, borderRadius: 3, pointerEvents: 'none' }} />;
      })}
      {(marks || []).map((m, i) => (
        // A ring, so the damage under it still shows, with its number beside it.
        <Pressable key={`m${i}`} accessibilityRole="button" accessibilityLabel={t('Remove mark {n}', { n: i + 1 })} disabled={!onMark} onPress={() => onMark?.(i)} hitSlop={4}
          style={{ position: 'absolute', left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: 40, height: 40, marginLeft: -20, marginTop: -20, borderRadius: 20, borderWidth: 3, borderColor: MARKER }}>
          <View style={{ position: 'absolute', top: -10, right: -10, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: MARKER, borderWidth: 1, borderColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.semi, fontSize: 12, lineHeight: 15, color: '#000' }}>{i + 1}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** What is marked on a pair: not yet, nothing new, or how much. */
export function MarkedPill({ marks, count }: { marks: Mark[] | null; count: (n: number) => string }) {
  return <Pill v={!marks ? 'amber' : marks.length ? 'bad' : 'good'} text={!marks ? t('Not marked yet') : marks.length ? count(marks.length) : t('No new damage')} />;
}

/** Why an agent didn't answer, with what its company said (as it is, in English). */
export function Trouble({ trouble, said }: Pick<LabCheck, 'trouble' | 'said'>) {
  const c = useColors();
  if (!trouble) return null;
  return (
    <View style={{ gap: 2 }}>
      <T v="hint" color={c.alert}>{t(TROUBLE[trouble] || TROUBLE.rejected)}</T>
      {said ? <T v="small" selectable>{said}</T> : null}
    </View>
  );
}
