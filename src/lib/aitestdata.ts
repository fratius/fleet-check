import { collection, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import type { Keys, LabAgent, LabAnswer, LabCheck, LabLane, LabPair, LabResults, LabRun, Mark, Provider } from './aitest';
import { fb } from './firebase';
import { t } from './i18n';
import type { Prepared } from './images';
import { listen } from './listen';
import { sendCall, useOutbox } from './outbox';
import { useSession } from './session';
import { ai, callServer, newRid } from './store';

/**
 * A change to the AI test goes through the outbox like every other change (blind test, 28 Dec 2026, F01 and F02): made
 * without a connection it's kept on the phone, shows as waiting, and goes through once. Returns QUEUED while it waits.
 */
const change = <O = unknown>(title: string, action: string, data: Record<string, unknown> = {}, files?: { uri: string; path: string; mime: string }[]) =>
  sendCall<O>('aiTest', { action, ...data }, { title, files });

/** The AI test's server actions (functions/src/index.ts, section 20) and lists; what they mean is in aitest.ts. */
export const lab = {
  open: () => ai.aiTest({ action: 'open' }) as Promise<{ keys: Keys }>,
  results: (id: string) => ai.aiTest({ action: 'results', id }) as Promise<LabResults>,
  /** Asked now or not at all: without a connection it says so at once. */
  tryAgent: (a: LabAgent) => callServer<{ check: LabCheck }>('aiTest', { action: 'tryAgent', id: a.id, rid: newRid() }, 190000),
  saveAgent: (a: { id?: string; name: string; provider: Provider; model: string; inPerM: number | null; outPerM: number | null }) => change(a.name.trim() || a.model.trim(), 'saveAgent', a),
  switchAgent: (a: LabAgent, on: boolean) => change(a.name, 'switchAgent', { id: a.id, on }),
  removeAgent: (a: LabAgent) => change(a.name, 'removeAgent', { id: a.id }),
  /** The photos go up first, then the pairs are there, in this order. At most 100 at once. */
  addPairs: (pairs: { id: string; before: Prepared; now: Prepared }[]) => change(t('Add photos'), 'addPairs',
    { pairs: pairs.map((p) => ({ id: p.id, bw: p.before.w, bh: p.before.h, w: p.now.w, h: p.now.h })) },
    pairs.flatMap((p) => [{ uri: p.before.uri, path: `lab/${p.id}/before.jpg`, mime: 'image/jpeg' }, { uri: p.now.uri, path: `lab/${p.id}/now.jpg`, mime: 'image/jpeg' }])),
  mark: (p: LabPair, marks: Mark[] | null) => change(t('Pair {n}', { n: p.n }), 'mark', { id: p.id, marks }),
  removePair: (p: LabPair) => change(t('Pair {n}', { n: p.n }), 'removePairs', { id: p.id }),
  removeAllPairs: () => change(t('Delete all photos'), 'removePairs', { all: true }),
  start: (times: 1 | 3) => change<{ id: string; n: number }>(t('Start the test'), 'start', { times }),
  stop: (r: LabRun) => change(t('Test {n}', { n: r.n }), 'stop', { id: r.id }),
  resume: (r: LabRun) => change(t('Test {n}', { n: r.n }), 'resume', { id: r.id }),
};

/** Who may open the AI test: the app creator as themselves, with the real backend. */
export function useLabOpen(): boolean {
  const s = useSession();
  return s.mode === 'firebase' && s.seesAiStats;
}

/** One list of the AI test, kept up to date; null until it's there. `path`: null asks for nothing. */
function useLab<T extends { id: string }>(path: string | null, sort?: 'n' | 'createdAt', only?: { field: string; is: string }): T[] | null {
  const open = useLabOpen();
  const [rows, setRows] = useState<{ of: string; list: T[] } | null>(null);
  const field = only?.field, is = only?.is;
  const key = open && path ? `${path}?${field || ''}=${is || ''}` : null;
  useEffect(() => {
    const f = fb();
    if (!f || !key || !path) return;
    const c = collection(f.db, path);
    const q = field ? query(c, where(field, '==', is)) : sort ? query(c, orderBy(sort)) : query(c);
    return listen<T>(q, (list) => setRows({ of: key, list }), (e) => console.warn(`The AI test's list ${path} was refused:`, e));
  }, [key, path, sort, field, is]);
  return rows && rows.of === key ? rows.list : null;
}
/** What this phone sent to the AI test and still waits, the last one first. */
function useWaitingHere(action: string): Record<string, unknown>[] {
  const s = useSession(), ob = useOutbox();
  return ob.jobs.flatMap((j) => (j.uid === s.user?.uid && j.status === 'queued' && j.change?.kind === 'call' && j.change.fn === 'aiTest' && j.change.data.action === action ? [j.change.data] : [])).reverse();
}
/** The agents, each switched as it was last tapped here, also while that waits for a connection. */
export function useAgents(): LabAgent[] | null {
  const all = useLab<LabAgent>('labAgents', 'createdAt'), tapped = useWaitingHere('switchAgent');
  return all && all.map((a) => { const x = tapped.find((d) => d.id === a.id); return x ? { ...a, on: x.on === true } : a; });
}
/** The pairs there are, as last marked here (the ones whose photos were deleted are kept for the numbers only). */
export function usePairs(): LabPair[] | null {
  const all = useLab<LabPair>('labTests', 'n'), marked = useWaitingHere('mark');
  return all && all.filter((p) => !p.gone).map((p) => { const x = marked.find((d) => d.id === p.id); return x ? { ...p, marks: x.marks as Mark[] | null } : p; });
}
export const useRuns = () => useLab<LabRun>('labRuns', 'n');
export const useLanes = (runId: string | null) => useLab<LabLane>(runId ? `labRuns/${runId}/lanes` : null);
export const useAnswers = (runId: string | null, testId: string) => useLab<LabAnswer>(runId ? `labRuns/${runId}/answers` : null, undefined, { field: 'testId', is: testId });
