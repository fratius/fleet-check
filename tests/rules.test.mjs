// Firestore rules for the roles: app creator, owner, manager, driver. Runs against the Firestore emulator:
//   npx firebase-tools emulators:exec --only firestore --project demo-fleet "npm --prefix tests test"
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, or, orderBy, query, setDoc, updateDoc, where } from 'firebase/firestore';

let env;
const O = 'org1', O2 = 'org2', S1 = 'st1', S2 = 'st2';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fleet',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p, d) => setDoc(doc(db, p), d);
    await put(`orgs/${O}`, { name: 'DSP One', createdBy: 'own', createdAt: 1, stationsReady: true });
    await put(`orgs/${O2}`, { name: 'DSP Two', createdBy: 'own2', createdAt: 1, stationsReady: true });
    await put(`orgs/${O}/stations/${S1}`, { name: 'DXX1', code: 'DXX1', createdAt: 1 });
    await put(`orgs/${O}/stations/${S2}`, { name: 'DXX2', code: 'DXX2', createdAt: 2 });
    await put(`orgs/${O}/members/own`, { role: 'owner', stationIds: [], name: 'Owner', email: 'o@x' });
    await put(`orgs/${O}/members/legacy`, { role: 'admin', name: 'Old admin', email: 'a@x' });
    await put(`orgs/${O}/members/mgr1`, { role: 'manager', stationIds: [S1], name: 'Manager 1', email: 'm@x' });
    await put(`orgs/${O}/members/drv1`, { role: 'driver', stationIds: [S1], name: 'Driver 1', email: 'd1@x' });
    await put(`orgs/${O}/members/drv2`, { role: 'driver', stationIds: [S2], name: 'Driver 2', email: 'd2@x' });
    await put(`orgs/${O2}/members/own2`, { role: 'owner', stationIds: [], name: 'Owner 2', email: 'o2@x' });
    // Driver 1 has van 1 (assignment a1); van 3 at the same station is free; driver 3 at station 1 has no van.
    await put(`orgs/${O}/vehicles/v1`, { name: 'Van 1', stationId: S1, createdAt: 1, assignedTo: { assignmentId: 'a1', driverId: 'drv1', since: 1 } });
    await put(`orgs/${O}/vehicles/v3`, { name: 'Van 3', stationId: S1, createdAt: 3 });
    await put(`orgs/${O}/members/drv3`, { role: 'driver', stationIds: [S1], name: 'Driver 3', email: 'd3@x' });
    await put(`orgs/${O}/walkarounds/w9`, { vehicleId: 'v1', stationId: S1, createdBy: 'mgr1', createdAt: 9 });
    await put(`orgs/${O}/walkarounds/w10`, { vehicleId: 'v3', stationId: S1, createdBy: 'mgr1', createdAt: 10 });
    await put(`orgs/${O}/walkarounds/w11`, { vehicleId: 'v3', stationId: S1, createdBy: 'drv1', createdAt: 11 });
    await put(`orgs/${O}/checks/c4`, { vehicleId: 'v3', stationId: S1, walkId: 'w11', walkBy: 'drv1', status: 'submitted', spots: [], review: null, createdAt: 4 });
    await put(`orgs/${O}/checks/c5`, { vehicleId: 'v3', stationId: S1, walkId: 'w10', walkBy: 'mgr1', createdBy: 'mgr1', status: 'submitted', spots: [], review: null, createdAt: 5 });
    await put(`orgs/${O}/vehicles/v2`, { name: 'Van 2', stationId: S2, createdAt: 2 });
    await put(`orgs/${O2}/vehicles/x1`, { name: 'Other', stationId: 'z', createdAt: 1 });
    await put(`orgs/${O}/walkarounds/w1`, { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 1 });
    await put(`orgs/${O}/checks/c1`, { vehicleId: 'v1', stationId: S1, status: 'submitted', spots: [], review: null, createdAt: 1 });
    await put(`orgs/${O}/checks/c2`, { vehicleId: 'v2', stationId: S2, status: 'submitted', spots: [], review: null, createdAt: 2 });
    // A finished review (blind test, 26 Nov 2026, cause 2: locked until someone presses "Change the review").
    await put(`orgs/${O}/checks/c3`, { vehicleId: 'v1', stationId: S1, status: 'reviewed', spots: [{ photo: 0 }], reviewedAt: 1, createdAt: 3,
      review: { decisions: { 0: { damage: true, note: '', by: 'mgr1', byName: 'Manager 1', at: 1 } }, manual: [], by: 'mgr1', byName: 'Manager 1', at: 1 },
      reopens: [{ by: 'own', byName: 'Owner', at: 0 }] });
    await put(`orgs/${O}/scans/sc1`, { predicted: 'suv', verdict: null, actual: null, createdAt: 1 });
    await put(`orgs/${O}/assignments/a1`, { vehicleId: 'v1', driverId: 'drv1', driverName: 'Driver 1', stationId: S1, start: 1, end: null, createdAt: 1 });
    await put(`orgs/${O}/assignments/a2`, { vehicleId: 'v2', driverId: 'drv2', driverName: 'Driver 2', stationId: S2, start: 1, end: 5, createdAt: 1 });
    await put(`orgs/${O}/videos/vd1`, { vehicleId: 'v1', stationId: S1, by: 'drv1', kind: 'pickup', createdAt: 1 });
    await put(`orgs/${O}/videos/vd2`, { vehicleId: 'v1', stationId: S1, by: 'mgr1', kind: 'dropoff', createdAt: 1 });
    // The company's names (written by the server; drivers don't see other drivers' names, functions/src/names.ts).
    await put(`orgs/${O}/names/drv1`, { name: 'Driver 1', at: 1 });
    await put(`orgs/${O}/names/drv2`, { name: 'Driver 2', at: 1 });
    await put(`orgs/${O}/names/gone1`, { name: 'Left Driver', at: 1 });
    // The app creator viewing company O as a driver, a manager and an owner (three creator accounts, to test each
    // at once); a creator being themselves; and a driver who wrote a viewAs on their profile (means nothing).
    await put('users/vdrv', { orgId: O, viewAs: { org: O, role: 'driver', st: S1 } });
    await put('users/vmgr', { orgId: O, viewAs: { org: O, role: 'manager', st: S1 } });
    await put('users/vown', { orgId: O, viewAs: { org: O, role: 'owner', st: null } });
    await put('users/boss2', { orgId: O, viewAs: null });
    await put('users/drv2', { orgId: O, viewAs: { org: O, role: 'owner', st: null } });
    await put('config/push', { vapidPublicKey: 'BPUBLIC', updatedAt: 1 });
    await put('siteRequests/q1', { company: 'Some DSP', email: 'boss@dsp.de', phone: '+49 1', plan: 'basic', createdAt: 1 });
    await put('siteLimits/day-2026-10-26', { n: 3, day: '2026-10-26', at: 1 });
    await put(`orgs/${O}/vehicleDetails/v1`, { stationId: S1, createdAt: 1, ownership: 'leased', due: { hu: '2027-03-31' } });
    await put(`orgs/${O}/vehicleCosts/v1`, { createdAt: 1, monthly: 700, excessPerKm: 0.08 });
    await put(`orgs/${O}/imports/imp1`, { by: 'own', owner: true, count: 1, chunks: 1, createdAt: 1, until: 2 });
    await put(`orgs/${O}/imports/imp1/rows/0`, { rows: [{ plate: 'B-X 1', values: { monthly: 700 } }] });
    await put(`orgs/${O}/members/mgr2`, { role: 'manager', stationIds: [S2], name: 'Manager 2', email: 'm2@x' });
    await put(`orgs/${O}/driverRecords/drv1`, { stationId: S1, createdAt: 1, licenceClasses: ['B'], licenceValid: '2031-05-31', checks: [{ day: '2026-09-01', at: 1, by: 'mgr1', byName: 'Manager 1', ok: true, note: '' }] });
    await put(`orgs/${O}/driverRecords/drv2`, { stationId: S2, createdAt: 2, emergencyName: 'Ana', emergencyPhone: '+40 1' });
    await put(`orgs/${O}/incidents/i1`, { driverId: 'drv1', driverName: 'Driver 1', vehicleId: 'v1', vehicleName: 'Van 1', stationId: S1, day: '2026-10-01', time: '10:20', kind: 'fine', fineType: 'speeding', atFault: null, note: '', by: 'mgr1', byName: 'Manager 1', createdAt: 1 });
    await put(`orgs/${O}/incidents/i2`, { driverId: 'drv2', driverName: 'Driver 2', vehicleId: 'v2', vehicleName: 'Van 2', stationId: S2, day: '2026-10-02', time: null, kind: 'accident', fineType: null, atFault: 'no', note: '', by: 'own', byName: 'Owner', createdAt: 2 });
    await put(`orgs/${O}/tours/t1`, { driverId: 'drv1', vehicleId: 'v1', stationId: S1, km: 120, createdAt: 1, startAt: 1 });
    await put(`orgs/${O}/tours/t2`, { driverId: 'drv2', vehicleId: 'v2', stationId: S2, km: 90, createdAt: 2, startAt: 2 });
    await put(`orgs/${O}/readings/r1`, { driverId: 'drv1', by: 'drv1', vehicleId: 'v1', stationId: S1, odometerKm: 48000, createdAt: 1, at: 1 });
    await put(`orgs/${O}/routines/r1`, { key: 'Oil level', name: 'Oil level', how: 'weekly', days: null, vans: 'all', stationId: S1, photo: false, createdAt: 1 });
    await put(`orgs/${O}/routineDone/rd1`, { routineId: 'r1', vehicleId: 'v1', stationId: S1, by: 'drv1', byName: 'Driver 1', ok: true, at: 1, createdAt: 1 });
    await put(`orgs/${O}/purchases/b1`, { kind: 'fuel', status: 'waiting', vehicleId: 'v1', stationId: S1, by: 'drv1', byName: 'Driver 1', createdAt: 1, card: { needed: true, expected: '4471', result: 'mismatch' } });
    await put(`orgs/${O}/purchases/b2`, { kind: 'wash', status: 'done', vehicleId: 'v2', stationId: S2, by: 'drv2', byName: 'Driver 2', createdAt: 2, total: 12.9 });
    await put(`orgs/${O}/buyReads/br1`, { purchaseId: 'b1', step: 'card', by: 'drv1', createdAt: 1 });
    await put(`orgs/${O}/services/sv1`, { kind: 'service', name: null, day: '2026-11-02', km: 61200, cost: 389.5, garage: 'Autohaus Ost', note: 'Oil and filters', result: null, next: null, vehicleId: 'v1', vehicleName: 'V1', plate: 'V1', stationId: S1, by: 'mgr1', byName: 'Manager 1', createdAt: 1, edits: [] });
    await put(`orgs/${O}/serviceAppointments/ap1`, { kind: 'service', name: null, day: '2027-01-12', time: '09:00', at: 1, garage: 'Autohaus Ost', note: null, remind: 1440, remindAt: null, status: 'booked', vehicleId: 'v1', vehicleName: 'V1', plate: 'V1', stationId: S1, by: 'mgr1', byName: 'Manager 1', createdAt: 1, changes: [] });
    // A van's moves between stations (moveVan, server only), with the van's station (fix plan, 1 Dec 2026).
    await put(`orgs/${O}/vanMoves/mv1`, { vehicleId: 'v1', vehicleName: 'V1', from: S2, fromName: 'S2', to: S1, toName: 'S1', by: 'own', byName: 'Owner', at: 1, stationId: S1 });
    await put(`orgs/${O}/vanMoves/mv2`, { vehicleId: 'v2', vehicleName: 'V2', from: S1, fromName: 'S1', to: S2, toName: 'S2', by: 'own', byName: 'Owner', at: 2, stationId: S2 });
    await put(`orgs/${O}/serviceAppointments/ap2`, { kind: 'hu', name: null, day: '2027-01-14', time: '08:00', at: 2, garage: 'TÜV Süd', note: null, remind: 1440, remindAt: null, status: 'booked', vehicleId: 'v2', vehicleName: 'V2', plate: 'V2', stationId: S2, by: 'own', byName: 'Owner', createdAt: 2, changes: [] });
    await put(`orgs/${O}/services/sv2`, { kind: 'hu', name: null, day: '2026-10-12', km: 80400, cost: 139, garage: 'TÜV Süd', note: null, result: 'passed', next: { hu: '2027-10-31' }, vehicleId: 'v2', vehicleName: 'V2', plate: 'V2', stationId: S2, by: 'own', byName: 'Owner', createdAt: 2, edits: [] });
    await put(`orgs/${O}/serviceNags/hu_v1_2027-03-31`, { kind: 'hu', vehicleId: 'v1', hu: '2027-03-31', at: 1 });
    await put(`orgs/${O}/dashReads/d1`, { by: 'drv1', vehicleId: 'v1', createdAt: 1 });
    await put(`orgs/${O}/docReads/k1`, { by: 'mgr1', target: 'van', kind: 'registration certificate', found: 9, createdAt: 1 });
    await put(`orgs/${O}/damageLog/c1`, { checkId: 'c1', vehicleId: 'v1', stationId: S1, n: 1, drivers: [{ id: 'drv1', name: 'Driver 1' }], driverIds: ['drv1'], foundAt: 1, createdAt: 1 });
    await put(`orgs/${O}/vehicleDetails/v2`, { stationId: S2, createdAt: 2, ownership: 'owned' });
    await put(`orgs/${O}/checkUsage/c1`, { checkId: 'c1', stationId: S1, createdAt: 1, pass1: { ms: 9000, cost: 0.2 }, pass2: null });
    await put(`orgs/${O}/compares/w1`, { walkId: 'w1', vehicleId: 'v1', stationId: S1, createdAt: 1, status: 'done', cost: 0.02, frames: [] });
    await put('users/drv1/push/p1', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'x', auth: 'y' }, createdAt: 1, device: 'Android phone' });
    const inv = (role, stationId) => ({ orgId: O, orgName: 'DSP One', role, stationId, stationName: 'x', createdBy: 'own', createdAt: 1, expiresAt: Date.now() + 86400000, usedBy: null });
    await put(`invites/DRVLINK1xxxxxxxxxxxxxxxx`, { token: 'DRVLINK1xxxxxxxxxxxxxxxx', ...inv('driver', S1) });
    await put(`invites/DRVLINK2xxxxxxxxxxxxxxxx`, { token: 'DRVLINK2xxxxxxxxxxxxxxxx', ...inv('driver', S2) });
    await put(`invites/MGRLINK1xxxxxxxxxxxxxxxx`, { token: 'MGRLINK1xxxxxxxxxxxxxxxx', ...inv('manager', S2) });
    // The company's driver link, and two drivers waiting for approval (one per station).
    await put('companyLinks/COMPANYLINKxxxxxxxxxxxxxxxxxxxxx', { orgId: O, active: true, token: 'COMPANYLINKxxxxxxxxxxxxxxxxxxxxx', createdAt: 1, createdBy: 'own', createdByName: 'Owner' });
    await put(`orgs/${O}/links/drivers`, { token: 'COMPANYLINKxxxxxxxxxxxxxxxxxxxxx', createdAt: 1, createdBy: 'own', createdByName: 'Owner' });
    const jr = (uid, stationId) => ({ uid, name: uid, firstName: uid, lastName: 'X', phone: '+49 1', email: `${uid}@x`, transporterId: '', stationId, stationName: 'x', link: 'COMPANYLINKxxxxxxxxxxxxxxxxxxxxx', createdAt: 1, expiresAt: Date.now() + 1e9, status: 'pending' });
    await put(`orgs/${O}/joinRequests/wait1`, jr('wait1', S1));
    await put(`orgs/${O}/joinRequests/wait2`, jr('wait2', S2));
    await put('users/wait1', { pendingJoin: { orgId: O, orgName: 'DSP One', stationName: 'x', at: 1 }, signedUpAs: 'driver' });
  });
});

const as = (uid, claims = {}) => env.authenticatedContext(uid, claims).firestore();
const vehiclesAt = (db, ids) => query(collection(db, `orgs/${O}/vehicles`), where('stationId', 'in', ids));
const review = { review: { decisions: { 0: { damage: true, note: '', by: 'x', byName: 'x', at: 1 } }, manual: [], by: 'x', byName: 'x', at: 1 }, status: 'reviewed', reviewedAt: 1 };

describe('reading vans', () => {
  test('owner reads every van', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/vehicles`))));
  test('old "admin" role counts as owner', () => assertSucceeds(getDocs(collection(as('legacy'), `orgs/${O}/vehicles`))));
  test('manager reads vans of their station', () => assertSucceeds(getDocs(vehiclesAt(as('mgr1'), [S1]))));
  test('manager cannot list every van', () => assertFails(getDocs(collection(as('mgr1'), `orgs/${O}/vehicles`))));
  test('manager cannot read a van of another station', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v2`))));
  // Drivers see only the van they have (product owner, 2026-11-26; blind test, cause 3a).
  const myVans = (db, uid) => query(collection(db, `orgs/${O}/vehicles`), where('assignedTo.driverId', '==', uid));
  test('a driver reads the van they have: in their list and by link', async () => {
    const got = await assertSucceeds(getDocs(myVans(as('drv1'), 'drv1')));
    assert.deepEqual(got.docs.map((d) => d.id), ['v1']);
    await assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/vehicles/v1`)));
  });
  test('a driver cannot list the vans of their station', () => assertFails(getDocs(vehiclesAt(as('drv1'), [S1]))));
  test('a driver cannot read another van of their station by link', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/vehicles/v3`))));
  test('a driver cannot list another driver\'s van', () => assertFails(getDocs(myVans(as('drv3'), 'drv1'))));
  test('a driver without a van reads an empty list, and not the van of the driver next to them', async () => {
    assert.equal((await assertSucceeds(getDocs(myVans(as('drv3'), 'drv3')))).size, 0);
    await assertFails(getDoc(doc(as('drv3'), `orgs/${O}/vehicles/v1`)));
  });
  test('driver cannot query another station', () => assertFails(getDocs(vehiclesAt(as('drv1'), [S2]))));
  test('owner of another company sees nothing here', () => assertFails(getDoc(doc(as('own2'), `orgs/${O}/vehicles/v1`))));
  test('app creator reads every company', () => assertSucceeds(getDocs(collection(as('boss', { creator: true }), `orgs/${O}/vehicles`))));
  test('app creator lists companies', () => assertSucceeds(getDocs(collection(as('boss', { creator: true }), 'orgs'))));
  test('nobody deletes a company from the app', () => assertFails(deleteDoc(doc(as('boss', { creator: true }), `orgs/${O}`))));
  test('others cannot list companies', () => assertFails(getDocs(collection(as('own'), 'orgs'))));
  test('stranger cannot read a company', () => assertFails(getDoc(doc(as('nobody'), `orgs/${O}`))));
});

describe('changing vans', () => {
  test('manager adds a van to their station', () => assertSucceeds(setDoc(doc(as('mgr1'), `orgs/${O}/vehicles/n1`), { name: 'New', stationId: S1, createdAt: 3 })));
  test('manager cannot add a van to another station', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/vehicles/n2`), { name: 'New', stationId: S2, createdAt: 3 })));
  test('manager cannot move a van to another station', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { stationId: S2 })));
  test('vans move between stations only through the server', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/vehicles/v1`), { stationId: S2 })));
  test('manager edits a van of their station', () => assertSucceeds(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { name: 'Van 1b', plate: 'B X 1' })));
  test('nobody sets the driver of a van from the app', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/vehicles/v1`), { assignedTo: { driverId: 'drv1' } })));
  test('nobody retires a van from the app', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/vehicles/v1`), { retired: true })));
  test('nobody writes the van\'s km or warning lights from the app', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { dash: { km: 1, warnings: [] } })));
  test('not even the owner', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/vehicles/v1`), { dash: { km: 1, warnings: [] } })));
  test('a new van cannot come with km from a dashboard', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/vehicles/n8`), { name: 'New', stationId: S1, createdAt: 3, dash: { km: 1 } })));
  test('a new van cannot come with a driver', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/vehicles/n9`), { name: 'New', stationId: S1, createdAt: 3, assignedTo: { driverId: 'drv1' } })));
  test('driver cannot add a van', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/vehicles/n3`), { name: 'New', stationId: S1, createdAt: 3 })));
  test('driver cannot remove a van', () => assertFails(deleteDoc(doc(as('drv1'), `orgs/${O}/vehicles/v1`))));
  test('manager cannot delete a van (history stays)', () => assertFails(deleteDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`))));
  test('owner cannot delete a van (history stays)', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/vehicles/v1`))));
  test('app creator cannot delete a van either', () => assertFails(deleteDoc(doc(as('boss', { creator: true }), `orgs/${O}/vehicles/v1`))));
});

describe('van history', () => {
  const hist = (db, f, v) => getDocs(query(collection(db, `orgs/${O}/assignments`), where(f, '==', v)));
  test('owner reads all history', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/assignments`))));
  test('manager reads the history of their station', () => assertSucceeds(getDocs(query(collection(as('mgr1'), `orgs/${O}/assignments`), where('stationId', 'in', [S1])))));
  test('manager cannot read another station\'s history', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/assignments/a2`))));
  test('driver reads their own history', () => assertSucceeds(hist(as('drv1'), 'driverId', 'drv1')));
  test('driver cannot read other drivers\' history', () => assertFails(hist(as('drv1'), 'driverId', 'drv2')));
  test('driver cannot read the whole station history', () => assertFails(getDocs(query(collection(as('drv1'), `orgs/${O}/assignments`), where('stationId', 'in', [S1])))));
  test('nobody writes history from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/assignments/a9`), { vehicleId: 'v1', driverId: 'drv1', stationId: S1, start: 2, end: null })));
  test('nobody edits history', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/assignments/a1`), { end: 9 })));
  test('nobody deletes a walk-around', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/walkarounds/w1`))));
  test('nobody deletes a damage check', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/checks/c1`))));
  test('nobody deletes history, owner included', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/assignments/a2`))));
  test('the app creator cannot delete history either', () => assertFails(deleteDoc(doc(as('boss', { creator: true }), `orgs/${O}/assignments/a2`))));
});

// Product owner, 28 Dec 2026: a follow-up in Review is cleared with "Done" (and Undo) by an owner or the station's fleet
// manager. The record says who and when; nothing is deleted.
describe('follow-ups cleared in Review', () => {
  const mark = (by, extra = {}) => ({ vehicleId: 'v1', stationId: S1, kind: 'problem', done: true, by, byName: by, at: Date.now(), createdAt: Date.now(), about: { note: 'x' }, ...extra });
  const rd = (db, id) => doc(db, `orgs/${O}/reviewDone/${id}`);
  test('a fleet manager marks one done at their station', () => assertSucceeds(setDoc(rd(as('mgr1'), 'v1~problem~r1'), mark('mgr1'))));
  test('an owner marks one done at any station', () => assertSucceeds(setDoc(rd(as('own'), 'v2~problem~r2'), mark('own', { vehicleId: 'v2', stationId: S2 }))));
  test('and it can be undone', async () => {
    await setDoc(rd(as('mgr1'), 'v1~problem~r3'), mark('mgr1'));
    await assertSucceeds(setDoc(rd(as('mgr1'), 'v1~problem~r3'), mark('mgr1', { done: false })));
  });
  test('a driver can\'t mark one', () => assertFails(setDoc(rd(as('drv1'), 'v1~problem~r4'), mark('drv1'))));
  test('nor a fleet manager of another station', () => assertFails(setDoc(rd(as('mgr2'), 'v1~problem~r5'), mark('mgr2'))));
  test('nobody in someone else\'s name', () => assertFails(setDoc(rd(as('mgr1'), 'v1~problem~r6'), mark('own'))));
  test('it is at the van\'s station', () => assertFails(setDoc(rd(as('own'), 'v1~problem~r7'), mark('own', { stationId: S2 }))));
  test('and named after the van', () => assertFails(setDoc(rd(as('mgr1'), 'v2~problem~r8'), mark('mgr1'))));
  test('with nothing else on it', () => assertFails(setDoc(rd(as('mgr1'), 'v1~problem~r9'), mark('mgr1', { hidden: true }))));
  // Blind test, 28 Dec 2026: a "Done" made without a connection replaced who had cleared the item first.
  test('the first "Done" stays: a later one doesn\'t replace who and when; after "Undo" it can be done again', async () => {
    await setDoc(rd(as('own'), 'v1~problem~r12'), mark('own'));
    await assertFails(setDoc(rd(as('mgr1'), 'v1~problem~r12'), mark('mgr1')));
    await assertFails(updateDoc(rd(as('mgr1'), 'v1~problem~r12'), mark('mgr1')));
    await assertFails(setDoc(rd(as('own'), 'v1~problem~r12'), mark('own')));
    // Tapped before the one that's there, and arriving after it (a phone without a connection): the first tap counts.
    await assertSucceeds(setDoc(rd(as('mgr1'), 'v1~problem~r12'), mark('mgr1', { at: Date.now() - 60_000, createdAt: Date.now() - 60_000 })));
    await assertSucceeds(setDoc(rd(as('mgr1'), 'v1~problem~r12'), mark('mgr1', { done: false })));
    await assertSucceeds(setDoc(rd(as('own'), 'v1~problem~r12'), mark('own')));
  });
  test('nobody deletes one, not even the owner', async () => {
    await setDoc(rd(as('mgr1'), 'v1~problem~r10'), mark('mgr1'));
    await assertFails(deleteDoc(rd(as('own'), 'v1~problem~r10')));
  });
  test('owners and the station\'s managers read them; drivers and other stations don\'t', async () => {
    await setDoc(rd(as('mgr1'), 'v1~problem~r11'), mark('mgr1'));
    await assertSucceeds(getDoc(rd(as('own'), 'v1~problem~r11')));
    await assertSucceeds(getDocs(query(collection(as('mgr1'), `orgs/${O}/reviewDone`), where('stationId', 'in', [S1]), orderBy('createdAt', 'desc'))));
    await assertFails(getDoc(rd(as('drv1'), 'v1~problem~r11')));
    await assertFails(getDoc(rd(as('mgr2'), 'v1~problem~r11')));
  });
});

describe('walk-arounds and checks', () => {
  // Drivers read the walk-arounds they took and those of the van they have, the checks of their photos and of their
  // van; nothing else of the station (blind test, cause 3a).
  const mine = (db, c, f, uid) => query(collection(db, `orgs/${O}/${c}`), where(f, '==', uid));
  test('a driver reads the walk-arounds they took (their list), and the manager\'s of the van they have', async () => {
    const got = await assertSucceeds(getDocs(mine(as('drv1'), 'walkarounds', 'createdBy', 'drv1')));
    assert.deepEqual(got.docs.map((d) => d.id).sort(), ['w1', 'w11']);
    await assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w9`)));
  });
  test('a driver cannot read another walk-around of the station', async () => {
    await assertFails(getDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w10`)));
    await assertFails(getDoc(doc(as('drv3'), `orgs/${O}/walkarounds/w1`)));
    await assertFails(getDocs(query(collection(as('drv1'), `orgs/${O}/walkarounds`), where('stationId', 'in', [S1]))));
    await assertFails(getDocs(mine(as('drv3'), 'walkarounds', 'createdBy', 'drv1')));
  });
  test('a driver reads the checks of their photos (their list) and of the van they have', async () => {
    const got = await assertSucceeds(getDocs(mine(as('drv1'), 'checks', 'walkBy', 'drv1')));
    assert.deepEqual(got.docs.map((d) => d.id), ['c4']);
    await assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/checks/c1`)));
  });
  test('the app\'s lists for a driver: checks of their photos or that they ran (older checks have no walkBy), and their van\'s records', async () => {
    await assertSucceeds(getDocs(query(collection(as('drv1'), `orgs/${O}/checks`), or(where('walkBy', '==', 'drv1'), where('createdBy', '==', 'drv1')))));
    // The van page (watchVanRecords): the van they have, not another one.
    const recs = (db, c, v) => query(collection(db, `orgs/${O}/${c}`), where('vehicleId', '==', v), where('stationId', 'in', [S1]));
    for (const c of ['walkarounds', 'checks']) {
      await assertSucceeds(getDocs(recs(as('drv1'), c, 'v1')));
      await assertFails(getDocs(recs(as('drv1'), c, 'v3')));
      await assertFails(getDocs(recs(as('drv3'), c, 'v1')));
    }
  });
  test('a driver cannot read another check of the station', async () => {
    await assertFails(getDoc(doc(as('drv1'), `orgs/${O}/checks/c5`)));
    await assertFails(getDoc(doc(as('drv3'), `orgs/${O}/checks/c1`)));
    await assertFails(getDoc(doc(as('drv3'), `orgs/${O}/checks/c4`)));
    await assertFails(getDocs(query(collection(as('drv1'), `orgs/${O}/checks`), where('stationId', 'in', [S1]))));
  });
  test('the station\'s manager reads them all; another station\'s driver none', async () => {
    for (const id of ['w1', 'w9', 'w10', 'w11']) await assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/walkarounds/${id}`)));
    for (const id of ['c1', 'c4', 'c5']) await assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/checks/${id}`)));
    await assertFails(getDoc(doc(as('drv2'), `orgs/${O}/walkarounds/w1`)));
  });
  test('driver saves a walk-around at their station', () => assertSucceeds(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w2`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 2 })));
  test('driver cannot save one for another station', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w3`), { vehicleId: 'v2', stationId: S2, createdBy: 'drv1', createdAt: 2 })));
  test('nobody writes a video record from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/videos/x1`), { vehicleId: 'v1', stationId: S1, by: 'own', kind: 'pickup' })));
  test('a driver cannot write their own video record (the server checks the video first)', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/videos/x2`), { vehicleId: 'v1', stationId: S1, by: 'drv1', kind: 'pickup' })));
  test('manager watches videos of their station', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/videos/vd1`))));
  test('a driver sees their own videos', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/videos/vd1`))));
  test('a driver does not see other people\'s videos', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/videos/vd2`))));
  test('a driver of another station does not see them', () => assertFails(getDoc(doc(as('drv2'), `orgs/${O}/videos/vd1`))));
  test('nobody changes a video record', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/videos/vd1`), { kind: 'dropoff' })));
  test('nobody deletes a video record', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/videos/vd1`))));
  const note = (by, extra = {}) => ({ vehicleId: 'v1', stationId: S1, damageKey: 'c1:0', text: 'Driver says it was there before', by, byName: by, createdAt: Date.now(), ...extra });
  test('manager comments on a damage at their station', () => assertSucceeds(setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n1`), note('mgr1'))));
  test('owner comments on any damage', () => assertSucceeds(setDoc(doc(as('own'), `orgs/${O}/damageNotes/n2`), note('own'))));
  test('drivers cannot comment on damage', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/damageNotes/n3`), note('drv1'))));
  test('nobody comments in someone else\'s name', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n4`), note('own'))));
  test('a comment must match the van\'s station', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/damageNotes/n5`), note('own', { stationId: S2 }))));
  test('a manager cannot comment on damage at another station', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n6`), note('mgr1', { vehicleId: 'v2', stationId: S2 }))));
  test('comments carry the real time', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n7`), note('mgr1', { createdAt: 1 }))));
  test('comments are kept: no edits', async () => {
    await setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n8`), note('mgr1'));
    await assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n8`), { text: 'changed' }));
  });
  test('comments are kept: no deletes, not even by the owner', async () => {
    await setDoc(doc(as('own'), `orgs/${O}/damageNotes/n9`), note('own'));
    await assertFails(deleteDoc(doc(as('own'), `orgs/${O}/damageNotes/n9`)));
  });
  test('drivers do not read damage comments', async () => {
    await setDoc(doc(as('mgr1'), `orgs/${O}/damageNotes/n10`), note('mgr1'));
    await assertFails(getDoc(doc(as('drv1'), `orgs/${O}/damageNotes/n10`)));
  });
  test('nobody marks their own photos as a pick-up or drop-off (only the server does)', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w5`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 2, handover: { kind: 'pickup', assignmentId: 'a1' } })));
  test('nobody edits a walk-around', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w1`), { taken: 14 })));
  test('nobody keeps their own photos longer (only the server marks damage)', async () => {
    await assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w6`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 2, keepUntil: 9e12 }));
    await assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/walkarounds/w7`), { vehicleId: 'v1', stationId: S1, createdBy: 'mgr1', createdAt: 2, keepMark: { by: 'mgr1' } }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}/walkarounds/w1`), { keepUntil: 9e12 }));
    await assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w8`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 2, mediaDeletedAt: 3 }));
    // How the automatic damage comparison went is the server's too.
    await assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w9`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 2, cmp: { status: 'done', found: 0 } }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}/walkarounds/w1`), { cmp: { status: 'done', found: 0 } }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}/walkarounds/w1`), { mediaDeletedAt: 3 }));
  });
  test('nobody writes how long a check\'s photos are kept, not even its manager', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), { keepUntil: 9e12 })));
  test('nobody marks a check\'s photos as deleted, not even its manager', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), { mediaDeletedAt: 3 })));
  test('driver cannot save one in someone else\'s name', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/walkarounds/w4`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv9', createdAt: 2 })));
  test('driver cannot create a check (only the server does)', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/checks/c9`), { stationId: S1, createdAt: 2 })));
  test('driver cannot approve damage', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/checks/c1`), review)));
  test('manager approves damage at their station', () => assertSucceeds(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), review)));
  test('manager cannot change the AI result', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), { spots: [{ x: 1 }] })));
  test('manager cannot review another station', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c2`), review)));
  test('owner reviews any station', () => assertSucceeds(updateDoc(doc(as('own'), `orgs/${O}/checks/c2`), review)));
});

// Blind test, 26 Nov 2026, cause 2 (A3): after "Finish review" nothing changes until someone presses "Change the
// review"; that only sets the check back to waiting and adds who reopened it and when.
describe('a finished damage review is locked until it is reopened', () => {
  const c3 = (db) => doc(db, `orgs/${O}/checks/c3`);
  const earlier = { by: 'own', byName: 'Owner', at: 0 };
  const changed = { review: { decisions: { 0: { damage: false, note: '', by: 'mgr1', byName: 'Manager 1', at: 2 } }, manual: [], by: 'mgr1', byName: 'Manager 1', at: 2 } };
  const reopen = (by, name, extra = {}) => ({ status: 'submitted', reopens: [earlier, { by, byName: name, at: 5 }], ...extra });
  test('its manager can\'t change a decision', () => assertFails(updateDoc(c3(as('mgr1')), changed)));
  test('nor the owner', () => assertFails(updateDoc(c3(as('own')), changed)));
  test('nor add damage the AI missed', () => assertFails(updateDoc(c3(as('mgr1')), { 'review.manual': [{ panel: 'Rear door', type: 'dent', note: '', by: 'mgr1', byName: 'Manager 1', at: 2 }] })));
  test('nor finish it again with other decisions', () => assertFails(updateDoc(c3(as('mgr1')), { ...changed, status: 'reviewed', reviewedAt: 2 })));
  test('its manager reopens it: back to waiting, with who and when', () => assertSucceeds(updateDoc(c3(as('mgr1')), reopen('mgr1', 'Manager 1'))));
  test('the owner reopens it', () => assertSucceeds(updateDoc(c3(as('own')), reopen('own', 'Owner'))));
  test('not without saying who and when', () => assertFails(updateDoc(c3(as('mgr1')), { status: 'submitted' })));
  test('not in someone else\'s name', () => assertFails(updateDoc(c3(as('mgr1')), reopen('own', 'Owner'))));
  test('not leaving out an earlier reopening', () => assertFails(updateDoc(c3(as('mgr1')), { status: 'submitted', reopens: [{ by: 'mgr1', byName: 'Manager 1', at: 5 }] })));
  test('not changing the decisions in the same step', () => assertFails(updateDoc(c3(as('mgr1')), reopen('mgr1', 'Manager 1', changed))));
  test('not to another state', () => assertFails(updateDoc(c3(as('mgr1')), { ...reopen('mgr1', 'Manager 1'), status: 'checking' })));
  test('not by a driver', () => assertFails(updateDoc(c3(as('drv1')), reopen('drv1', 'Driver 1'))));
  test('not by a manager of another station', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `orgs/${O}/members/mgr2`), { role: 'manager', stationIds: [S2], name: 'Manager 2', email: 'm2@x' }));
    await assertFails(updateDoc(c3(as('mgr2')), reopen('mgr2', 'Manager 2')));
  });
  test('reopened, it can be changed and finished again', async () => {
    await assertSucceeds(updateDoc(c3(as('mgr1')), reopen('mgr1', 'Manager 1')));
    await assertSucceeds(updateDoc(c3(as('mgr1')), changed));
    await assertSucceeds(updateDoc(c3(as('mgr1')), { status: 'reviewed', reviewedAt: 6 }));
    await assertFails(updateDoc(c3(as('mgr1')), { review: review.review }));
  });
  test('the first reopening of a review (no earlier ones)', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `orgs/${O}/checks/c3`), { reopens: deleteField() }));
    await assertFails(updateDoc(c3(as('mgr1')), { status: 'submitted', reopens: [] }));
    await assertSucceeds(updateDoc(c3(as('mgr1')), { status: 'submitted', reopens: [{ by: 'mgr1', byName: 'Manager 1', at: 5 }] }));
  });
  test('a review still open can\'t write reopenings', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), { reopens: [{ by: 'mgr1', byName: 'Manager 1', at: 5 }] })));
});

describe('type scans', () => {
  test('a driver can\'t mark one', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/scans/sc1`), { verdict: 'correct', actual: 'suv' })));
  test('nobody changes what the AI said', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/scans/sc1`), { predicted: 'van' })));
  test('nobody adds one from the app (only the server)', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/scans/sc9`), { predicted: 'van', createdAt: 2 })));
  test('nobody deletes one', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/scans/sc1`))));
  test('another company\'s owner can\'t mark one', () => assertFails(updateDoc(doc(as('own2'), `orgs/${O}/scans/sc1`), { verdict: 'correct', actual: 'suv' })));
  test('driver cannot read type scans', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/scans/sc1`))));
  test('manager marks a type scan right or wrong', () => assertSucceeds(updateDoc(doc(as('mgr1'), `orgs/${O}/scans/sc1`), { verdict: 'correct', actual: 'suv' })));
});

describe('people and invites', () => {
  test('nobody adds themselves to a company from the app (only invite links on the server)', () => assertFails(setDoc(doc(as('new1'), `orgs/${O}/members/new1`), { role: 'driver', stationIds: [S1], name: 'N', email: 'n@x' })));
  test('invite links cannot be made from the app', () => assertFails(setDoc(doc(as('own'), 'invites/NEWLINKxxxxxxxxxxxxxxxxx'), { orgId: O, role: 'driver', stationId: S1, createdBy: 'own', createdAt: 2, expiresAt: Date.now() + 1e9, usedBy: null })));
  test('invite links cannot be marked used from the app', () => assertFails(updateDoc(doc(as('new1'), 'invites/DRVLINK1xxxxxxxxxxxxxxxx'), { usedBy: 'new1' })));
  test('anyone signed in can look up a link they were sent', () => assertSucceeds(getDoc(doc(as('new1'), 'invites/DRVLINK1xxxxxxxxxxxxxxxx'))));
  test('owner sees the links of the company', () => assertSucceeds(getDocs(query(collection(as('own'), 'invites'), where('orgId', '==', O)))));
  test('manager sees the links of the company', () => assertSucceeds(getDocs(query(collection(as('mgr1'), 'invites'), where('orgId', '==', O)))));
  test('driver cannot list links', () => assertFails(getDocs(query(collection(as('drv1'), 'invites'), where('orgId', '==', O)))));
  test('owner of another company cannot list links', () => assertFails(getDocs(query(collection(as('own2'), 'invites'), where('orgId', '==', O)))));
  test('manager cancels a driver link of their station', () => assertSucceeds(deleteDoc(doc(as('mgr1'), 'invites/DRVLINK1xxxxxxxxxxxxxxxx'))));
  test('manager cannot cancel a link of another station', () => assertFails(deleteDoc(doc(as('mgr1'), 'invites/DRVLINK2xxxxxxxxxxxxxxxx'))));
  test('manager cannot cancel a manager link', () => assertFails(deleteDoc(doc(as('mgr1'), 'invites/MGRLINK1xxxxxxxxxxxxxxxx'))));
  test('owner cancels any link', () => assertSucceeds(deleteDoc(doc(as('own'), 'invites/MGRLINK1xxxxxxxxxxxxxxxx'))));
  test('people update their own phone number', () => assertSucceeds(updateDoc(doc(as('drv1'), `orgs/${O}/members/drv1`), { phone: '+49 170 1', transporterId: 'A1' })));
  test('people cannot change their own station', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/members/drv1`), { stationIds: [S2] })));
  test('people cannot change someone else\'s details', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/members/drv2`), { phone: '1' })));
  test('driver cannot list people', () => assertFails(getDocs(collection(as('drv1'), `orgs/${O}/members`))));
  test('driver reads their own membership', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/members/drv1`))));
  // Who sees which people (product owner, 22 Nov 2026; qa/FEATURES.md 1.3a–1.3d).
  const peopleAt = (db, sts) => query(collection(db, `orgs/${O}/members`), where('stationIds', 'array-contains-any', sts));
  test('A1: a manager lists the people of their own station', async () => {
    const snap = await assertSucceeds(getDocs(peopleAt(as('mgr1'), [S1])));
    const ids = snap.docs.map((d) => d.id).sort();
    if (ids.join() !== 'drv1,drv3,mgr1') throw new Error(`listed ${ids}`);
  });
  test('A1: a manager reads a driver of their own station', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/members/drv1`))));
  test('A1: a manager can\'t read a driver of another station (phone, email, Transporter ID)', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/members/drv2`))));
  test('A1: a manager can\'t list the whole company, or another station\'s people', async () => {
    await assertFails(getDocs(collection(as('mgr1'), `orgs/${O}/members`)));
    await assertFails(getDocs(peopleAt(as('mgr1'), [S2])));
    await assertFails(getDocs(peopleAt(as('mgr1'), [S1, S2])));
  });
  test('A1: a person who left the manager\'s station reads as gone, not refused', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/members/left1`))));
  test('A2: the owner still reads and lists everyone', async () => {
    await assertSucceeds(getDoc(doc(as('own'), `orgs/${O}/members/drv2`)));
    const snap = await assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/members`)));
    if (snap.size < 5) throw new Error(`owner listed ${snap.size}`);
  });
  test('A3: a manager still reads every staff name (names), but not another station\'s manager\'s record', async () => {
    await assertSucceeds(getDocs(collection(as('mgr1'), `orgs/${O}/names`)));
    await assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/members/mgr2`)));
  });
  test('A4: a driver still reads only themselves', async () => {
    await assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/members/drv1`)));
    await assertFails(getDoc(doc(as('drv1'), `orgs/${O}/members/mgr1`)));
    await assertFails(getDocs(peopleAt(as('drv1'), [S1])));
  });
  test('removing people goes through the server, even for the owner', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/members/drv1`))));
  test('manager cannot remove a driver from the app (removePerson ends their van)', () => assertFails(deleteDoc(doc(as('mgr1'), `orgs/${O}/members/drv1`))));
  test('manager cannot remove a driver of another station', () => assertFails(deleteDoc(doc(as('mgr1'), `orgs/${O}/members/drv2`))));
  test('manager cannot remove the owner', () => assertFails(deleteDoc(doc(as('mgr1'), `orgs/${O}/members/own`))));
  test('station changes go through the server, even for the owner (changePerson)', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/members/mgr1`), { stationIds: [S2] })));
  test('role changes go through the server, even for the owner', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/members/drv1`), { role: 'manager' })));
  test('manager cannot move drivers', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/members/drv1`), { stationIds: [S2] })));
  test('nobody changes their own role', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/members/mgr1`), { role: 'owner' })));
  test('a driver cannot delete their own membership from the app (their van and history stay right)', () => assertFails(deleteDoc(doc(as('drv1'), `orgs/${O}/members/drv1`))));
  test('the owner cannot leave their own company', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/members/own`))));
  test('owner adds a station', () => assertSucceeds(setDoc(doc(as('own'), `orgs/${O}/stations/st3`), { name: 'DXX3', code: 'DXX3', createdAt: 3 })));
  test('manager cannot add a station', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/stations/st4`), { name: 'DXX4', code: 'DXX4', createdAt: 3 })));
  test('owner renames a station', () => assertSucceeds(updateDoc(doc(as('own'), `orgs/${O}/stations/${S1}`), { name: 'DXX1 Berlin' })));
  test('driver self pick-up is switched on only through the server, even by the owner', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/stations/${S1}`), { selfAssign: true })));
  test('a new station cannot start with driver self pick-up on', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/stations/st5`), { name: 'DXX5', code: '', createdAt: 3, selfAssign: true })));
  test('manager cannot switch driver self pick-up from the app', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/stations/${S1}`), { selfAssign: true })));
  test('driver cannot switch driver self pick-up', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/stations/${S1}`), { selfAssign: true })));
  test('driver reads station names', () => assertSucceeds(getDocs(collection(as('drv1'), `orgs/${O}/stations`))));
});

describe('the company driver link and drivers waiting for approval', () => {
  const reqs = (db, ids) => query(collection(db, `orgs/${O}/joinRequests`), where('status', '==', 'pending'), where('stationId', 'in', ids));
  test('nobody reads the server\'s list of company links', () => assertFails(getDoc(doc(as('own'), 'companyLinks/COMPANYLINKxxxxxxxxxxxxxxxxxxxxx'))));
  test('nobody makes a company link from the app', () => assertFails(setDoc(doc(as('own'), 'companyLinks/NEWxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'), { orgId: O, active: true })));
  test('owner reads the company\'s driver link', () => assertSucceeds(getDoc(doc(as('own'), `orgs/${O}/links/drivers`))));
  test('manager reads the company\'s driver link', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/links/drivers`))));
  test('driver cannot read the driver link', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/links/drivers`))));
  test('outsider cannot read the driver link', () => assertFails(getDoc(doc(as('wait1'), `orgs/${O}/links/drivers`))));
  test('nobody changes the driver link from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/links/drivers`), { token: 'MINE' })));
  test('owner lists every request', () => assertSucceeds(getDocs(query(collection(as('own'), `orgs/${O}/joinRequests`), where('status', '==', 'pending')))));
  test('manager lists the requests of their station', () => assertSucceeds(getDocs(reqs(as('mgr1'), [S1]))));
  test('manager cannot list requests of another station', () => assertFails(getDocs(reqs(as('mgr1'), [S2]))));
  test('manager cannot read a request for another station', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/joinRequests/wait2`))));
  test('driver cannot read requests', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/joinRequests/wait1`))));
  test('the person reads their own request', () => assertSucceeds(getDoc(doc(as('wait1'), `orgs/${O}/joinRequests/wait1`))));
  test('the person cannot read someone else\'s request', () => assertFails(getDoc(doc(as('wait1'), `orgs/${O}/joinRequests/wait2`))));
  test('the person cannot approve themselves', () => assertFails(updateDoc(doc(as('wait1'), `orgs/${O}/joinRequests/wait1`), { status: 'approved' })));
  test('a manager cannot approve from the app (only through the server)', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/joinRequests/wait1`), { status: 'approved' })));
  test('nobody writes a request from the app', () => assertFails(setDoc(doc(as('new1'), `orgs/${O}/joinRequests/new1`), { uid: 'new1', stationId: S1, status: 'pending' })));
  test('someone waiting sees nothing of the company', () => assertFails(getDocs(vehiclesAt(as('wait1'), [S1]))));
  test('someone waiting cannot read the company', () => assertFails(getDoc(doc(as('wait1'), `orgs/${O}`))));
  test('the person cannot add themselves while waiting', () => assertFails(setDoc(doc(as('wait1'), `orgs/${O}/members/wait1`), { role: 'driver', stationIds: [S1], name: 'W', email: 'w@x' })));
  test('the person cannot change their waiting note', () => assertFails(updateDoc(doc(as('wait1'), 'users/wait1'), { pendingJoin: { orgId: O2 } })));
  test('the person cannot write a waiting note on a new profile', () => assertFails(setDoc(doc(as('new2'), 'users/new2'), { pendingJoin: { orgId: O } })));
  // A request that ended without joining (rejected, expired) is kept on the profile by the server only (fix plan 6.7).
  test('the person cannot write or change a decided request', () => assertFails(updateDoc(doc(as('wait1'), 'users/wait1'), { joinDecided: { orgId: O, status: 'rejected', againAt: 0 } })));
  test('the person cannot write a decided request on a new profile', () => assertFails(setDoc(doc(as('new3'), 'users/new3'), { joinDecided: { orgId: O } })));
  test('the person still keeps the rest of their profile', () => assertSucceeds(updateDoc(doc(as('wait1'), 'users/wait1'), { lang: 'ro' })));
  // A1 (driver sign-up, 2026-11-24): the mark that hides "Create a company" from drivers is the server's to write.
  test('A1: a driver cannot remove the driver sign-up mark from their profile', () => assertFails(updateDoc(doc(as('wait1'), 'users/wait1'), { signedUpAs: null })));
  test('A1: nobody writes the driver sign-up mark on a new profile', () => assertFails(setDoc(doc(as('new3'), 'users/new3'), { signedUpAs: 'owner' })));
});

describe('new companies', () => {
  test('anyone signed in creates a company and becomes its owner (older apps; new ones ask the server)', async () => {
    const db = as('fresh');
    await assertSucceeds(setDoc(doc(db, 'orgs/neworg'), { name: 'DSP New', createdBy: 'fresh', createdAt: Date.now(), stationsReady: true }));
    await assertSucceeds(setDoc(doc(db, 'orgs/neworg/members/fresh'), { role: 'owner', stationIds: [], name: 'F', email: 'f@x', joinedAt: 5 }));
    await assertSucceeds(setDoc(doc(db, 'orgs/neworg/stations/s1'), { name: 'DXX9', code: 'DXX9', createdAt: 5 }));
  });
  test('cannot become owner of someone else\'s company', () => assertFails(setDoc(doc(as('fresh'), `orgs/${O}/members/fresh`), { role: 'owner', stationIds: [], name: 'F', email: 'f@x' })));
  test('the free trial and the accepted terms are the server\'s: not set when the app creates a company', async () => {
    const db = as('fresh2');
    await assertFails(setDoc(doc(db, 'orgs/neworg2'), { name: 'X', createdBy: 'fresh2', createdAt: Date.now(), billing: { status: 'active' } }));
    await assertFails(setDoc(doc(db, 'orgs/neworg2'), { name: 'X', createdBy: 'fresh2', createdAt: Date.now(), terms: { version: 'x' } }));
    await assertFails(setDoc(doc(db, 'orgs/neworg2'), { name: 'X', createdBy: 'fresh2', createdAt: Date.now(), demo: true }));
  });
  test('a company made by the app starts now (its trial counts from then), not in the past', async () => {
    await assertFails(setDoc(doc(as('fresh3'), 'orgs/neworg3'), { name: 'X', createdBy: 'fresh3', createdAt: 5 }));
    await assertFails(setDoc(doc(as('fresh3'), 'orgs/neworg3'), { name: 'X', createdBy: 'fresh3' }));
  });
  test('the owner can\'t change the trial, the terms or when the company was made', async () => {
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { billing: { status: 'active' } }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { terms: { version: 'x' } }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { createdAt: 2 }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { demo: true }));
    await assertSucceeds(updateDoc(doc(as('own'), `orgs/${O}`), { name: 'DSP One' }));
  });
  test('nobody in the app reads or writes the AI allowance counters', async () => {
    await assertFails(getDoc(doc(as('own'), `orgs/${O}/aiDaily/2026-11-03`)));
    await assertFails(setDoc(doc(as('own'), `orgs/${O}/aiDaily/2026-11-03`), { checks: 0 }));
  });
});

describe('the app creator viewing the app as someone else', () => {
  const C = { creator: true };
  const asDrv = () => as('vdrv', C), asMgr = () => as('vmgr', C), asOwn = () => as('vown', C);
  // As a driver of station 1.
  test('as a driver: reads the van they have (none), not the station\'s', async () => {
    await assertSucceeds(getDocs(query(collection(asDrv(), `orgs/${O}/vehicles`), where('assignedTo.driverId', '==', 'vdrv'))));
    await assertFails(getDocs(vehiclesAt(asDrv(), [S1])));
  });
  test('as a driver: not another station', () => assertFails(getDocs(vehiclesAt(asDrv(), [S2]))));
  test('as a driver: not every van', () => assertFails(getDocs(collection(asDrv(), `orgs/${O}/vehicles`))));
  test('as a driver: not another company', () => assertFails(getDoc(doc(asDrv(), `orgs/${O2}/vehicles/x1`))));
  test('as a driver: cannot list companies', () => assertFails(getDocs(collection(asDrv(), 'orgs'))));
  test('as a driver: reads the company it views', () => assertSucceeds(getDoc(doc(asDrv(), `orgs/${O}`))));
  test('as a driver: cannot change a van', () => assertFails(updateDoc(doc(asDrv(), `orgs/${O}/vehicles/v1`), { name: 'X' })));
  test('as a driver: not other drivers\' history', () => assertFails(getDoc(doc(asDrv(), `orgs/${O}/assignments/a1`))));
  test('as a driver: their own history', () => assertSucceeds(getDocs(query(collection(asDrv(), `orgs/${O}/assignments`), where('driverId', '==', 'vdrv')))));
  test('as a driver: not other people\'s videos', () => assertFails(getDoc(doc(asDrv(), `orgs/${O}/videos/vd1`))));
  test('as a driver: not the people list', () => assertFails(getDocs(collection(asDrv(), `orgs/${O}/members`))));
  test('as a driver: not the reviews', () => assertFails(updateDoc(doc(asDrv(), `orgs/${O}/checks/c1`), review)));
  test('as a driver: saves a walk-around at their station', () => assertSucceeds(setDoc(doc(asDrv(), `orgs/${O}/walkarounds/vw1`), { vehicleId: 'v1', stationId: S1, createdBy: 'vdrv', createdAt: 5 })));
  test('as a driver: not at another station', () => assertFails(setDoc(doc(asDrv(), `orgs/${O}/walkarounds/vw2`), { vehicleId: 'v2', stationId: S2, createdBy: 'vdrv', createdAt: 5 })));
  test('as a driver: not in someone else\'s name (creators can, drivers can\'t)', () => assertFails(setDoc(doc(asDrv(), `orgs/${O}/walkarounds/vw3`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 5 })));
  test('as a driver: not the creator\'s list of creators', () => assertFails(getDoc(doc(asDrv(), 'platform/creators'))));
  // As a fleet manager of station 1.
  test('as a manager: the station\'s history', () => assertSucceeds(getDoc(doc(asMgr(), `orgs/${O}/assignments/a1`))));
  test('as a manager: not another station\'s history', () => assertFails(getDoc(doc(asMgr(), `orgs/${O}/assignments/a2`))));
  test('as a manager: reviews damage at the station', () => assertSucceeds(updateDoc(doc(asMgr(), `orgs/${O}/checks/c1`), review)));
  test('as a manager: not at another station', () => assertFails(updateDoc(doc(asMgr(), `orgs/${O}/checks/c2`), review)));
  test('as a manager: lists the people of the station it views', () => assertSucceeds(getDocs(query(collection(asMgr(), `orgs/${O}/members`), where('stationIds', 'array-contains-any', [S1])))));
  test('as a manager: not the whole company, nor another station\'s driver', async () => {
    await assertFails(getDocs(collection(asMgr(), `orgs/${O}/members`)));
    await assertFails(getDoc(doc(asMgr(), `orgs/${O}/members/drv2`)));
  });
  test('as a manager: cannot add a station', () => assertFails(setDoc(doc(asMgr(), `orgs/${O}/stations/st9`), { name: 'DXX9', code: '', createdAt: 9 })));
  test('as a manager: watches the station\'s videos', () => assertSucceeds(getDoc(doc(asMgr(), `orgs/${O}/videos/vd1`))));
  // As an owner of company O.
  test('as an owner: every station\'s history', () => assertSucceeds(getDoc(doc(asOwn(), `orgs/${O}/assignments/a2`))));
  test('as an owner: adds a station', () => assertSucceeds(setDoc(doc(asOwn(), `orgs/${O}/stations/st9`), { name: 'DXX9', code: '', createdAt: 9 })));
  test('as an owner: not another company', () => assertFails(getDoc(doc(asOwn(), `orgs/${O2}/vehicles/x1`))));
  test('as an owner: cannot list companies', () => assertFails(getDocs(collection(asOwn(), 'orgs'))));
  // Switching.
  test('switches back to themselves', () => assertSucceeds(updateDoc(doc(asDrv(), 'users/vdrv'), { viewAs: null })));
  test('switches to another role', () => assertSucceeds(updateDoc(doc(asDrv(), 'users/vdrv'), { viewAs: { org: O, role: 'manager', st: S2 } })));
  test('a manager or driver view needs a station', () => assertFails(updateDoc(doc(asDrv(), 'users/vdrv'), { viewAs: { org: O, role: 'driver', st: null } })));
  test('no made-up roles', () => assertFails(updateDoc(doc(asDrv(), 'users/vdrv'), { viewAs: { org: O, role: 'creator', st: null } })));
  test('a creator being themselves still reads every company', () => assertSucceeds(getDocs(collection(as('boss2', C), `orgs/${O2}/vehicles`))));
  // Anyone else: the switch doesn't exist.
  test('nobody else can set it', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1'), { viewAs: { org: O, role: 'owner', st: null } })));
  test('nobody else gets anything from it', () => assertFails(getDoc(doc(as('drv2'), `orgs/${O}/vehicles/v1`))));
  test('someone else\'s profile with it stays theirs', () => assertSucceeds(getDocs(query(collection(as('drv2'), `orgs/${O}/vehicles`), where('assignedTo.driverId', '==', 'drv2')))));
});

describe('checks for drivers', () => {
  test('drivers see which checks there are', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/routines/r1`))));
  test('nobody outside the company does', () => assertFails(getDoc(doc(as('drv9'), `orgs/${O}/routines/r1`))));
  test('managers set them only through the server', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/routines/r2`), { name: 'Oil', how: 'daily', vans: 'all', stationId: S1 })));
  test('not even the owner writes them directly', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/routines/r1`), { name: 'Changed' })));
  test('a driver reads the checks they did', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/routineDone/rd1`))));
  test('another driver doesn\'t', () => assertFails(getDoc(doc(as('drv2'), `orgs/${O}/routineDone/rd1`))));
  test('the station\'s manager does', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/routineDone/rd1`))));
  test('nobody writes a check as done from the app', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/routineDone/rd2`), { by: 'drv1', stationId: S1, ok: true, at: 1 })));
  test('nobody clears what\'s due on a van from the app', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { todo: [] })));
  test('or marks a check done on the van', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/vehicles/v1`), { routines: { r1: { at: 1, ok: true } } })));
});

describe('language', () => {
  test('a person picks their language', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1'), { lang: 'pl', appLang: 'pl' }, { merge: true })));
  test('or follows the phone again', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1'), { lang: null, appLang: 'de' }, { merge: true })));
  test('only a language code', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1'), { lang: '../../etc' }, { merge: true })));
  test('nobody sets it for someone else', () => assertFails(setDoc(doc(as('mgr1'), 'users/drv1'), { lang: 'ro' }, { merge: true })));
});

describe('phone notifications', () => {
  const sub = (endpoint) => ({ endpoint, keys: { p256dh: 'BKEY', auth: 'AUTH' }, createdAt: 5, device: 'iPhone' });
  test('a driver turns them on for their phone', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1/push/p2'), sub('https://web.push.apple.com/QGx'))));
  test('Android (Chrome) push service too', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1/push/p3'), sub('https://fcm.googleapis.com/fcm/send/xyz'))));
  test('only real push services, never another address', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1/push/p4'), sub('https://evil.example.com/collect'))));
  test('no plain http', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1/push/p5'), sub('http://fcm.googleapis.com/fcm/send/xyz'))));
  test('nothing extra in the record', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1/push/p6'), { ...sub('https://fcm.googleapis.com/fcm/send/1'), role: 'owner' })));
  const app = (expo, extra = {}) => ({ expo, platform: 'ios', createdAt: 1, device: 'iPhone, Fratius app', ...extra });
  test('the store app saves its Expo push token', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1/push/a1'), app('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]'))));
  test('Android too', () => assertSucceeds(setDoc(doc(as('drv1'), 'users/drv1/push/a2'), app('ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]', { platform: 'android' }))));
  test('only an Expo push token, never an address', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1/push/a3'), app('https://evil.example.com/collect'))));
  test('no address next to a token', () => assertFails(setDoc(doc(as('drv1'), 'users/drv1/push/a4'), app('ExponentPushToken[zzzzzzzzzzzzzzzzzzzzzz]', { endpoint: 'https://evil.example.com/x' }))));
  test('nobody adds a store-app phone for someone else', () => assertFails(setDoc(doc(as('mgr1'), 'users/drv1/push/a5'), app('ExponentPushToken[wwwwwwwwwwwwwwwwwwwwww]'))));
  test('they see and remove their own', () => assertSucceeds(deleteDoc(doc(as('drv1'), 'users/drv1/push/p1'))));
  test('nobody else sees them, not even the owner', () => assertFails(getDoc(doc(as('own'), 'users/drv1/push/p1'))));
  test('nobody adds a phone for someone else', () => assertFails(setDoc(doc(as('mgr1'), 'users/drv1/push/p7'), sub('https://fcm.googleapis.com/fcm/send/m'))));
  test('everyone signed in reads the public key', () => assertSucceeds(getDoc(doc(as('drv2'), 'config/push'))));
  test('nobody changes it from the app', () => assertFails(setDoc(doc(as('boss', { creator: true }), 'config/push'), { vapidPublicKey: 'X' })));
  test('signed out: no key', () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/push'))));
});

describe('AI speed and cost: only the app creator', () => {
  test('the app creator reads the speed and cost of a check', () => assertSucceeds(getDoc(doc(as('boss', { creator: true }), `orgs/${O}/checkUsage/c1`))));
  test('the app creator lists them for the test log', () => assertSucceeds(getDocs(collection(as('boss', { creator: true }), `orgs/${O}/checkUsage`))));
  test('not the fleet owner', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/checkUsage/c1`))));
  test('not the station\'s manager', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/checkUsage/c1`))));
  test('not the driver', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/checkUsage/c1`))));
  test('not the app creator viewing the app as an owner', () => assertFails(getDoc(doc(as('vown', { creator: true }), `orgs/${O}/checkUsage/c1`))));
  test('nobody writes them from the app, not even the app creator', () => assertFails(setDoc(doc(as('boss', { creator: true }), `orgs/${O}/checkUsage/c9`), { pass1: null })));
  test('the automatic damage comparisons, frame by frame: the app creator reads them', () => assertSucceeds(getDocs(collection(as('boss', { creator: true }), `orgs/${O}/compares`))));
  test('…not the fleet owner', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/compares/w1`))));
  test('…not the station\'s manager', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/compares/w1`))));
  test('…not the driver', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/compares/w1`))));
  test('…not the app creator viewing the app as an owner', () => assertFails(getDoc(doc(as('vown', { creator: true }), `orgs/${O}/compares/w1`))));
  test('…and nobody writes them from the app', () => assertFails(setDoc(doc(as('boss', { creator: true }), `orgs/${O}/compares/w9`), { status: 'done' })));
  test('type scans (they carry cost): the app creator reads them', () => assertSucceeds(getDocs(collection(as('boss', { creator: true }), `orgs/${O}/scans`))));
  test('type scans: not the fleet owner', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/scans/sc1`))));
  test('type scans: not the manager', () => assertFails(getDocs(collection(as('mgr1'), `orgs/${O}/scans`))));
  test('the check itself stays readable to the driver who has the van', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/checks/c1`))));
});

// The AI test (product owner, 28 Dec 2026): "This will only be available for me."
describe('A1: the AI test: only the app creator, as themselves', () => {
  const PATHS = ['lab/state', 'labAgents/a1', 'labTests/t1', 'labRuns/r1', 'labRuns/r1/lanes/a1', 'labRuns/r1/answers/x1'];
  beforeEach(() => env.withSecurityRulesDisabled(async (ctx) => { for (const p of PATHS) await setDoc(doc(ctx.firestore(), p), { testId: 't1', createdAt: 1 }); }));
  test('the app creator reads the agents, the photos\' marks, the tests and the answers', async () => {
    for (const p of PATHS) await assertSucceeds(getDoc(doc(as('boss', { creator: true }), p)));
    await assertSucceeds(getDocs(query(collection(as('boss', { creator: true }), 'labRuns/r1/answers'), where('testId', '==', 't1'))));
  });
  for (const [who, uid, claims] of [['a fleet owner', 'own'], ['a fleet manager', 'mgr1'], ['a driver', 'drv1'], ['someone from outside', 'nobody'], ['the app creator viewing as an owner', 'vown', { creator: true }], ['…as a driver', 'vdrv', { creator: true }]]) {
    test(`not ${who}`, async () => {
      for (const p of PATHS) await assertFails(getDoc(doc(as(uid, claims), p)));
      await assertFails(getDocs(collection(as(uid, claims), 'labAgents')));
    });
  }
  test('nobody writes them from the app, not even the app creator', async () => {
    for (const p of PATHS) { await assertFails(setDoc(doc(as('boss', { creator: true }), p), { on: true })); await assertFails(deleteDoc(doc(as('boss', { creator: true }), p))); }
  });
});

// Blind test, 26 Nov 2026, cause 2b (B3, B6): numbers that can't be right are refused (functions/src/numbers.ts and
// src/lib/numbers.ts hold the same rule), and the van's km never go down from the app.
describe('numbers that can\'t be right, and km that go down', () => {
  const van = (db) => doc(db, `orgs/${O}/vehicles/v1`);
  const det = (db) => doc(db, `orgs/${O}/vehicleDetails/v1`);
  const cost = (db) => doc(db, `orgs/${O}/vehicleCosts/v1`);
  const year = new Date().getUTCFullYear();
  test('negative keys', () => assertFails(updateDoc(van(as('mgr1')), { keys: -3 })));
  test('a fuel tank of -80 l or 0', async () => { await assertFails(updateDoc(van(as('mgr1')), { tankL: -80 })); await assertFails(updateDoc(van(as('mgr1')), { tankL: 0 })); });
  test('a model year of 1066 or after next year', async () => {
    await assertFails(updateDoc(van(as('mgr1')), { modelYear: 1066 }));
    await assertFails(updateDoc(van(as('mgr1')), { modelYear: year + 2 }));
    await assertSucceeds(updateDoc(van(as('mgr1')), { modelYear: year + 1 }));
  });
  test('a negative weight or size', () => assertFails(updateDoc(van(as('mgr1')), { heightM: -2.7 })));
  test('right numbers still go in', () => assertSucceeds(updateDoc(van(as('mgr1')), { keys: 2, tankL: 80, modelYear: 2023, heightM: 2.72 })));
  test('a new van with negative keys', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v9`), { name: 'Van 9', stationId: S1, createdAt: 9, keys: -1 })));
  test('an odometer of 0 or less', async () => {
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 0 }, { merge: true }));
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: -5 }, { merge: true }));
  });
  test('km at the contract\'s start, km a year and the next service at 0 km', async () => {
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, kmAtStart: 0 }, { merge: true }));
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, kmPerYear: -1 }, { merge: true }));
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, due: { serviceKm: 0 } }, { merge: true }));
  });
  test('the odometer goes up, never down', async () => {
    await assertSucceeds(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 50000 }, { merge: true }));
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 49000 }, { merge: true }));
    await assertSucceeds(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 50100 }, { merge: true }));
    // Other changes don't touch it.
    await assertSucceeds(setDoc(det(as('mgr1')), { stationId: S1, notes: 'Spare key in the office' }, { merge: true }));
  });
  test('…and never below the van\'s last dashboard photo', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `orgs/${O}/vehicles/v1`), { dash: { km: 61000, at: 1 } }));
    await assertFails(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 60000 }, { merge: true }));
    await assertSucceeds(setDoc(det(as('mgr1')), { stationId: S1, odometerKm: 61200 }, { merge: true }));
  });
  test('negative money', async () => {
    await assertFails(setDoc(cost(as('own')), { createdAt: 1, monthly: -840 }));
    await assertFails(setDoc(cost(as('own')), { createdAt: 1, purchasePrice: -500 }));
    await assertFails(setDoc(cost(as('own')), { createdAt: 1, purchasePrice: -1 }));
    await assertSucceeds(setDoc(cost(as('own')), { createdAt: 1, monthly: 840, purchasePrice: 0 }));
  });
});

// Blind test, 26 Nov 2026, cause 2b (B7): a closed company is read-only for everyone, the app creator too.
describe('a closed company', () => {
  const close = () => env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `orgs/${O}`), { closed: { at: 5, by: 'own', byName: 'Owner' } }));
  test('nobody closes or reopens one from the app', async () => {
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { closed: { at: 5, by: 'own' } }));
    await close();
    await assertFails(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}`), { closed: null }));
  });
  test('its records stay readable for the app creator', async () => { await close(); await assertSucceeds(getDoc(doc(as('boss', { creator: true }), `orgs/${O}/vehicles/v1`))); });
  test('nothing is written in it: not by the app creator', async () => {
    await close();
    await assertFails(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}/vehicles/v1`), { color: 'white' }));
    await assertFails(setDoc(doc(as('boss', { creator: true }), `orgs/${O}/walkarounds/wc1`), { vehicleId: 'v1', stationId: S1, createdBy: 'boss', createdAt: 9 }));
  });
  test('…nor by anyone still on its list', async () => {
    await close();
    await assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { color: 'white' }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}/stations/${S1}`), { name: 'New' }));
    await assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/checks/c1`), review));
  });
});

describe('van records: facts for the station, contract and deadlines for owners and managers', () => {
  const det = (db, id) => doc(db, `orgs/${O}/vehicleDetails/${id}`);
  const atS1 = (db) => query(collection(db, `orgs/${O}/vehicleDetails`), where('stationId', 'in', [S1]));
  test('the owner reads every van\'s contract and deadlines', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/vehicleDetails`))));
  test('a manager reads their station\'s', () => assertSucceeds(getDocs(atS1(as('mgr1')))));
  test('not another station\'s', () => assertFails(getDoc(det(as('mgr1'), 'v2'))));
  test('a driver never reads them', () => assertFails(getDoc(det(as('drv1'), 'v1'))));
  test('a driver can\'t query them either', () => assertFails(getDocs(atS1(as('drv1')))));
  test('a manager fills them in for a van of their station', () => assertSucceeds(setDoc(det(as('mgr1'), 'v1'), { stationId: S1, createdAt: 1, kmPerYear: 40000, notes: 'New lease' })));
  test('…but never what it costs (that is owners only)', () => assertFails(setDoc(det(as('mgr1'), 'v1'), { stationId: S1, createdAt: 1, monthly: 720 })));
  test('the owner can\'t put costs in there either', () => assertFails(updateDoc(det(as('own'), 'v1'), { premium: 1200 })));
  test('…only with the van\'s station', () => assertFails(setDoc(det(as('mgr1'), 'v1'), { stationId: S2, createdAt: 1 })));
  test('not for another station\'s van', () => assertFails(setDoc(det(as('mgr1'), 'v2'), { stationId: S2, createdAt: 2 })));
  test('a driver can\'t write them', () => assertFails(setDoc(det(as('drv1'), 'v1'), { stationId: S1, createdAt: 1 })));
  test('the owner fills them in', () => assertSucceeds(setDoc(det(as('own'), 'v2'), { stationId: S2, createdAt: 2, ownership: 'financed' })));
  test('nobody deletes them', () => assertFails(deleteDoc(det(as('own'), 'v1'))));
  test('the app creator viewing as a driver can\'t read them', () => assertFails(getDoc(det(as('vdrv', { creator: true }), 'v1'))));
  test('…viewing as a manager can', () => assertSucceeds(getDoc(det(as('vmgr', { creator: true }), 'v1'))));
  test('a manager writes the van\'s facts (VIN, size, breakdown number)', () => assertSucceeds(updateDoc(doc(as('mgr1'), `orgs/${O}/vehicles/v1`), { vin: 'W1V9070001P431208', heightM: 2.72, breakdownPhone: '+49 800 1' })));
  test('a driver reads them on the van they have', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/vehicles/v1`))));
  test('…not on another van', () => assertFails(getDoc(doc(as('drv3'), `orgs/${O}/vehicles/v1`))));
  test('a driver can\'t change them', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/vehicles/v1`), { vin: 'X' })));
});

describe('what a van costs: owners only', () => {
  const cost = (db, id) => doc(db, `orgs/${O}/vehicleCosts/${id}`);
  test('the owner reads the costs', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/vehicleCosts`))));
  test('a manager can\'t, not even for their own station\'s van', () => assertFails(getDoc(cost(as('mgr1'), 'v1'))));
  test('a manager can\'t list them', () => assertFails(getDocs(collection(as('mgr1'), `orgs/${O}/vehicleCosts`))));
  test('a driver can\'t', () => assertFails(getDoc(cost(as('drv1'), 'v1'))));
  test('the owner enters them', () => assertSucceeds(setDoc(cost(as('own'), 'v2'), { createdAt: 2, purchasePrice: 61000, premium: 1400 })));
  test('…only the money fields', () => assertFails(setDoc(cost(as('own'), 'v2'), { createdAt: 2, purchasePrice: 61000, stationId: S2 })));
  test('…only for a van that exists', () => assertFails(setDoc(cost(as('own'), 'nope'), { createdAt: 2, monthly: 1 })));
  test('a manager can\'t write them', () => assertFails(setDoc(cost(as('mgr1'), 'v1'), { createdAt: 1, monthly: 1 })));
  test('the app creator viewing as a manager can\'t read them', () => assertFails(getDoc(cost(as('vmgr', { creator: true }), 'v1'))));
  test('…viewing as an owner can', () => assertSucceeds(getDoc(cost(as('vown', { creator: true }), 'v1'))));
  test('the app creator as themselves can', () => assertSucceeds(getDoc(cost(as('boss', { creator: true }), 'v1'))));
  test('nobody deletes them', () => assertFails(deleteDoc(cost(as('own'), 'v1'))));
});

describe('a fleet file read for adding the whole fleet: the server\'s only', () => {
  const imp = (db) => doc(db, `orgs/${O}/imports/imp1`);
  test('the owner who read it can\'t read it from the app', () => assertFails(getDoc(imp(as('own')))));
  test('…nor its rows (they may hold costs)', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/imports/imp1/rows/0`))));
  test('a manager can\'t list them', () => assertFails(getDocs(collection(as('mgr1'), `orgs/${O}/imports`))));
  test('nobody writes one', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/imports/imp2`), { by: 'own', until: 9e12 })));
  test('nobody deletes one', () => assertFails(deleteDoc(imp(as('own')))));
  test('not even the app creator', () => assertFails(getDoc(imp(as('boss', { creator: true })))));
});

describe('the company\'s names: owners and managers read them, each person their own, nobody writes them', () => {
  const C = { creator: true };
  test('owner lists them', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/names`))));
  test('a manager lists them (they list the people anyway)', () => assertSucceeds(getDocs(collection(as('mgr1'), `orgs/${O}/names`))));
  test('a manager reads the name of someone who left', () => assertSucceeds(getDoc(doc(as('mgr1'), `orgs/${O}/names/gone1`))));
  test('a driver reads their own', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/names/drv1`))));
  test('a driver cannot read another driver\'s name', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/names/drv2`))));
  test('a driver cannot list them', () => assertFails(getDocs(collection(as('drv1'), `orgs/${O}/names`))));
  test('the app creator viewing as a driver cannot list them', () => assertFails(getDocs(collection(as('vdrv', C), `orgs/${O}/names`))));
  test('another company\'s owner cannot read them', () => assertFails(getDoc(doc(as('own2'), `orgs/${O}/names/drv1`))));
  test('nobody writes one from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/names/drv1`), { name: 'X', at: 2 })));
  test('a person cannot write their own', () => assertFails(setDoc(doc(as('drv1'), `orgs/${O}/names/drv1`), { name: 'X', at: 2 })));
  test('nobody deletes one (people who left keep their name on the history)', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/names/gone1`))));
});

describe('driver records: owners and the station\'s managers keep them, drivers read their own', () => {
  const rec = (db, id) => doc(db, `orgs/${O}/driverRecords/${id}`);
  const atS1 = (db) => query(collection(db, `orgs/${O}/driverRecords`), where('stationId', 'in', [S1]));
  test('the owner reads every record', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/driverRecords`))));
  test('a manager reads their station\'s', () => assertSucceeds(getDocs(atS1(as('mgr1')))));
  test('not another station\'s', () => assertFails(getDoc(rec(as('mgr1'), 'drv2'))));
  test('a driver reads their own', () => assertSucceeds(getDoc(rec(as('drv1'), 'drv1'))));
  test('not someone else\'s', () => assertFails(getDoc(rec(as('drv1'), 'drv2'))));
  test('a driver can\'t query the station\'s', () => assertFails(getDocs(atS1(as('drv1')))));
  test('a driver can\'t change their own', () => assertFails(updateDoc(rec(as('drv1'), 'drv1'), { licenceValid: '2040-01-01' })));
  test('a manager starts a record for a driver of their station', () => assertSucceeds(setDoc(rec(as('mgr1'), 'mgr1'), { stationId: S1, createdAt: 3, licenceClasses: ['B'] })));
  test('…with the driver\'s own station', () => assertFails(setDoc(rec(as('own'), 'drv2'), { stationId: S1, createdAt: 3 })));
  test('a manager can\'t start one for another station\'s driver', () => assertFails(setDoc(rec(as('mgr1'), 'drv2'), { stationId: S2, createdAt: 3 })));
  test('a manager updates the licence and briefings', () => assertSucceeds(updateDoc(rec(as('mgr1'), 'drv1'), { licenceValid: '2032-01-31', safetyBriefing: '2026-10-01' })));
  test('licence checks are added only by the server', () => assertFails(updateDoc(rec(as('mgr1'), 'drv1'), { checks: [] })));
  test('…not on a new record either', () => assertFails(setDoc(rec(as('own'), 'mgr2'), { stationId: S2, createdAt: 3, checks: [{ day: '2026-10-01', ok: true }] })));
  test('the station moves only with the driver (on the server)', () => assertFails(updateDoc(rec(as('own'), 'drv1'), { stationId: S2 })));
  test('nobody deletes a record', () => assertFails(deleteDoc(rec(as('own'), 'drv1'))));
  test('the app creator viewing as a driver can\'t read another\'s', () => assertFails(getDoc(rec(as('vdrv', { creator: true }), 'drv1'))));
});

describe('incidents: accidents, fines, complaints', () => {
  const inc = (db, id) => doc(db, `orgs/${O}/incidents/${id}`);
  const mine = (db, uid) => query(collection(db, `orgs/${O}/incidents`), where('driverId', '==', uid));
  const fine = (by, stationId = S1) => ({ driverId: 'drv1', driverName: 'Driver 1', vehicleId: 'v1', vehicleName: 'Van 1', stationId, day: '2026-10-20', time: '08:15', kind: 'fine', fineType: 'parking', atFault: null, note: 'Ticket', by, byName: 'x', createdAt: Date.now() });
  test('the owner reads them all', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/incidents`))));
  test('a manager reads their station\'s', () => assertSucceeds(getDocs(query(collection(as('mgr1'), `orgs/${O}/incidents`), where('stationId', 'in', [S1])))));
  test('not another station\'s', () => assertFails(getDoc(inc(as('mgr1'), 'i2'))));
  test('a driver reads their own', () => assertSucceeds(getDocs(mine(as('drv1'), 'drv1'))));
  test('not someone else\'s', () => assertFails(getDocs(mine(as('drv1'), 'drv2'))));
  test('a manager adds one at their station', () => assertSucceeds(setDoc(inc(as('mgr1'), 'n1'), fine('mgr1'))));
  test('…signed with their own name', () => assertFails(setDoc(inc(as('mgr1'), 'n2'), fine('own'))));
  test('…not at another station', () => assertFails(setDoc(inc(as('mgr1'), 'n3'), fine('mgr1', S2))));
  test('a driver can\'t add one', () => assertFails(setDoc(inc(as('drv1'), 'n4'), fine('drv1'))));
  test('a manager corrects one', () => assertSucceeds(updateDoc(inc(as('mgr1'), 'i1'), { note: 'Paid by the driver', updatedAt: 5, updatedByName: 'Manager 1' })));
  test('…but not who added it or when', () => assertFails(updateDoc(inc(as('mgr1'), 'i1'), { by: 'mgr1', createdAt: 9 })));
  test('…or its station', () => assertFails(updateDoc(inc(as('own'), 'i1'), { stationId: S2 })));
  test('nobody deletes one', () => assertFails(deleteDoc(inc(as('own'), 'i1'))));
});

describe('tours, dashboard readings and the damage log: written by the server', () => {
  const tours = (db, f, v) => getDocs(query(collection(db, `orgs/${O}/tours`), where(f, f === 'stationId' ? 'in' : '==', v)));
  test('the owner reads every tour', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/tours`))));
  test('a manager reads their station\'s', () => assertSucceeds(tours(as('mgr1'), 'stationId', [S1])));
  test('not another station\'s', () => assertFails(tours(as('mgr1'), 'stationId', [S2])));
  test('a driver reads their own tours', () => assertSucceeds(tours(as('drv1'), 'driverId', 'drv1')));
  test('not other drivers\'', () => assertFails(tours(as('drv1'), 'driverId', 'drv2')));
  test('nobody writes a tour from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/tours/t9`), { driverId: 'drv1', stationId: S1, km: 5, createdAt: 3 })));
  test('nobody edits a tour', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}/tours/t1`), { km: 5 })));
  test('a driver reads their own dashboard readings', () => assertSucceeds(getDoc(doc(as('drv1'), `orgs/${O}/readings/r1`))));
  test('another driver can\'t', () => assertFails(getDoc(doc(as('drv2'), `orgs/${O}/readings/r1`))));
  test('nobody writes a reading from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/readings/r9`), { vehicleId: 'v1', stationId: S1, odometerKm: 1 })));
  test('what the AI read first: the app creator only', () => assertSucceeds(getDoc(doc(as('boss', { creator: true }), `orgs/${O}/dashReads/d1`))));
  test('…not the driver who took it', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/dashReads/d1`))));
  test('…not the owner', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/dashReads/d1`))));
  test('documents read from a photo: the app creator only', () => assertSucceeds(getDoc(doc(as('boss', { creator: true }), `orgs/${O}/docReads/k1`))));
  test('…not the manager who read it', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/docReads/k1`))));
  test('…and nobody writes them from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/docReads/k9`), { by: 'own', createdAt: 1 })));
  test('the damage log: a manager reads their station\'s', () => assertSucceeds(getDocs(query(collection(as('mgr1'), `orgs/${O}/damageLog`), where('stationId', 'in', [S1])))));
  test('…a driver the ones they\'re in', () => assertSucceeds(getDocs(query(collection(as('drv1'), `orgs/${O}/damageLog`), where('driverIds', 'array-contains', 'drv1')))));
  test('…not others\'', () => assertFails(getDoc(doc(as('drv2'), `orgs/${O}/damageLog/c1`))));
  test('nobody writes the damage log from the app', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/damageLog/c9`), { stationId: S1, n: 0, driverIds: [] })));
});

describe('company settings: dashboard photos and licence checks', () => {
  test('the owner turns dashboard photos on', () => assertSucceeds(updateDoc(doc(as('own'), `orgs/${O}`), { dashScans: true, dashScansBy: 'Owner', dashScansAt: 1, licenceCheckMonths: 3 })));
  test('a manager can\'t', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}`), { dashScans: true })));
  test('a driver can\'t', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}`), { dashScans: false })));
  test('only the app creator picks the AI model: not the owner', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { aiTier: 'complex' })));
  test('nor a manager', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}`), { aiTier: 'default' })));
  test('nor in a new company', () => assertFails(setDoc(doc(as('new2'), 'orgs/fresh1'), { name: 'Fresh', createdBy: 'new2', createdAt: Date.now(), aiTier: 'complex' })));
  test('a new company without one is fine', () => assertSucceeds(setDoc(doc(as('new2'), 'orgs/fresh2'), { name: 'Fresh', createdBy: 'new2', createdAt: Date.now() })));
  test('the app creator picks it', () => assertSucceeds(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}`), { aiTier: 'quick' })));
  test('only the app creator switches the automatic damage comparison: not the owner', () => assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { aiCompare: false })));
  test('…nor a manager', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}`), { aiCompare: false })));
  test('…nor in a new company', () => assertFails(setDoc(doc(as('new2'), 'orgs/fresh3'), { name: 'Fresh', createdBy: 'new2', createdAt: Date.now(), aiCompare: false })));
  test('…the app creator does, on or off', () => assertSucceeds(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}`), { aiCompare: false })));
  test('…only on or off', () => assertFails(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}`), { aiCompare: 'sometimes' })));
  test('…and back on', () => assertSucceeds(updateDoc(doc(as('boss', { creator: true }), `orgs/${O}`), { aiCompare: true })));
});

describe('refuels, washes and parts: every attempt kept, written by the server', () => {
  const buys = (db, f, v) => getDocs(query(collection(db, `orgs/${O}/purchases`), where(f, f === 'stationId' ? 'in' : '==', v)));
  test('the owner reads every one', () => assertSucceeds(getDocs(collection(as('own'), `orgs/${O}/purchases`))));
  test('a manager reads their station\'s (to allow or refuse a wrong card)', () => assertSucceeds(buys(as('mgr1'), 'stationId', [S1])));
  test('not another station\'s', () => assertFails(buys(as('mgr1'), 'stationId', [S2])));
  test('a driver reads their own', () => assertSucceeds(buys(as('drv1'), 'by', 'drv1')));
  test('not other drivers\'', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/purchases/b2`))));
  test('not the whole station\'s', () => assertFails(buys(as('drv1'), 'stationId', [S1])));
  test('nobody writes one from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/purchases/b9`), { kind: 'fuel', status: 'done', vehicleId: 'v1', stationId: S1, by: 'own', createdAt: 3 })));
  test('a manager can\'t allow a wrong card from the app (only through the server)', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/purchases/b1`), { status: 'open', decision: { allow: true } })));
  test('a driver can\'t mark their own card as right', () => assertFails(updateDoc(doc(as('drv1'), `orgs/${O}/purchases/b1`), { 'card.result': 'match' })));
  test('nobody deletes one', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/purchases/b2`))));
  test('what the AI read and its cost: the app creator only', () => assertSucceeds(getDoc(doc(as('boss', { creator: true }), `orgs/${O}/buyReads/br1`))));
  test('…not the driver', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/buyReads/br1`))));
  test('…not the owner', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/buyReads/br1`))));
  test('the app creator viewing as a driver of S1 doesn\'t see others\' refuels', () => assertFails(getDoc(doc(as('vdrv', { creator: true }), `orgs/${O}/purchases/b1`))));
  test('…viewing as the S1 manager does', () => assertSucceeds(getDoc(doc(as('vmgr', { creator: true }), `orgs/${O}/purchases/b1`))));
});

describe('service appointments: owners and the station\'s managers, written by the server', () => {
  const ap = (db) => collection(db, `orgs/${O}/serviceAppointments`);
  const atSt = (db, st) => query(ap(db), where('stationId', 'in', [st]), orderBy('createdAt', 'desc'));
  test('the owner reads every one', () => assertSucceeds(getDocs(query(ap(as('own')), orderBy('createdAt', 'desc')))));
  test('a manager reads their station\'s, as the app asks', () => assertSucceeds(getDocs(atSt(as('mgr1'), S1))));
  test('not another station\'s', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/serviceAppointments/ap2`))));
  test('…nor by asking for that station', () => assertFails(getDocs(atSt(as('mgr1'), S2))));
  test('a driver never reads them', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/serviceAppointments/ap1`))));
  test('…nor their station\'s list', () => assertFails(getDocs(atSt(as('drv1'), S1))));
  test('nobody outside the company', () => assertFails(getDoc(doc(as('own2'), `orgs/${O}/serviceAppointments/ap1`))));
  test('nobody books one from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/serviceAppointments/ap9`), { kind: 'tyres', day: '2027-01-20', time: '10:00', vehicleId: 'v1', stationId: S1, status: 'booked', by: 'own', createdAt: 3 })));
  test('nobody marks one done or moves it from the app', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/serviceAppointments/ap1`), { status: 'done' })));
  test('nobody deletes one, not even the owner', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/serviceAppointments/ap1`))));
  test('the app creator viewing as a driver doesn\'t read them', () => assertFails(getDoc(doc(as('vdrv', { creator: true }), `orgs/${O}/serviceAppointments/ap1`))));
  test('…viewing as the S1 manager does', () => assertSucceeds(getDoc(doc(as('vmgr', { creator: true }), `orgs/${O}/serviceAppointments/ap1`))));
});

describe('a van\'s moves between stations: owners and the van\'s station\'s managers, written by the server', () => {
  const mv = (db) => collection(db, `orgs/${O}/vanMoves`);
  const ofVan = (db, v, st) => st ? query(mv(db), where('vehicleId', '==', v), where('stationId', 'in', [st]), orderBy('at', 'desc'))
    : query(mv(db), where('vehicleId', '==', v), orderBy('at', 'desc'));
  test('the owner reads them, as the van page asks', () => assertSucceeds(getDocs(ofVan(as('own'), 'v1'))));
  test('a manager reads their station\'s vans\' moves, as the van page asks', () => assertSucceeds(getDocs(ofVan(as('mgr1'), 'v1', S1))));
  test('not another station\'s', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/vanMoves/mv2`))));
  test('…nor by asking for that station', () => assertFails(getDocs(ofVan(as('mgr1'), 'v2', S2))));
  test('a driver never reads them, not even of their own van', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/vanMoves/mv1`))));
  test('…nor their station\'s list', () => assertFails(getDocs(ofVan(as('drv1'), 'v1', S1))));
  test('nobody outside the company', () => assertFails(getDoc(doc(as('own2'), `orgs/${O}/vanMoves/mv1`))));
  test('nobody writes one from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/vanMoves/mv9`), { vehicleId: 'v1', stationId: S1, at: 3 })));
  test('nobody changes or deletes one', async () => {
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}/vanMoves/mv1`), { toName: 'X' }));
    await assertFails(deleteDoc(doc(as('own'), `orgs/${O}/vanMoves/mv1`)));
  });
});

describe('service history and the TÜV: owners and the station\'s managers, written by the server', () => {
  const svc = (db) => collection(db, `orgs/${O}/services`);
  const atSt = (db, st) => query(svc(db), where('stationId', 'in', [st]));
  const ofVan = (db, v, st) => query(svc(db), where('vehicleId', '==', v), ...(st ? [where('stationId', 'in', [st])] : []));
  test('the owner reads every van\'s', () => assertSucceeds(getDocs(svc(as('own')))));
  test('a manager reads their station\'s (with the costs)', () => assertSucceeds(getDocs(atSt(as('mgr1'), S1))));
  test('…and one van\'s, as the van page asks', () => assertSucceeds(getDocs(ofVan(as('mgr1'), 'v1', S1))));
  test('not another station\'s', () => assertFails(getDoc(doc(as('mgr1'), `orgs/${O}/services/sv2`))));
  test('…nor by asking for that station', () => assertFails(getDocs(atSt(as('mgr1'), S2))));
  test('a driver never reads them', () => assertFails(getDoc(doc(as('drv1'), `orgs/${O}/services/sv1`))));
  test('…nor their station\'s list', () => assertFails(getDocs(atSt(as('drv1'), S1))));
  test('…nor their van\'s', () => assertFails(getDocs(ofVan(as('drv1'), 'v1', S1))));
  test('nobody outside the company', () => assertFails(getDoc(doc(as('own2'), `orgs/${O}/services/sv1`))));
  test('nobody writes one from the app, not even the owner', () => assertFails(setDoc(doc(as('own'), `orgs/${O}/services/sv9`), { kind: 'tyres', day: '2026-11-03', km: 1, vehicleId: 'v1', stationId: S1, by: 'own', createdAt: 3 })));
  test('a manager can\'t write one either', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/services/sv9`), { kind: 'tyres', day: '2026-11-03', km: 1, vehicleId: 'v1', stationId: S1, by: 'mgr1', createdAt: 3 })));
  test('nobody changes one from the app (corrections go through the server)', () => assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}/services/sv1`), { cost: 1 })));
  test('nobody deletes one, not even the owner', () => assertFails(deleteDoc(doc(as('own'), `orgs/${O}/services/sv1`))));
  test('the TÜV reminders sent: nobody in the app', () => assertFails(getDoc(doc(as('own'), `orgs/${O}/serviceNags/hu_v1_2027-03-31`))));
  test('…nor writes one to stop a reminder', () => assertFails(setDoc(doc(as('mgr1'), `orgs/${O}/serviceNags/hu_v1_2027-04-30`), { kind: 'hu', vehicleId: 'v1', hu: '2027-04-30', at: 1 })));
  test('the app creator viewing as a driver doesn\'t read them', () => assertFails(getDoc(doc(as('vdrv', { creator: true }), `orgs/${O}/services/sv1`))));
  test('…viewing as the S1 manager does', () => assertSucceeds(getDoc(doc(as('vmgr', { creator: true }), `orgs/${O}/services/sv1`))));
  test('the app creator as themselves reads every one', () => assertSucceeds(getDocs(svc(as('boss', { creator: true })))));
});

describe('requests from the website', () => {
  // Written only by the websiteSignup function; read in the Firebase console. No app user reads or writes them,
  // not even the app creator, and nobody fakes a request or the spam counters from the app.
  const C = { creator: true };
  test('signed-out visitors can\'t read or write requests', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'siteRequests/q1')));
    await assertFails(setDoc(doc(anon, 'siteRequests/q2'), { company: 'x' }));
  });
  test('owners and the app creator can\'t read them either', async () => {
    await assertFails(getDoc(doc(as('own'), 'siteRequests/q1')));
    await assertFails(getDocs(collection(as('boss2', C), 'siteRequests')));
  });
  test('nobody writes, changes or deletes them from the app', async () => {
    await assertFails(setDoc(doc(as('own'), 'siteRequests/q3'), { company: 'x' }));
    await assertFails(updateDoc(doc(as('boss2', C), 'siteRequests/q1'), { status: 'done' }));
    await assertFails(deleteDoc(doc(as('boss2', C), 'siteRequests/q1')));
  });
  test('the spam counters are server-only', async () => {
    await assertFails(getDoc(doc(as('own'), 'siteLimits/day-2026-10-26')));
    await assertFails(setDoc(doc(as('own'), 'siteLimits/day-2026-10-26'), { n: 0 }));
  });
});

describe('payments: the plan\'s van limit, sign-up links, Stripe\'s data', () => {
  const C = { creator: true };
  const setup = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
  const van = (db, id) => setDoc(doc(db, `orgs/${O}/vehicles/${id}`), { name: id, stationId: S1, createdAt: 3 });
  const full = (fleetSize, vans = 50) => setup((db) => updateDoc(doc(db, `orgs/${O}`), { billing: { status: 'trialing', via: 'stripe', plan: 'basic', vans, card: true, trialStart: 1, trialEnd: 2 }, fleetSize }));
  test('a van fits while the plan has room', async () => { await full(49); await assertSucceeds(van(as('mgr1'), 'v8')); });
  test('not beyond the plan\'s vans: then the add-on or the next plan', async () => { await full(50); await assertFails(van(as('own'), 'v8')); await assertFails(van(as('mgr1'), 'v9')); });
  test('the app creator still can (support)', async () => { await full(50); await assertSucceeds(van(as('boss2', C), 'v8')); });
  test('no limit on Premium, or without a plan from Stripe', async () => {
    await full(500, null); await assertSucceeds(van(as('own'), 'v8'));
    await setup((db) => updateDoc(doc(db, `orgs/${O}`), { billing: { status: 'trialing', trialStart: 1, trialEnd: 2, source: 'app', plan: null } }));
    await assertSucceeds(van(as('own'), 'v9'));
  });
  test('the vans in use are counted by the server only', async () => {
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { fleetSize: 0 }));
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { 'billing.vans': 999 }));
  });
  test('sign-up links: only the app creator reads them, nobody writes them from the app', async () => {
    await setup((db) => setDoc(doc(db, 'offers/ABCD2345'), { code: 'ABCD2345', note: 'Hart', uses: 0, maxUses: 1 }));
    await assertSucceeds(getDoc(doc(as('boss2', C), 'offers/ABCD2345')));
    await assertFails(getDoc(doc(as('own'), 'offers/ABCD2345')));
    await assertFails(setDoc(doc(as('boss2', C), 'offers/NEWW2345'), { code: 'NEWW2345' }));
    await assertFails(updateDoc(doc(as('boss2', C), 'offers/ABCD2345'), { uses: 0 }));
  });
  test('Stripe\'s ids and events: nobody reads or writes them from the app', async () => {
    await setup((db) => setDoc(doc(db, `payments/${O}`), { customerId: 'cus_1', subscriptionId: 'sub_1' }));
    await assertFails(getDoc(doc(as('own'), `payments/${O}`)));
    await assertFails(getDoc(doc(as('boss2', C), `payments/${O}`)));
    await assertFails(setDoc(doc(as('own'), `payments/${O}`), { customerId: 'cus_2' }));
    await assertFails(getDoc(doc(as('boss2', C), 'stripeEvents/evt_1')));
  });
  test('whether payments are on: anyone reads it (the sign-up page, signed out), nobody writes it', async () => {
    await setup((db) => setDoc(doc(db, 'config/payments'), { mode: 'test', publishableKey: 'pk_test_1' }));
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/payments')));
    await assertFails(setDoc(doc(as('boss2', C), 'config/payments'), { mode: 'live' }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/push')));
  });
  test('how payments are set up: the app creator reads it, nobody writes it', async () => {
    await setup((db) => setDoc(doc(db, 'platform/stripe'), { mode: 'test', publishableKey: 'pk_test_1' }));
    await assertSucceeds(getDoc(doc(as('boss2', C), 'platform/stripe')));
    await assertFails(getDoc(doc(as('own'), 'platform/stripe')));
    await assertFails(setDoc(doc(as('boss2', C), 'platform/stripe'), { mode: 'live' }));
  });
  test('with test keys an older app still makes a company by itself; with live keys only the server does', async () => {
    const mine = (db, id) => setDoc(doc(db, `orgs/${id}`), { name: 'Mine', createdBy: 'newbie', createdAt: Date.now() });
    await setup((db) => setDoc(doc(db, 'platform/stripe'), { mode: 'test' }));
    await assertSucceeds(mine(as('newbie'), 'orgN1'));
    await setup((db) => setDoc(doc(db, 'platform/stripe'), { mode: 'live' }));
    await assertFails(mine(as('newbie'), 'orgN2'));
  });
});

// Test photos (ROLES.md, 30 Dec 2026): photos chosen from the phone instead of the camera's, in demo companies only.
describe('test photos: a demo company, switched by the app creator', () => {
  const boss = () => as('boss', { creator: true });
  const demo = (testPhotos) => env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), `orgs/${O}`), { demo: true, ...(testPhotos === undefined ? {} : { testPhotos }) });
  });
  const walk = (db, id, chosen) => setDoc(doc(db, `orgs/${O}/walkarounds/${id}`), { vehicleId: 'v1', stationId: S1, createdBy: 'drv1', createdAt: 20, source: 'camera', ...(chosen === undefined ? {} : { chosen }) });
  test('A1 only the app creator switches test photos, and only in a demo company', async () => {
    await assertFails(updateDoc(doc(boss(), `orgs/${O}`), { testPhotos: true }));
    await demo();
    await assertFails(updateDoc(doc(as('own'), `orgs/${O}`), { testPhotos: true }));
    await assertFails(updateDoc(doc(as('mgr1'), `orgs/${O}`), { testPhotos: true }));
    await assertFails(updateDoc(doc(as('drv1'), `orgs/${O}`), { testPhotos: true }));
    await assertFails(updateDoc(doc(boss(), `orgs/${O}`), { testPhotos: 'yes' }));
    await assertSucceeds(updateDoc(doc(boss(), `orgs/${O}`), { testPhotos: true }));
    await assertSucceeds(updateDoc(doc(boss(), `orgs/${O}`), { testPhotos: false }));
    await assertFails(setDoc(doc(as('new2'), 'orgs/fresh4'), { name: 'Fresh', createdBy: 'new2', createdAt: Date.now(), testPhotos: true }));
  });
  test('A4 a chosen walk-around is refused in a real company, and in a demo company with test photos off', async () => {
    await assertFails(walk(as('drv1'), 'c1', true));
    await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), `orgs/${O}`), { testPhotos: true }); });
    await assertFails(walk(as('drv1'), 'c2', true));
    await demo(false);
    await assertFails(walk(as('drv1'), 'c3', true));
    await assertSucceeds(walk(as('drv1'), 'c4'));
  });
  test('A3 with test photos on, a driver saves a chosen walk-around', async () => {
    await demo(true);
    await assertSucceeds(walk(as('drv1'), 'c5', true));
  });
});
