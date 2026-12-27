// Stand-in for firebase/firestore in the screen preview: the records of preview/world.mjs, held in memory. It covers
// what the app calls, not the security rules.
const world = () => (typeof window !== 'undefined' && window.__PREVIEW__) || { docs: {} };
if (typeof window !== 'undefined') window.__PREVIEW_FAKE__ = true;

const store = new Map(Object.entries(world().docs));
const listeners = new Set();
const changed = () => listeners.forEach((run) => run());
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const get = (o, field) => field.split('.').reduce((v, k) => v?.[k], o);
const META = { fromCache: false, hasPendingWrites: false };

const OPS = {
  '==': (a, b) => a === b, '!=': (a, b) => a !== undefined && a !== b,
  '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b,
  in: (a, b) => b.includes(a), 'not-in': (a, b) => a !== undefined && !b.includes(a),
  'array-contains': (a, b) => Array.isArray(a) && a.includes(b),
  'array-contains-any': (a, b) => Array.isArray(a) && b.some((x) => a.includes(x)),
};
const matches = (data, c) => (c.kind === 'or' ? c.filters.some((f) => matches(data, f)) : OPS[c.op](get(data, c.field), c.value));

function rows(q) {
  const depth = q.path.split('/').length + 1;
  const constraints = q.constraints || [];
  let out = [...store].filter(([p]) => p.startsWith(`${q.path}/`) && p.split('/').length === depth);
  for (const c of constraints) if (c.kind === 'where' || c.kind === 'or') out = out.filter(([, d]) => matches(d, c));
  for (const c of constraints.filter((x) => x.kind === 'order').reverse()) {
    const sign = c.dir === 'desc' ? -1 : 1;
    out = out.filter(([, d]) => get(d, c.field) !== undefined)
      .sort(([, a], [, b]) => (get(a, c.field) > get(b, c.field) ? sign : get(a, c.field) < get(b, c.field) ? -sign : 0));
  }
  const top = constraints.find((c) => c.kind === 'limit');
  return top ? out.slice(0, top.n) : out;
}

const idOf = (path) => path.split('/').pop();
const docSnap = (path) => {
  const data = store.get(path);
  return { id: idOf(path), ref: { type: 'document', path, id: idOf(path) }, exists: () => data !== undefined, data: () => copy(data), get: (f) => copy(get(data, f)), metadata: META };
};
const querySnap = (q) => {
  const docs = rows(q).map(([p]) => docSnap(p));
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f), docChanges: () => docs.map((doc) => ({ type: 'added', doc })), metadata: META };
};
const snap = (ref) => (ref.type === 'document' ? docSnap(ref.path) : querySnap(ref));

export const getFirestore = () => ({});
export const connectFirestoreEmulator = () => {};
export const collection = (parent, ...parts) => {
  const path = [parent?.path, ...parts].filter(Boolean).join('/');
  return { type: 'collection', path, id: idOf(path) };
};
export const doc = (parent, ...parts) => {
  if (parent?.type === 'collection' && !parts.length) parts = [`new${Math.random().toString(36).slice(2, 10)}`];
  const path = [parent?.path, ...parts].filter(Boolean).join('/');
  return { type: 'document', path, id: idOf(path) };
};
export const where = (field, op, value) => ({ kind: 'where', field, op, value });
export const or = (...filters) => ({ kind: 'or', filters });
export const orderBy = (field, dir = 'asc') => ({ kind: 'order', field, dir });
export const limit = (n) => ({ kind: 'limit', n });
export const query = (ref, ...constraints) => ({ type: 'query', path: ref.path, constraints: [...(ref.constraints || []), ...constraints] });

export function onSnapshot(ref, ...args) {
  const handler = args.find((a) => typeof a === 'function') || args.find((a) => a?.next)?.next;
  let last;
  let on = true;
  const run = () => setTimeout(() => {
    if (!on) return;
    const s = snap(ref);
    const key = JSON.stringify(ref.type === 'document' ? s.data() ?? null : s.docs.map((d) => [d.id, d.data()]));
    if (key === last) return;
    last = key;
    handler(s);
  }, 0);
  listeners.add(run);
  run();
  return () => { on = false; listeners.delete(run); };
}

export const getDoc = async (ref) => docSnap(ref.path);
export const getDocFromServer = getDoc;
export const getDocs = async (ref) => querySnap(ref);
export const getCountFromServer = async (ref) => { const count = rows(ref).length; return { data: () => ({ count }) }; };

/** Writes `value` at a dotted field path. */
function setPath(target, field, value) {
  const parts = field.split('.');
  const last = parts.pop();
  let o = target;
  for (const k of parts) o = o[k] = { ...(o[k] || {}) };
  o[last] = value;
}
const merge = (a, b) => {
  for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] ? merge({ ...a[k] }, v) : v;
  return a;
};
export const setDoc = async (ref, data, options) => {
  store.set(ref.path, options?.merge ? merge(copy(store.get(ref.path)) || {}, copy(data)) : copy(data));
  changed();
};
export const updateDoc = async (ref, data) => {
  const d = copy(store.get(ref.path)) || {};
  for (const [field, value] of Object.entries(data)) setPath(d, field, copy(value));
  store.set(ref.path, d);
  changed();
};
export const deleteDoc = async (ref) => { store.delete(ref.path); changed(); };
