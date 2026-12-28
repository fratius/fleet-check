import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { LabWaits, MarkedPill, OnlyCreator, PairPhoto, Trouble, useLabWaiting } from '@/components/aitest';
import { Button, Card, ConfirmButton, Pill, Row, Screen, T, ZoomPhoto, frame, secs, usd, useColors } from '@/components/ui';
import { NotYet } from '@/components/unavailable';
import { Waiting } from '@/components/uploads';
import { hits, type LabAnswer, type LabPair, type LabRun, type Mark } from '@/lib/aitest';
import { lab, useAnswers, useLabOpen, usePairs, useRuns } from '@/lib/aitestdata';
import { comma, t, tp } from '@/lib/i18n';
import { QUEUED } from '@/lib/outbox';
import { failText } from '@/lib/store';

/** One pair of the AI test: the app creator marks the new damage on it, and sees what each agent marked. */
export default function AiPair() {
  const { id, run } = useLocalSearchParams<{ id: string; run?: string }>();
  const open = useLabOpen();
  const pairs = usePairs(), runs = useRuns();
  if (!open) return <Screen edges={[]}><OnlyCreator /></Screen>;
  const p = pairs?.find((x) => x.id === id);
  if (!p) return <Screen edges={[]}><LabWaits seen={!!pairs} id={id} />{pairs ? <Card dashed><T v="hint">{t('These photos were deleted.')}</T></Card> : <NotYet />}</Screen>;
  // The test it was opened from, or the newest one with this pair.
  const r = runs?.find((x) => x.id === run) || runs?.slice().reverse().find((x) => x.tests.includes(p.id));
  return <Pair key={p.id} p={p} run={r || null} next={pairs!.find((x) => !x.marks && x.id !== p.id) || null} />;
}

function Pair({ p, run, next }: { p: LabPair; run: LabRun | null; next: LabPair | null }) {
  const c = useColors();
  /** Marks not saved yet; null: as saved. */
  const [draft, setDraft] = useState<Mark[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const answers = useAnswers(run?.id || null, p.id);
  // Marked or deleted without a connection: it waits, and isn't offered again meanwhile.
  const marking = useLabWaiting(['mark'], p.id), deleting = useLabWaiting(['removePairs'], p.id);
  const locked = !!marking || !!busy;
  const marks = draft ?? p.marks ?? [];
  const shown = (answers || []).filter((a) => a.agentId === agent).flatMap((a) => a.changes.map((x) => x.box));
  const save = async (m: Mark[]) => {
    setBusy('save'); setErr(null);
    try { await lab.mark(p, m); setDraft(null); } catch (e) { setErr(failText(e, 'Marking a pair of the AI test')); } finally { setBusy(null); }
  };
  const full = <T v="hint" style={{ textDecorationLine: 'underline' }}>{t('Full size')}</T>;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('Pair {n}', { n: p.n }) }} />
      <View style={{ gap: 6 }}>
        <Row><T v="medium" style={{ flex: 1 }}>{t('Pick-up')}</T><ZoomPhoto src={p.before} caption={t('Pick-up')} thumb={full} /></Row>
        <PairPhoto pair={p} which="before" label={t('Pick-up')} />
      </View>
      <View style={{ gap: 6 }}>
        <Row><T v="medium">{t('Drop-off')}</T><View style={{ flex: 1, alignItems: 'flex-start' }}><MarkedPill marks={draft ? null : p.marks} count={(n) => tp(n, '{n} new damage', '{n} new damages')} /></View><ZoomPhoto src={p.now} caption={t('Drop-off')} thumb={full} /></Row>
        <PairPhoto pair={p} which="now" label={t('Drop-off')} marks={marks} boxes={shown}
          onTap={locked ? undefined : (m) => setDraft([...marks, m].slice(0, 20))} onMark={locked ? undefined : (i) => setDraft(marks.filter((_, k) => k !== i))} />
      </View>
      <Card>
        <T v="hint">{t('Tap the middle of each new damage on the drop-off photo. Tap a mark to remove it. Damage that\'s in both photos isn\'t new.')}</T>
        <Row>
          {marking && !busy ? <Waiting j={marking} />
            : marks.length ? <Button v="primary" title={tp(marks.length, 'Save {n} mark', 'Save {n} marks')} disabled={!draft} loading={busy === 'save'} onPress={() => save(marks)} />
            : <Button v="primary" title={t('No new damage')} disabled={!draft && !!p.marks} loading={busy === 'save'} onPress={() => save([])} />}
          {!draft && p.marks && next ? <Button title={t('Next pair')} onPress={() => router.replace({ pathname: '/aipair/[id]', params: { id: next.id } })} /> : null}
        </Row>
        {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      </Card>
      {run && answers?.length ? (
        <View style={{ gap: 10 }}>
          <T v="h2">{t('What the agents marked')}</T>
          <T v="hint">{t('Test {n}. Tap an agent to see its marks on the photo: green is on your mark, red isn\'t.', { n: run.n })}</T>
          {run.agents.map((a) => {
            const mine = answers.filter((x) => x.agentId === a.id).sort((x, y) => x.time - y.time);
            return mine.length ? <AgentAnswers key={a.id} name={a.name} rows={mine} marks={p.marks || []} on={agent === a.id} onPress={() => setAgent((x) => (x === a.id ? null : a.id))} /> : null;
          })}
        </View>
      ) : null}
      {deleting && !busy ? <Waiting j={deleting} /> : <ConfirmButton small v="link" title={t('Delete these photos')} armedTitle={t('Tap again to delete')} loading={busy === 'delete'} onConfirm={async () => {
        setBusy('delete'); setErr(null);
        try {
          if (await lab.removePair(p) === QUEUED) { setBusy(null); return; }
          if (router.canGoBack()) router.back(); else router.replace('/aitest');
        } catch (e) { setErr(failText(e, 'Deleting a pair of the AI test')); setBusy(null); }
      }} />}
    </Screen>
  );
}

/** One agent's answers about this pair (one, or three when it was asked three times). */
function AgentAnswers({ name, rows, marks, on, onPress }: { name: string; rows: LabAnswer[]; marks: Mark[]; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} aria-pressed={on} accessibilityState={{ selected: on }} onPress={onPress} style={{ backgroundColor: c.paper, ...frame(c), ...(on ? { borderWidth: 2, borderColor: c.ink } : null), padding: 12, gap: 8 }}>
      <T v="h3">{name}</T>
      {rows.map((a) => {
        const found = marks.filter((m) => a.changes.some((x) => hits(x.box, m))).length;
        const wrong = a.changes.filter((x) => !marks.some((m) => hits(x.box, m))).length;
        return (
          <View key={a.id} style={{ gap: 4 }}>
            {a.ok ? (
              <Row>
                {marks.length ? <Pill v={found === marks.length ? 'good' : 'bad'} text={t('{a} of {b} found', { a: found, b: marks.length })} /> : null}
                <Pill v={wrong ? 'bad' : 'good'} text={tp(wrong, '{n} false alarm', '{n} false alarms')} />
                <T v="small">{[secs(a.ms), usd(a.cost)].join(comma())}</T>
              </Row>
            ) : <Trouble trouble={a.trouble || null} said={a.said || ''} />}
            {a.issue ? <T v="small">{a.issue}</T> : null}
            {a.changes.map((x, i) => <T key={i} v="small">{[`${x.panel}: ${t(x.type)}`, `${Math.round(x.confidence * 100)}%`].join(comma())}{x.why ? `. ${x.why}` : ''}</T>)}
          </View>
        );
      })}
    </Pressable>
  );
}
