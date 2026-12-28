import { collection, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import type { Keys, LabAgent, LabAnswer, LabCheck, LabLane, LabPair, LabResults, LabRun, Mark, Provider } from './aitest';
import { fb } from './firebase';
import { listen } from './listen';
import { useSession } from './session';
import { ai } from './store';

/** The AI test's server actions (functions/src/index.ts, section 20) and lists; what they mean is in aitest.ts. */
export const lab = {
  open: () => ai.aiTest({ action: 'open' }) as Promise<{ keys: Keys }>,
  saveAgent: (a: { id?: string; name: string; provider: Provider; model: string; inPerM: number | null; outPerM: number | null }) => ai.aiTest({ action: 'saveAgent', ...a }) as Promise<{ id: string; check: LabCheck }>,
  switchAgent: (id: string, on: boolean) => ai.aiTest({ action: 'switchAgent', id, on }),
  tryAgent: (id: string) => ai.aiTest({ action: 'tryAgent', id }) as Promise<{ check: LabCheck }>,
  removeAgent: (id: string) => ai.aiTest({ action: 'removeAgent', id }),
  addPairs: (pairs: { id: string; bw: number; bh: number; w: number; h: number }[]) => ai.aiTest({ action: 'addPairs', pairs }),
  mark: (id: string, marks: Mark[] | null) => ai.aiTest({ action: 'mark', id, marks }),
  removePair: (id: string) => ai.aiTest({ action: 'removePairs', id }),
  removeAllPairs: () => ai.aiTest({ action: 'removePairs', all: true }),
  start: (times: 1 | 3) => ai.aiTest({ action: 'start', times }) as Promise<{ id: string; n: number }>,
  stop: (id: string) => ai.aiTest({ action: 'stop', id }),
  resume: (id: string) => ai.aiTest({ action: 'resume', id }),
  results: (id: string) => ai.aiTest({ action: 'results', id }) as Promise<LabResults>,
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
export const useAgents = () => useLab<LabAgent>('labAgents', 'createdAt');
/** The pairs there are (the ones whose photos were deleted are kept for the numbers only). */
export function usePairs(): LabPair[] | null {
  const all = useLab<LabPair>('labTests', 'n');
  return all && all.filter((p) => !p.gone);
}
export const useRuns = () => useLab<LabRun>('labRuns', 'n');
export const useLanes = (runId: string | null) => useLab<LabLane>(runId ? `labRuns/${runId}/lanes` : null);
export const useAnswers = (runId: string | null, testId: string) => useLab<LabAnswer>(runId ? `labRuns/${runId}/answers` : null, undefined, { field: 'testId', is: testId });
