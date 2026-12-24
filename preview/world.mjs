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

/** Every record, by its path. */
function docs() {
  const out = {
    [ORG]: { name: 'Sample DSP', createdBy: PEOPLE.owner.uid, createdAt: at('01', '09:00'), stationsReady: true, aiTier: 'quick' },
    [`${ORG}/stations/s1`]: { name: 'Munich', code: 'DMU1', createdAt: 1, selfAssign: true, selfAssignBy: PEOPLE.manager.name, selfAssignAt: at('01', '09:00') },
    [`${ORG}/stations/s2`]: { name: 'Augsburg', code: 'DAU1', createdAt: 2 },
    [`${ORG}/links/drivers`]: LINK,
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

/** What the preview hands the app, signed in as `role` (owner, manager or driver). */
export function world(role) {
  const me = PEOPLE[role];
  if (!me) throw new Error(`Nobody to be: "${role}" (${Object.keys(PEOPLE).join(', ')}).`);
  // calls: what a server function answers, by its name, for screens that ask one. Nothing runs for real.
  return { docs: docs(), user: { uid: me.uid, name: me.name, email: email(me) }, calls: { driverLink: LINK, syncDamageLog: { updated: 0 } }, picture };
}
