import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { LabWaits, MarkedPill, OnlyCreator, Trouble, useLabWaiting } from '@/components/aitest';
import { Button, Card, Chip, ConfirmButton, F, Field, Notice, Photo, Pill, Row, Screen, Segmented, T, fmtWhen, frame, secs, usd, useColors } from '@/components/ui';
import { NotYet } from '@/components/unavailable';
import { UploadRow, Waiting } from '@/components/uploads';
import { KEY_NAME, PROVIDER_NAME, byName, estimate, price, stuck, type Keys, type LabAgent, type LabPair, type LabResults, type LabRun, type LabScore, type Provider } from '@/lib/aitest';
import { lab, useAgents, useLabChanges, useLabOpen, useLanes, usePairs, useRuns } from '@/lib/aitestdata';
import { comma, t, tp } from '@/lib/i18n';
import { newId, shrinkPicked, type Prepared } from '@/lib/images';
import { dropPicked } from '@/lib/keep';
import { useNow } from '@/lib/now';
import { QUEUED } from '@/lib/outbox';
import { failDetail, failText } from '@/lib/store';

type Part = 'photos' | 'agents' | 'results';

/**
 * The AI test (product owner, 2026-12-28): the app creator adds pairs of photos of the same van, pick-up and drop-off,
 * marks the new damage, and lets the agents that are switched on look at every pair. Only from his account: nothing here
 * is part of a company, and what the companies' damage comparison uses doesn't change.
 */
export default function AiTest() {
  const open = useLabOpen();
  return <Screen edges={[]}>{open ? <Lab /> : <OnlyCreator />}</Screen>;
}

function Lab() {
  const [part, setPart] = useState<Part>('photos');
  const [keys, setKeys] = useState<Keys | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // The tests too, whichever part is open: Results is there at once, also when the connection goes meanwhile.
  const agents = useAgents(), pairs = usePairs(), runs = useRuns();
  useEffect(() => {
    let live = true;
    lab.open().then((r) => { if (live) setKeys(r.keys); }, (e) => { if (live) setErr(failText(e, 'Opening the AI test')); });
    return () => { live = false; };
  }, []);
  const on = agents?.filter((a) => a.on).length;
  return (
    <>
      <Segmented<Part> label={t('Show')} value={part} onChange={setPart} options={[
        ['photos', pairs?.length ? t('Photos ({n})', { n: pairs.length }) : t('Photos')], ['agents', on ? t('Agents ({n})', { n: on }) : t('Agents')], ['results', t('Results')]]} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <LabWaits seen={!!agents && !!pairs && !!runs} />
      {part === 'photos' ? <Photos pairs={pairs} /> : part === 'agents' ? <Agents agents={agents} keys={keys} /> : <Results runs={runs} agents={agents} pairs={pairs} keys={keys} />}
    </>
  );
}

/* ---------- Photos ---------- */

const damages = (n: number) => tp(n, '{n} new damage', '{n} new damages');

function Photos({ pairs }: { pairs: LabPair[] | null }) {
  const c = useColors();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const left = pairs?.filter((p) => !p.marks).length || 0;
  // Photos still on their way, or a delete that waits for a connection: not offered again meanwhile.
  const sending = useLabWaiting(['addPairs'], null), deleting = useLabWaiting(['removePairs'], null);
  return (
    <>
      {adding ? <AddPairs onDone={() => setAdding(false)} /> : sending ? <UploadRow j={sending} /> : (
        <Card>
          <T v="hint">{t('A pair is two photos of the same van from the same side: one from the pick-up, one from the drop-off. Mark the new damage yourself: that\'s what the agents are measured against.')}</T>
          <T v="hint">{t('Only add photos the company allowed you to use. They stay here until you delete them.')}</T>
          <Button v="primary" title={t('Add photos')} onPress={() => setAdding(true)} />
        </Card>
      )}
      {left ? <Notice text={tp(left, '{n} pair isn\'t marked yet. Only marked pairs are tested.', '{n} pairs aren\'t marked yet. Only marked pairs are tested.')} /> : null}
      {!pairs ? <NotYet /> : pairs.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={t('Pair {n}', { n: p.n })} onPress={() => router.push({ pathname: '/aipair/[id]', params: { id: p.id } })}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.paper, ...frame(c), padding: 10 }}>
          <Photo src={p.before} style={{ width: 72, height: 54 }} />
          <Photo src={p.now} style={{ width: 72, height: 54 }} />
          <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
            <T v="medium">{t('Pair {n}', { n: p.n })}</T>
            <MarkedPill marks={p.marks} count={damages} />
          </View>
        </Pressable>
      ))}
      {deleting && !busy ? <Waiting j={deleting} /> : pairs?.length ? (
        <ConfirmButton small v="link" title={t('Delete all photos')} armedTitle={t('Tap again to delete')} loading={busy}
          onConfirm={async () => { setBusy(true); setErr(null); try { await lab.removeAllPairs(); } catch (e) { setErr(failText(e, 'Deleting the AI test photos')); } finally { setBusy(false); } }} />
      ) : null}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </>
  );
}

type Side = 'before' | 'now';
/** Two sets of photos, side by side in their order: the first of one with the first of the other. */
function AddPairs({ onDone }: { onDone: () => void }) {
  const c = useColors();
  const [sides, setSides] = useState<Record<Side, Prepared[]>>({ before: [], now: [] });
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<{ text: string; more: string | null } | null>(null);
  const { before, now } = sides;
  const rows = Math.max(before.length, now.length);
  const pick = async (side: Side) => {
    setErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 100, quality: 1, orderedSelection: true });
      if (r.canceled || !r.assets.length) return;
      setStep(t('Preparing the photos…'));
      const { done, error } = await shrinkPicked(byName(r.assets), sides[side].length + 1);
      setSides((x) => ({ ...x, [side]: [...x[side], ...done] }));
      if (error) throw error;
    } catch (e) { setErr({ text: failText(e, 'Photos for the AI test'), more: failDetail(e) }); } finally { setStep(null); }
  };
  const drop = (side: Side, i: number) => { dropPicked(sides[side][i]?.uri); setSides((x) => ({ ...x, [side]: x[side].filter((_, k) => k !== i) })); };
  const save = async () => {
    setErr(null); setStep(t('Sending…'));
    let done = 0;
    try {
      // Kept on the phone and sent from there, also when it takes longer than this page stays open. 50 pairs at a time:
      // what was sent stays when a later part fails.
      for (; done < rows; done += 50) {
        const part = before.slice(done, done + 50).map((b, i) => ({ id: newId(), before: b, now: now[done + i] }));
        await lab.addPairs(part);
        part.forEach((p) => { dropPicked(p.before.uri); dropPicked(p.now.uri); });
      }
      onDone();
    } catch (e) {
      setErr({ text: failText(e, 'Sending photos for the AI test'), more: failDetail(e) });
      setSides({ before: before.slice(done), now: now.slice(done) });
    } finally { setStep(null); }
  };
  const uneven = before.length !== now.length;
  const cell = (side: Side, i: number) => {
    const p = sides[side][i];
    if (!p) return <View style={{ flex: 1, aspectRatio: 4 / 3, borderWidth: 1, borderStyle: 'dashed', borderColor: c.rule, borderRadius: 3 }} />;
    return (
      <View style={{ flex: 1 }}>
        <Photo src={p.uri} style={{ width: '100%', aspectRatio: 4 / 3 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={[side === 'before' ? t('Pick-up photos') : t('Drop-off photos'), t('Remove photo {n}', { n: i + 1 })].join(comma())} onPress={() => drop(side, i)} disabled={!!step} hitSlop={6}
          style={{ position: 'absolute', top: 4, right: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontFamily: F.semi, fontSize: 15 }}>✕</Text>
        </Pressable>
      </View>
    );
  };
  return (
    <Card>
      <T v="h3">{t('Add photos')}</T>
      <T v="hint">{t('Each set is put in the order of its file names. The first pick-up photo goes with the first drop-off photo, so check that each row shows the same side.')}</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([['before', t('Pick-up photos')], ['now', t('Drop-off photos')]] as [Side, string][]).map(([side, label]) => (
          <View key={side} style={{ flex: 1, gap: 6 }}>
            <Button small title={label} disabled={!!step} onPress={() => pick(side)} style={{ alignSelf: 'stretch' }} />
            <T v="small">{tp(sides[side].length, '{n} photo', '{n} photos')}</T>
          </View>
        ))}
      </View>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ flexDirection: 'row', gap: 10 }}>{cell('before', i)}{cell('now', i)}</View>)}
      {rows && uneven ? <T v="hint" color={c.alert}>{t('Both sides need the same number of photos. Remove one with ✕ or add the missing one.')}</T> : null}
      {step ? <T v="hint">{step}</T> : null}
      {err ? <View><T v="hint" color={c.alert}>{err.text}</T>{err.more ? <T v="small">{err.more}</T> : null}</View> : null}
      <Row>
        <Button v="primary" title={rows && !uneven ? tp(rows, 'Save {n} pair', 'Save {n} pairs') : t('Save')} disabled={!rows || uneven || !!step} loading={!!step && !!rows} onPress={save} />
        <Button v="link" title={t('Cancel')} disabled={!!step} onPress={() => { [...before, ...now].forEach((p) => dropPicked(p.uri)); onDone(); }} />
      </Row>
    </Card>
  );
}

/* ---------- Agents ---------- */

const perM = (v: number) => `$${Number.isInteger(v) ? v : v.toFixed(Math.max(2, String(v).split('.')[1]?.length || 0))}`;

function Agents({ agents, keys }: { agents: LabAgent[] | null; keys: Keys | null }) {
  const [adding, setAdding] = useState(false);
  const saving = useLabWaiting(['saveAgent'], null);
  const missing = keys ? (Object.keys(PROVIDER_NAME) as Provider[]).filter((p) => !keys[p]) : [];
  return (
    <>
      {missing.length ? (
        <Card>
          <T v="h3">{t('Keys missing')}</T>
          <T v="hint">{t('Make the key in the company\'s account and save it in GitHub under Settings, Secrets and variables, Actions, with this name. Then run Deploy.')}</T>
          {missing.map((p) => <T key={p} selectable>{PROVIDER_NAME[p]}: {KEY_NAME[p]}</T>)}
        </Card>
      ) : null}
      {adding ? <AgentForm onDone={() => setAdding(false)} /> : saving ? <UploadRow j={saving} /> : <Button v="primary" title={t('Add an agent')} onPress={() => setAdding(true)} />}
      {!agents ? <NotYet /> : agents.map((a) => <AgentRow key={a.id} a={a} hasKey={!keys || keys[a.provider]} />)}
    </>
  );
}

function AgentRow({ a, hasKey }: { a: LabAgent; hasKey: boolean }) {
  const c = useColors();
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (what: string, fn: () => Promise<unknown>) => { setBusy(what); setErr(null); try { await fn(); } catch (e) { setErr(failText(e, `AI agent (${what})`)); } finally { setBusy(null); } };
  // Switched, changed or removed without a connection: it waits, and nothing else is offered meanwhile.
  const waiting = useLabWaiting(['saveAgent', 'switchAgent', 'removeAgent'], a.id);
  if (edit) return <AgentForm a={a} onDone={() => setEdit(false)} />;
  const good = a.check && !a.check.trouble;
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h3">{a.name}</T>
          <T v="small" selectable>{[PROVIDER_NAME[a.provider], a.model].join(comma())}</T>
          <T v="small">{t('{in} in, {out} out per million tokens', { in: perM(a.inPerM), out: perM(a.outPerM) })}</T>
        </View>
        <Pressable accessibilityRole="switch" accessibilityLabel={a.name} aria-checked={a.on} aria-busy={busy === 'switch'} disabled={!!busy || !!waiting} onPress={() => run('switch', () => lab.switchAgent(a, !a.on))} hitSlop={8}
          style={{ width: 58, height: 34, borderRadius: 17, borderWidth: 2, borderColor: c.ink, backgroundColor: a.on ? c.ink : 'transparent', padding: 3, alignItems: a.on ? 'flex-end' : 'flex-start', justifyContent: 'center', opacity: busy === 'switch' ? 0.5 : 1 }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: a.on ? c.paper : c.ink }} />
        </Pressable>
      </View>
      {!hasKey ? <Row><Pill v="amber" text={t('No key yet')} /></Row> : good ? <Row><Pill v="good" text={t('Works')} /></Row> : a.check ? <Trouble trouble={a.check.trouble} said={a.check.said} /> : null}
      {waiting && !busy ? <Waiting j={waiting} /> : <Row>
        <Button small title={t('Edit')} disabled={!!busy} onPress={() => setEdit(true)} />
        {hasKey ? <Button small title={t('Try it')} disabled={!!busy} loading={busy === 'try'} onPress={() => run('try', () => lab.tryAgent(a))} /> : null}
        <ConfirmButton small v="link" title={t('Remove')} armedTitle={t('Tap again to remove')} disabled={!!busy} onConfirm={() => run('remove', () => lab.removeAgent(a))} />
      </Row>}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

function AgentForm({ a, onDone }: { a?: LabAgent; onDone: () => void }) {
  const c = useColors();
  const [provider, setProvider] = useState<Provider>(a?.provider || 'openai');
  const [name, setName] = useState(a?.name || '');
  const [model, setModel] = useState(a?.model || '');
  const [inP, setIn] = useState(a ? String(a.inPerM) : '');
  const [outP, setOut] = useState(a ? String(a.outPerM) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const wrong = [inP, outP].some((x) => x.trim() && price(x) == null);
  const ready = model.trim() && price(inP) != null && price(outP) != null;
  return (
    <Card>
      <T v="h3">{a ? a.name : t('Add an agent')}</T>
      <Segmented<Provider> label={t('Company')} value={provider} onChange={setProvider} options={(Object.keys(PROVIDER_NAME) as Provider[]).map((p) => [p, PROVIDER_NAME[p]])} />
      <Field label={t('Model ID')} hint={t('exactly as the company writes it')} value={model} onChangeText={setModel} autoCapitalize="none" autoCorrect={false} spellCheck={false} placeholder="gpt-6.2-sol" maxLength={100} />
      <Field label={t('Name')} value={name} onChangeText={setName} placeholder={model || 'GPT-6.2 Sol'} maxLength={60} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label={t('Price in, $')} value={inP} onChangeText={setIn} inputMode="decimal" placeholder="2" /></View>
        <View style={{ flex: 1 }}><Field label={t('Price out, $')} value={outP} onChangeText={setOut} inputMode="decimal" placeholder="10" /></View>
      </View>
      {wrong ? <T v="hint" color={c.alert}>{t('A price is a number from 0 to 1000.')}</T> : null}
      <T v="small">{t('Per million tokens, from the company\'s price list. Saving asks the agent one small question, to see that it works.')}</T>
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      <Row>
        <Button v="primary" title={t('Save')} disabled={!ready} loading={busy} onPress={async () => {
          setBusy(true); setErr(null);
          try { await lab.saveAgent({ ...(a ? { id: a.id } : {}), provider, name, model, inPerM: price(inP), outPerM: price(outP) }); onDone(); } catch (e) { setErr(failText(e, 'Saving an AI agent')); } finally { setBusy(false); }
        }} />
        <Button v="link" title={t('Cancel')} disabled={busy} onPress={onDone} />
      </Row>
    </Card>
  );
}

/* ---------- Results ---------- */

function Results({ runs, agents, pairs, keys }: { runs: LabRun[] | null; agents: LabAgent[] | null; pairs: LabPair[] | null; keys: Keys | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const newest = runs?.length ? runs.slice().reverse() : [];
  const run = newest.find((r) => r.id === picked) || newest[0];
  if (!runs || !agents || !pairs) return <NotYet />;
  return (
    <>
      {newest.some((r) => r.status === 'running') ? null : <StartCard agents={agents.filter((a) => a.on && (!keys || keys[a.provider]))} pairs={pairs.filter((p) => p.marks).length} onStart={setPicked} />}
      {newest.length > 1 ? <Row>{newest.slice(0, 12).map((r) => <Chip key={r.id} text={t('Test {n}', { n: r.n })} on={r.id === run?.id} onPress={() => setPicked(r.id)} />)}</Row> : null}
      {run ? <RunView key={run.id} run={run} pairs={pairs} /> : <Card dashed><T v="hint">{t('No tests yet.')}</T></Card>}
    </>
  );
}

function StartCard({ agents, pairs, onStart }: { agents: LabAgent[]; pairs: number; onStart: (id: string) => void }) {
  const c = useColors();
  const [times, setTimes] = useState<'1' | '3'>('1');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = agents.length > 0 && pairs > 0;
  const starting = useLabWaiting(['start'], null);
  const cost = estimate(agents, pairs * Number(times));
  return (
    <Card>
      <T v="h3">{t('New test')}</T>
      <T>{[tp(agents.length, '{n} agent', '{n} agents'), tp(pairs, '{n} marked pair', '{n} marked pairs')].join(comma())}</T>
      <T v="medium">{t('Ask each agent')}</T>
      <Segmented<'1' | '3'> label={t('Ask each agent')} value={times} onChange={setTimes} options={[['1', t('Once')], ['3', t('3 times')]]} />
      <T v="hint">{ready ? t('About {cost}, more for agents that think first. All agents work at the same time.', { cost: usd(cost) }) : t('Mark at least one pair, and switch on at least one agent with a key.')}</T>
      {starting && !busy ? <UploadRow j={starting} bare /> : <Button v="primary" title={t('Start the test')} disabled={!ready} loading={busy} onPress={async () => {
        setBusy(true); setErr(null);
        try { const r = await lab.start(times === '3' ? 3 : 1); if (r !== QUEUED) onStart(r.id); } catch (e) { setErr(failText(e, 'Starting an AI test')); } finally { setBusy(false); }
      }} />}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

function RunView({ run, pairs }: { run: LabRun; pairs: LabPair[] }) {
  const c = useColors();
  const now = useNow();
  const lanes = useLanes(run.id);
  const [res, setRes] = useState<LabResults | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = run.tests.length * run.times;
  const done = (lanes || []).reduce((n, l) => n + l.done, 0), cost = (lanes || []).reduce((n, l) => n + l.cost, 0);
  // The numbers again after every tenth of the test, at its end, and when a pair was marked differently.
  const step = Math.floor((done / Math.max(1, total * run.agents.length)) * 10);
  const marked = pairs.filter((p) => run.tests.includes(p.id)).map((p) => `${p.id}${JSON.stringify(p.marks)}`).join();
  // Marks show here before the server has them: asked for once more when they're through (blind test, round 3, F02: the
  // numbers stayed the old ones).
  const onTheWay = useLabChanges().filter((x) => x.data.action === 'mark' && x.j.status === 'queued').map((x) => x.j.id).join();
  useEffect(() => {
    let live = true;
    lab.results(run.id).then((r) => { if (live) { setRes(r); setErr(null); } }, (e) => { if (live) setErr(failText(e, 'The AI test results')); });
    return () => { live = false; };
  }, [run.id, run.status, step, marked, onTheWay]);
  const act = async (fn: () => Promise<unknown>, what: string) => { setBusy(true); setErr(null); try { await fn(); } catch (e) { setErr(failText(e, what)); } finally { setBusy(false); } };
  const quiet = (lanes || []).some((l) => stuck(l, now));
  const open = (lanes || []).some((l) => l.failed || l.done < total);
  const name = (id: string) => run.agents.find((a) => a.id === id)?.name || id;
  const waiting = useLabWaiting(['stop', 'resume'], run.id);
  const troubled = (lanes || []).filter((l) => l.trouble);
  return (
    <>
      <Card>
        <Row>
          <T v="h3" style={{ flex: 1 }}>{t('Test {n}', { n: run.n })}</T>
          <Pill v={run.status === 'running' ? 'amber' : run.status === 'stopped' ? 'muted' : 'good'} text={run.status === 'running' ? t('Running') : run.status === 'stopped' ? t('Stopped') : t('Done')} />
        </Row>
        <T v="hint">{[fmtWhen(run.createdAt), tp(run.agents.length, '{n} agent', '{n} agents'), tp(run.tests.length, '{n} pair', '{n} pairs'), run.times > 1 ? t('3 times') : ''].filter(Boolean).join(comma())}</T>
        <T>{t('{done} of {total} answers, {cost} so far', { done, total: total * run.agents.length, cost: usd(cost) })}</T>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: c.rule, overflow: 'hidden' }}><View style={{ width: `${Math.min(100, (done / Math.max(1, total * run.agents.length)) * 100)}%`, height: 8, backgroundColor: c.ink }} /></View>
        {waiting && !busy ? <Waiting j={waiting} /> : run.status === 'running' && !quiet ? <Button small title={t('Stop')} loading={busy} onPress={() => act(() => lab.stop(run), 'Stopping an AI test')} />
          : open && lanes ? <Button small title={t('Ask again what has no answer')} loading={busy} onPress={() => act(() => lab.resume(run), 'Going on with an AI test')} /> : null}
        {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      </Card>
      {res?.agents.some((x) => x.answers) ? <Board rows={res.agents} name={name} running={(id) => run.status === 'running' && !(lanes || []).some((l) => l.agentId === id && l.status !== 'running')} /> : null}
      {troubled.length ? (
        <Card>
          <T v="h3">{t('Without an answer')}</T>
          {troubled.map((l) => <View key={l.id} style={{ gap: 2 }}><Row><T v="medium">{name(l.agentId)}</T><Pill v="muted" text={l.status === 'failed' ? t('Stopped') : String(l.failed)} /></Row><Trouble trouble={l.trouble} said={l.said} /></View>)}
        </Card>
      ) : null}
      {res?.pairs.length ? (
        <Card>
          <T v="h3">{t('Pair by pair')}</T>
          <T v="hint">{t('The hardest first. If many agents marked the same place, look again: maybe you missed it.')}</T>
          {res.pairs.map((x) => {
            const p = pairs.find((y) => y.id === x.testId);
            return (
              <Pressable key={x.testId} accessibilityRole="button" disabled={!p} onPress={() => router.push({ pathname: '/aipair/[id]', params: { id: x.testId, run: run.id } })}
                style={{ flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, borderColor: c.rule, paddingTop: 8 }}>
                {p ? <Photo src={p.now} style={{ width: 64, height: 48 }} /> : null}
                <View style={{ flex: 1 }}>
                  <T v="medium">{p ? t('Pair {n}', { n: p.n }) : t('Photo deleted')}</T>
                  <T v="small">{tp(x.agents, '{right} of {n} agent right', '{right} of {n} agents right', { right: x.right })}</T>
                </View>
              </Pressable>
            );
          })}
        </Card>
      ) : null}
    </>
  );
}

/** Photos in a walk-around of a large van (lib/frames.ts; map 5.35). */
const WALK = 16;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');

/** All agents under each other, best first; a tap shows the rest of one agent's numbers. */
function Board({ rows, name, running }: { rows: LabScore[]; name: (id: string) => string; running: (id: string) => boolean }) {
  const c = useColors();
  const [openId, setOpen] = useState<string | null>(null);
  const head = (x: string) => <T v="small" style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 15 }}>{x}</T>;
  const num = (x: string) => <Text style={{ flex: 1, minWidth: 0, fontFamily: F.semi, fontSize: 16, color: c.ink, fontVariant: ['tabular-nums'] }}>{x}</Text>;
  return (
    <Card>
      <T v="h3">{t('Who did best')}</T>
      <T v="hint">{t('Most damage found first, then fewest false alarms, then cheapest. Tap an agent for more.')}</T>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>{head(t('Damage found'))}{head(t('False alarms'))}{head(t('Time'))}{head(t('Cost per pair'))}</View>
      {rows.map((r, i) => (
        <View key={r.agentId} style={{ borderTopWidth: 1, borderColor: c.rule, paddingTop: 10, gap: 8 }}>
          <Pressable accessibilityRole="button" aria-expanded={openId === r.agentId} accessibilityLabel={name(r.agentId)} onPress={() => setOpen((x) => (x === r.agentId ? null : r.agentId))} style={{ gap: 2 }}>
            <T v="medium">{r.answers ? `${i + 1}. ` : ''}{name(r.agentId)}</T>
            {r.answers ? <View style={{ flexDirection: 'row', gap: 8 }}>{num(r.damages ? `${r.found}/${r.damages}` : '–')}{num(String(r.alarms))}{num(secs(r.ms))}{num(usd(r.cost / r.answers))}</View> : <T v="hint">{running(r.agentId) ? t('Running') : t('Without an answer')}</T>}
          </Pressable>
          {openId === r.agentId && r.answers ? <Details r={r} /> : null}
        </View>
      ))}
    </Card>
  );
}

function Details({ r }: { r: LabScore }) {
  const c = useColors();
  const per = r.answers ? r.cost / r.answers : null;
  const lines: [string, string, string][] = [
    [t('Damage found'), pct(r.found, r.damages), t('{a} of {b}', { a: r.found, b: r.damages })],
    [t('False alarms'), r.answers ? ((r.alarms / r.answers) * WALK).toFixed(1) : '–', t('per walk-around of 16 photos')],
    [t('Undamaged pairs with a false alarm'), pct(r.cleanAlarmed, r.clean), t('{a} of {b}', { a: r.cleanAlarmed, b: r.clean })],
    [t('Time per pair'), secs(r.ms), t('median')],
    [t('The slowest 5 in 100'), secs(r.slow), ''],
    [t('Cost per walk-around'), usd(per == null ? null : per * WALK), tp(WALK, '{n} photo', '{n} photos')],
    [t('Per van and month'), usd(per == null ? null : per * WALK * 52), t('at 2 walk-arounds a day, 26 days')],
    [t('Cost of this test'), usd(r.cost), tp(r.answers, '{n} answer', '{n} answers')],
    ...(r.failed ? [[t('Without an answer'), String(r.failed), ''] as [string, string, string]] : []),
  ];
  return (
    <View style={{ gap: 6, backgroundColor: c.page, borderRadius: 6, padding: 10 }}>
      {lines.map(([a, b, x]) => (
        <View key={a} style={{ flexDirection: 'row', gap: 8, alignItems: 'baseline' }}>
          <T v="small" style={{ flex: 1.3 }}>{a}</T><T v="medium" style={{ flex: 0.7, fontSize: 15 }}>{b}</T><T v="small" style={{ flex: 1 }}>{x}</T>
        </View>
      ))}
    </View>
  );
}
