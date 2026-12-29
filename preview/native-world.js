// Diagnose only: the sample company for the phone apps, with a long Sprinter that has two damages.
import { LogBox } from 'react-native';
import { world, NOW } from './world.mjs';
LogBox.ignoreAllLogs(true);
if (!globalThis.__PREVIEW__) {
  const w = world('owner'), org = 'orgs/sample', by = { by: 'u-jana', byName: 'Jana', at: NOW - 1000 };
  w.docs[`${org}/vehicles/v1`] = { ...w.docs[`${org}/vehicles/v1`], plate: 'QUIET 5', name: '', cls: 'large_van_long' };
  w.docs[`${org}/checks/mc1`] = { vehicleId: 'v1', vehicleName: 'QUIET 5', cls: 'large_van_long', walkId: 'w2-off', stationId: 's1', createdAt: NOW - 5000, createdBy: 'u-jana', status: 'reviewed', submittedAt: NOW - 4000, tier: 'quick', model: 'test', photos: 0, spots: [], notVisible: [], missedNote: '',
    review: { decisions: {}, manual: [{ panel: 'Left side panel', type: 'dent', note: '', ...by, known: null }, { panel: 'Front bumper', type: 'scratch', note: '', ...by, known: null }], ...by } };
  globalThis.__PREVIEW__ = w;
  if (typeof window === 'undefined') globalThis.window = globalThis;
}
