// The sample company the screen preview shows: made-up people, vans and history around NOW. Add records here when a
// screen needs something that isn't there. Names and plates are invented.

/** "Now" in every preview: Thursday 24 December 2026, 14:30 in Germany. */
export const NOW = Date.parse('2026-12-24T14:30:00+01:00');
const at = (day, time) => Date.parse(`2026-12-${day}T${time}:00+01:00`);
const ORG = 'orgs/sample';

const PEOPLE = {
  owner: { uid: 'u-olaf', role: 'owner', stationIds: [], name: 'Olaf Brandt' },
  manager: { uid: 'u-jana', role: 'manager', stationIds: ['s1'], name: 'Jana Becker' },
  driver: { uid: 'u-ali', role: 'driver', stationIds: ['s1'], name: 'Ali Kaya' },
  marta: { uid: 'u-marta', role: 'driver', stationIds: ['s1'], name: 'Marta Nowak' },
  jonas: { uid: 'u-jonas', role: 'driver', stationIds: ['s1'], name: 'Jonas Weber' },
  priya: { uid: 'u-priya', role: 'driver', stationIds: ['s1'], name: 'Priya Singh' },
};
/** The app creator: no member of the company, sees every one of them, the Test log and the AI test. */
const CREATOR = { uid: 'u-casey', name: 'Casey Creator', creator: true };
const email = (p) => `${p.name.split(' ')[0].toLowerCase()}@example.com`;

const sprinter = { cls: 'large_van', make: 'Mercedes-Benz', model: 'Sprinter', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn' };
const VANS = {
  v1: { ...sprinter, plate: 'M FR 1204', name: 'Van 12', stationId: 's1' },
  v2: { ...sprinter, plate: 'M FR 2051', name: '', stationId: 's1', make: 'Ford', model: 'Transit' },
  v3: { ...sprinter, plate: 'M FR 3310', name: '', stationId: 's1', cls: 'midsize_van', model: 'Vito', roof: 'low' },
  v4: { ...sprinter, plate: 'A FR 90', name: '', stationId: 's2' },
};

/** One handover: `given` by the manager (the driver is asked for proof), otherwise picked up by the driver. */
function assignment(van, who, start, { given = true, end = null, ...more } = {}) {
  const by = given ? PEOPLE.manager : PEOPLE[who];
  const driver = PEOPLE[who];
  return {
    vehicleId: van, vehicleName: VANS[van].plate, plate: VANS[van].plate, stationId: VANS[van].stationId,
    driverId: driver.uid, driverName: driver.name, start, createdAt: start, end, startedBy: by.uid, startedByName: by.name,
    pickupRequested: given, endedBy: end ? driver.uid : null, endedByName: end ? driver.name : null, endReason: end ? 'dropped off' : null,
    ...more,
  };
}
const ASSIGNMENTS = {
  a1: assignment('v1', 'driver', at(24, '07:00'), { kmStart: 48210 }),
  a2: assignment('v1', 'marta', at(23, '06:45'), { end: at(23, '17:31'), endWalkId: 'w2-off', kmStart: 48070, kmEnd: 48210 }),
  a3: assignment('v1', 'jonas', at(22, '06:57'), { given: false, end: at(22, '16:45'), startVideoId: 'x3-on', endVideoId: 'x3-off', kmStart: 47955 }),
  a4: assignment('v2', 'priya', at(24, '07:05')),
};

const about = (a) => ({ vehicleId: ASSIGNMENTS[a].vehicleId, vehicleName: ASSIGNMENTS[a].vehicleName, stationId: ASSIGNMENTS[a].stationId });
function walk(a, kind, time) {
  const who = ASSIGNMENTS[a].driverId;
  const photos = ['Front', 'Left', 'Rear', 'Right'].map((label, i) => ({ n: i + 1, label, path: `walks/${a}-${kind}-${i}.jpg`, w: 1600, h: 1200, takenAt: time }));
  return { ...about(a), cls: 'large_van', source: 'camera', createdAt: time, createdBy: who, totalMs: 95000, frames: 4, taken: 4, skipped: 0, retakes: 0, overlay: 5, photos, handover: { kind, assignmentId: a } };
}
function video(a, kind, time) {
  const { driverId, driverName } = ASSIGNMENTS[a];
  return { ...about(a), kind, assignmentId: a, late: false, by: driverId, byName: driverName, createdAt: time, recordedAt: time, durationMs: 62000, path: `videos/${a}-${kind}.mp4`, size: 4_000_000, contentType: 'video/mp4', device: null };
}
const WALKS = { 'w1-on': walk('a1', 'pickup', at(24, '07:12')), 'w2-on': walk('a2', 'pickup', at(23, '17:00')), 'w2-off': walk('a2', 'dropoff', at(23, '17:30')) };
const VIDEOS = { 'x3-on': video('a3', 'pickup', at(22, '06:58')), 'x3-off': video('a3', 'dropoff', at(22, '16:44')) };

/** A tour from the dashboard photos: at the start, and at the end when there was one. */
function tour(a, start, km, end = null, endKm = null) {
  const { driverId, driverName, vehicleId, plate, stationId } = ASSIGNMENTS[a];
  const point = (when, odometer) => ({ readingId: `r${when}`, at: when, km: odometer, fuelPct: 60, batteryPct: null, by: driverId });
  return { driverId, driverName, vehicleId, vehicleName: VANS[vehicleId].name || plate, plate, stationId, model: 'Mercedes-Benz Sprinter', cls: 'large_van', fuel: 'diesel',
    assignmentId: a, start: point(start, km), end: end ? point(end, endKm) : null, endedHow: end ? 'photo' : null, refuel: null,
    km: end ? endKm - km : null, hours: end ? Math.round((end - start) / 360_000) / 10 : null, used: null, unit: null, per100: null, warnings: [], startAt: start, createdAt: start, open: !end };
}
const TOURS = { t1: tour('a1', at(24, '07:14'), 48210), t2: tour('a2', at(23, '06:55'), 48070, at(23, '17:20'), 48210), t3: tour('a3', at(22, '07:01'), 47955) };
// No end photo for Jonas: as on the server, the van's next start photo ended his tour, as an estimate.
Object.assign(TOURS.t3, { end: { ...TOURS.t2.start }, endedHow: 'next', km: 115, open: false });

const LINK = { token: 'sample-link', createdAt: at('01', '09:00'), createdBy: PEOPLE.owner.uid, createdByName: PEOPLE.owner.name };

// The AI test (app creator): agents, pairs of photos and one finished test. Its numbers are invented.
const lane = (agentId, cost, more = {}) => ({ agentId, status: 'done', turn: 1, done: 6, failed: 0, cost, beat: at(24, '14:00'), trouble: null, said: '', ...more });
const agent = (name, provider, model, inPerM, outPerM, n, more = {}) => ({ name, provider, model, inPerM, outPerM, on: true, createdAt: n, check: null, ...more });
const works = { check: { at: at(24, '13:00'), trouble: null, said: '', ms: 2100 } };
const AGENTS = {
  a1: agent('Claude Haiku 5.5', 'anthropic', 'claude-haiku-5-5', 0.1, 0.5, 1, works),
  a2: agent('Claude Opus 5.6', 'anthropic', 'claude-opus-5-6', 4, 20, 2, works),
  a3: agent('GPT-6 Luna', 'openai', 'gpt-6-luna', 0.1, 0.5, 3, { check: { at: 1, trouble: 'model', said: 'The model `gpt-6-lunar` does not exist or you do not have access to it.', ms: null } }),
  a4: agent('Gemini 3.8 Flash', 'google', 'gemini-3.8-flash', 1.5, 7.5, 4, { on: false }),
};
const scratch = { box: [0.24, 0.5, 0.36, 0.6], panel: 'left sliding door', type: 'scratch', confidence: 0.86, why: 'A dark scratch that is not in the first photo.' };
const shadow = { box: [0.66, 0.62, 0.8, 0.76], panel: 'rear wheel arch', type: 'dent', confidence: 0.35, why: 'The arch looks pushed in.' };
const answer = (agentId, testId, changes, ms, cost) => ({ agentId, testId, time: 1, ok: true, ms, cost, inTok: 10000, outTok: 300, comparable: true, issue: null, changes, at: at(24, '14:00') });
const LAB = {
  'lab/state': { seeded: true, keys: { anthropic: true, openai: true, google: false } },
  ...Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [`labAgents/${id}`, a])),
  ...Object.fromEntries([[{ x: 0.3, y: 0.55 }], [], null].map((marks, i) => [`labTests/p${i + 1}`, { n: i + 1, before: `lab/p${i + 1}/before.jpg`, now: `lab/p${i + 1}/now.jpg`, bw: 1600, bh: 1200, w: 1600, h: 1200, marks, gone: false }])),
  'labRuns/r1': { n: 1, createdAt: at(24, '13:58'), status: 'done', agents: ['a1', 'a2', 'a3'].map((id) => ({ id, ...AGENTS[id] })), tests: ['p1', 'p2'], times: 1, endedAt: at(24, '14:01') },
  'labRuns/r1/lanes/a1': lane('a1', 0.0026, { done: 2 }), 'labRuns/r1/lanes/a2': lane('a2', 0.1, { done: 2 }), 'labRuns/r1/lanes/a3': lane('a3', 0, { done: 0, status: 'failed', trouble: 'model', said: 'The model `gpt-6-lunar` does not exist.' }),
  'labRuns/r1/answers/a1_p1_1': answer('a1', 'p1', [scratch, shadow], 2400, 0.0013), 'labRuns/r1/answers/a2_p1_1': answer('a2', 'p1', [scratch], 9100, 0.05),
};
const score = (agentId, more) => ({ agentId, answers: 40, failed: 0, damages: 12, found: 0, alarms: 0, clean: 28, cleanAlarmed: 0, ms: null, slow: null, cost: 0, ...more });
const LAB_ANSWER = { keys: LAB['lab/state'].keys, agents: [
  score('a2', { found: 11, alarms: 3, cleanAlarmed: 2, ms: 9100, slow: 14800, cost: 2.02 }), score('a1', { found: 8, alarms: 14, cleanAlarmed: 9, ms: 2400, slow: 3900, cost: 0.054 }), score('a3', { answers: 0, damages: 0, clean: 0 }),
], pairs: [{ testId: 'p2', agents: 2, right: 1 }, { testId: 'p1', agents: 2, right: 1 }] };

/** Every record, by its path. */
function docs() {
  const out = {
    [ORG]: { name: 'Sample DSP', createdBy: PEOPLE.owner.uid, createdAt: at('01', '09:00'), stationsReady: true, aiTier: 'quick' },
    [`${ORG}/stations/s1`]: { name: 'Munich', code: 'DMU1', createdAt: 1, selfAssign: true, selfAssignBy: PEOPLE.manager.name, selfAssignAt: at('01', '09:00') },
    [`${ORG}/stations/s2`]: { name: 'Augsburg', code: 'DAU1', createdAt: 2 },
    [`${ORG}/links/drivers`]: LINK,
    [`users/${CREATOR.uid}`]: { orgId: 'sample', orgIds: [], email: email(CREATOR), name: CREATOR.name },
    ...LAB,
  };
  for (const p of Object.values(PEOPLE)) {
    out[`users/${p.uid}`] = { orgId: 'sample', orgIds: ['sample'], email: email(p), name: p.name };
    out[`${ORG}/members/${p.uid}`] = { role: p.role, stationIds: p.stationIds, email: email(p), name: p.name, joinedAt: at('01', '09:00') };
    out[`${ORG}/names/${p.uid}`] = { name: p.name };
  }
  for (const [id, t] of Object.entries(TOURS)) out[`${ORG}/tours/${id}`] = t;
  // The van's latest dashboard photo: km and fuel at the top of its page.
  const dash = { v1: { km: 48210, fuelPct: 60, batteryPct: null, rangeKm: 420, warnings: [], at: TOURS.t1.startAt, by: PEOPLE.driver.uid, from: 'tour' } };
  for (const [id, van] of Object.entries(VANS)) {
    const [aid, open] = Object.entries(ASSIGNMENTS).find(([, a]) => a.vehicleId === id && !a.end) || [];
    const proof = aid && Object.values(WALKS).some((w) => w.handover.assignmentId === aid) ? { pickup: 'photos' } : {};
    out[`${ORG}/vehicles/${id}`] = { ...van, dash: dash[id] || null, scanId: null, createdAt: at('01', '09:00'), createdBy: PEOPLE.owner.uid,
      assignedTo: open ? { assignmentId: aid, driverId: open.driverId, since: open.start, ...proof } : null };
  }
  for (const [id, a] of Object.entries(ASSIGNMENTS)) out[`${ORG}/assignments/${id}`] = a;
  for (const [id, w] of Object.entries(WALKS)) out[`${ORG}/walkarounds/${id}`] = w;
  for (const [id, v] of Object.entries(VIDEOS)) out[`${ORG}/videos/${id}`] = v;
  return out;
}

const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#c9ced6"/><text x="800" y="630" font-family="sans-serif" font-size="90" text-anchor="middle" fill="#4a5160">Sample photo</text></svg>')}`;

/** The AI test's pair: a drawn van, and the same with a scratch on its side. */
const van = (extra) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#aeb6c1"/><rect y="930" width="1600" height="270" fill="#6d737c"/><path d="M150 330h980l220 250 120 60v260H150z" fill="#f4f5f6"/><path d="M1130 370l180 210h-230V370z" fill="#38424f"/><circle cx="430" cy="900" r="105" fill="#23272d"/><circle cx="1230" cy="900" r="105" fill="#23272d"/>${extra}</svg>`)}`;
const pictures = { 'before.jpg': van(''), 'now.jpg': van('<path d="M400 690l70-40 60 30" stroke="#5a3a34" stroke-width="12" fill="none"/>') };

/** What the preview hands the app, signed in as `role` (owner, manager, driver, or creator for the app creator). */
export function world(role) {
  const me = role === 'creator' ? CREATOR : PEOPLE[role];
  if (!me) throw new Error(`Nobody to be: "${role}" (${[...Object.keys(PEOPLE), 'creator'].join(', ')}).`);
  // calls: what a server function answers, by its name, for screens that ask one. Nothing runs for real.
  return { docs: docs(), user: { uid: me.uid, name: me.name, email: email(me), creator: !!me.creator }, calls: { driverLink: LINK, syncDamageLog: { updated: 0 }, aiTest: LAB_ANSWER }, picture, pictures };
}
