import type { RearKind, Tri, Ver } from './frames';
import { N_ } from './i18n';

export type Tier = 'quick' | 'default' | 'complex';
export const TIERS: [Tier, string][] = [['quick', N_('Fast')], ['default', N_('Balanced')], ['complex', N_('Best')]];
/** Shown with t(). */
export const TIER_NAME: Record<Tier, string> = { quick: N_('Fast'), default: N_('Balanced'), complex: N_('Best') };
/** Same table as functions/src/models.ts. Prices are list prices per million tokens, input and output. */
/** `note` mentions speed and price (the app creator sees it); `plain` is what everyone else sees. Both shown with t(). */
export const TIER_MODEL: Record<Tier, { id: string; name: string; inPerM: number; outPerM: number; note: string; plain: string }> = {
  quick: { id: 'claude-haiku-5-5', name: 'Haiku 5.5', inPerM: 0.1, outPerM: 0.5, note: N_('The default. Cheapest and fastest.'), plain: N_('The default. Quick answers; can miss small damage.') },
  default: { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', inPerM: 2, outPerM: 10, note: N_('Mid price.'), plain: N_('A closer look at every photo.') },
  complex: { id: 'claude-opus-5-5', name: 'Opus 5.5', inPerM: 4, outPerM: 20, note: N_('The largest model. Slowest and most expensive.'), plain: N_('The most thorough look at every photo.') },
};
/** Rough cost of one photo: the server sizes it to the 4,784-token image limit, plus about 150 output tokens. */
export const perPhotoCost = (t: Tier) => (4784 * TIER_MODEL[t].inPerM + 150 * TIER_MODEL[t].outPerM) / 1e6;

export interface Vehicle {
  id: string;
  name: string;
  /**
   * The last km typed lower than the van's (blind test, 26 Nov 2026, cause 2b): the van kept its km; the managers see
   * it in Review until someone corrects the km. Server only, by account id.
   */
  kmLower?: { typed: number; kept: number; at: number; by: string } | null;
  plate: string;
  cls: string;
  roof: 'high' | 'low' | 'unknown';
  slideL: Tri;
  slideR: Tri;
  rear: RearKind | 'unknown';
  make: string | null;
  model: string | null;
  scanId: string | null;
  /** The station (operating area) the van belongs to. Missing on vans saved before stations existed. */
  stationId?: string;
  /** Who drives it now (set by the server, mirrors the open assignment, with their km so far). */
  /** Who has it, by account id (drivers read the van, so the name isn't on it since 2026-11-20; lib/names.ts). */
  assignedTo?: { assignmentId: string; driverId: string; /** Older records only. */ driverName?: string; since: number; kmStart?: number | null; kmEnd?: number | null;
    /** How its pick-up was done (the server, since 2026-12-23): the drop-off is done the same way (lib/videos.ts pickupWay). */
    pickup?: 'photos' | 'video' } | null;
  /** The latest dashboard photo (set by the server): everyone at the station sees the km, levels and warning lights. */
  dash?: VanDash | null;
  /**
   * Its next garage visit that drivers may see (from the service appointments, kept by the server): what for, when
   * (German time) and the garage. Never the notes.
   */
  garageVisit?: { id: string; kind: ServiceKind; name: string | null; day: string; time: string; at: number; garage: string | null } | null;
  /** Checks for drivers due on this van now, for whoever has it (set by the server). */
  todo?: RoutineTodo[] | null;
  /** When each check for drivers was last done on this van, by routine id (set by the server). */
  routines?: Record<string, RoutineLast> | null;
  /** Retired vans stay with their history; they are never deleted. */
  retired?: boolean;
  // The van's own facts, which everyone at its station sees (owners and its managers fill them in).
  vin?: string | null;
  /** First registration, "YYYY-MM-DD". */
  firstReg?: string | null;
  modelYear?: number | null;
  color?: string | null;
  fuel?: 'diesel' | 'electric' | 'petrol' | 'hybrid' | 'cng' | null;
  /** Fuel tank in litres (diesel and petrol): turns the fuel gauge into litres for the consumption. */
  tankL?: number | null;
  batteryKwh?: number | null;
  rangeKm?: number | null;
  powerKw?: number | null;
  gearbox?: 'manual' | 'automatic' | null;
  /** In Amazon livery. */
  branded?: boolean | null;
  keys?: number | null;
  heightM?: number | null;
  lengthM?: number | null;
  grossKg?: number | null;
  payloadKg?: number | null;
  cargoM3?: number | null;
  tyreSize?: string | null;
  // What the driver needs after a breakdown or an accident.
  breakdownPhone?: string | null;
  insurer?: string | null;
  policyNo?: string | null;
  claimsPhone?: string | null;
  retiredAt?: number | null;
  retiredBy?: string | null;
  createdAt: number;
  createdBy: string | null;
}

/**
 * The business side of a van (orgs/{org}/vehicleDetails/{vehicleId}): contract, insurance, deadlines, odometer and
 * notes. Only owners and the van's station managers read and change it. What it costs is in VehicleCosts (owners
 * only). Dates are "YYYY-MM-DD".
 */
export interface VehicleDetails {
  id: string;
  /** The van's station (kept in step by the server when the van moves), so managers can read their station's. */
  stationId: string | null;
  createdAt: number;
  updatedAt?: number;
  updatedByName?: string | null;
  ownership?: 'owned' | 'leased' | 'rented' | 'financed' | 'other' | null;
  provider?: string | null;
  contractNo?: string | null;
  start?: string | null;
  end?: string | null;
  kmPerYear?: number | null;
  kmAtStart?: number | null;
  included?: string[] | null;
  contact?: string | null;
  returnNotes?: string | null;
  coverage?: 'liability' | 'partial' | 'full' | null;
  insuranceRenewal?: string | null;
  odometerKm?: number | null;
  odometerAt?: string | null;
  due?: { hu?: string | null; uvv?: string | null; service?: string | null; serviceKm?: number | null; tyres?: string | null; tax?: string | null } | null;
  fuelCard?: string | null;
  notes?: string | null;
  /** The day of the service entry that last set the next service and the next tyre change (kept by the server). */
  dueFrom?: { service?: string | null; tyres?: string | null } | null;
  /** The newest service recorded in the van's service history (not the TÜV), kept by the server. */
  lastService?: { id: string; day: string; kind: ServiceKind; name: string | null; km: number } | null;
}

/**
 * One entry of a van's service history (orgs/{org}/services/{id}): a service, tyres, brakes, a repair, something
 * else, or the TÜV. Written only by the server (functions/src/service.ts), never deleted; owners and the van's
 * station managers read it. Euros without VAT.
 */
export type ServiceKind = 'service' | 'tyres' | 'brakes' | 'repair' | 'other' | 'hu';
export type HuResult = 'passed' | 'defects' | 'failed';
export interface ServiceRecord {
  id: string;
  kind: ServiceKind;
  /** What was done, as typed (Other only). */
  name: string | null;
  /** The day it was done, "YYYY-MM-DD". */
  day: string;
  /** The van's odometer then. */
  km: number;
  cost: number | null;
  garage: string | null;
  note: string | null;
  /** The TÜV only: how it went. */
  result: HuResult | null;
  /** The dates it brought (the new TÜV month end, the next service, the next tyre change). */
  next: { hu?: string; service?: string; serviceKm?: number; tyres?: string } | null;
  vehicleId: string; vehicleName: string; plate: string; stationId: string | null;
  by: string; byName: string; createdAt: number;
  updatedAt?: number; updatedByName?: string;
  /** Corrections: when, by whom, and what the fields were before. */
  edits?: { at: number; by: string; byName: string; was: Partial<Pick<ServiceRecord, 'name' | 'day' | 'km' | 'cost' | 'garage' | 'note' | 'result'>> }[];
  /** Filled in from this appointment. */
  appointmentId?: string;
}

/**
 * A service appointment at the garage (orgs/{org}/serviceAppointments): booked, moved, cancelled or done (the service
 * was filled in from it). Written only by the server (functions/src/service.ts), never deleted. Owners and the van's
 * station managers read them.
 */
export interface ServiceAppointment {
  id: string;
  kind: ServiceKind;
  /** What it's for, as typed (Other only). */
  name: string | null;
  /** The day and time, in German time: "YYYY-MM-DD", "HH:MM"; `at` the same moment in ms. */
  day: string; time: string; at: number;
  garage: string | null; note: string | null;
  /** Minutes before when the reminder goes (0: none); `remindAt` when it will (null: none, or sent: `remindedAt`). */
  remind: number; remindAt: number | null; remindedAt?: number | null;
  /** Drivers see on the van that it's booked (missing on the first ones: yes). */
  drivers?: boolean;
  status: 'booked' | 'done' | 'cancelled';
  vehicleId: string; vehicleName: string; plate: string; stationId: string | null;
  by: string; byName: string; createdAt: number; updatedAt?: number;
  /** Moves and changes: when, by whom, what it was before. */
  changes?: { at: number; by: string; byName: string; was: Partial<Pick<ServiceAppointment, 'kind' | 'name' | 'day' | 'time' | 'garage' | 'note' | 'remind' | 'drivers'>> }[];
  serviceId?: string; doneAt?: number; doneByName?: string;
  cancelledAt?: number; cancelledByName?: string; reason?: string | null;
}

/** A person's name, for owners and fleet managers (orgs/{org}/names/{uid}, kept by the server; functions/src/names.ts). */
export interface NameRow { id: string; name: string }

/** What a van costs (orgs/{org}/vehicleCosts/{vehicleId}): only owners read and change it. Euros, without VAT. */
export interface VehicleCosts {
  id: string;
  createdAt: number;
  updatedAt?: number;
  updatedByName?: string | null;
  /** A month (lease, rent or financing). */
  monthly?: number | null;
  purchasePrice?: number | null;
  /** Each kilometre over the mileage allowance. */
  excessPerKm?: number | null;
  /** Insurance premium a year. */
  premium?: number | null;
  /** Insurance deductible per claim. */
  deductible?: number | null;
}
export const COST_KEYS = ['monthly', 'purchasePrice', 'excessPerKm', 'premium', 'deductible'] as const;

/**
 * A driver's record (orgs/{org}/driverRecords/{uid}): what an owner needs to know about the people who drive the
 * vans. Owners and the driver's station managers keep it; the driver reads their own. Dates are "YYYY-MM-DD".
 * Deliberately not here: licence numbers or copies, date of birth, home address, health data (FLEET_DATA.md).
 */
export interface LicenceCheck { day: string; at: number; by: string; byName: string; ok: boolean; note: string }
export type Employment = 'full' | 'part' | 'mini' | 'student' | 'other';
export interface DriverRecord {
  id: string;
  /** The driver's station, so its managers can read it (the server moves it with the driver). */
  stationId: string | null;
  createdAt: number;
  updatedAt?: number;
  updatedByName?: string | null;
  licenceClasses?: string[] | null;
  /** The date on the licence card (or the class that runs out first). */
  licenceValid?: string | null;
  employedFrom?: string | null;
  employedTo?: string | null;
  employment?: Employment | null;
  /** First briefing on the vans (how to drive and load them, what to do after an accident). */
  vanBriefing?: string | null;
  /** The last yearly safety briefing. */
  safetyBriefing?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
  notes?: string | null;
  /** Licence checks: who saw the licence when and whether it was fine. Added only by the server, never changed. */
  checks?: LicenceCheck[];
}

/** Something that happened with a driver: an accident, a traffic fine, a customer complaint. Kept, not deleted. */
export type IncidentKind = 'accident' | 'fine' | 'complaint' | 'other';
export interface Incident {
  id: string;
  driverId: string;
  driverName: string;
  vehicleId: string | null;
  vehicleName: string | null;
  stationId: string;
  day: string;
  time: string | null;
  kind: IncidentKind;
  /** Fines: what for. */
  fineType?: 'speeding' | 'parking' | 'red light' | 'phone' | 'other' | null;
  /** Accidents: was the driver at fault? */
  atFault?: 'yes' | 'no' | 'unclear' | null;
  note: string;
  by: string;
  byName: string;
  createdAt: number;
  updatedAt?: number;
  updatedByName?: string | null;
}

/**
 * A check for drivers (orgs/{org}/routines/{id}), set by an owner or fleet manager through the server: what to check,
 * how often, on which vans (functions/src/routines.ts).
 */
export type RoutineHow = 'every' | 'daily' | 'days' | 'weekly';
export interface Routine {
  id: string;
  /** One of the suggestions (the English text, shown in each person's language), or null: `name` as typed. */
  key: string | null;
  name: string;
  how: RoutineHow;
  days: number | null;
  vans: 'all' | 'electric' | string[];
  /** One station, or null for every station (owners). */
  stationId: string | null;
  photo: boolean;
  createdAt: number;
  createdByName?: string;
  updatedAt?: number;
  updatedByName?: string;
}
/** Due on a van now: since when, and for which day or handover. */
export interface RoutineTodo { id: string; key: string | null; name: string; photo: boolean; since: number; period: string }
/** On the van: who did it by account id (the name only on older records; lib/names.ts). */
export interface RoutineLast { at: number; by: string; byName?: string; ok: boolean; note: string | null; /** Its photo was chosen from the phone, not taken (test photos, a demo company). */ chosen?: boolean }
/** A check done (orgs/{org}/routineDone/{id}), written by the server and kept. */
export interface RoutineDone {
  id: string; routineId: string; key: string | null; name: string; vehicleId: string; vehicleName: string; plate: string; stationId: string | null;
  by: string; byName: string; driverId: string | null; ok: boolean; note: string | null; path: string | null; chosen?: boolean; at: number; createdAt: number;
}

/**
 * A van's latest dashboard (vehicles/{id}.dash, written by the server; functions/src/vandash.ts): from a tour's start
 * or end photo, or the dashboard photo at a refuel (the fuel level is then worked out for after filling up), a wash or
 * a parts purchase.
 */
export interface VanDash {
  km: number; fuelPct: number | null; batteryPct: number | null; rangeKm: number | null; warnings: string[];
  /** byName: older records only (drivers read the van; lib/names.ts). */
  at: number; by: string; byName?: string; from: 'tour' | 'fuel' | 'wash' | 'parts';
  /** The photo was chosen from the phone, not taken (test photos, a demo company). */
  chosen?: boolean;
}
/** What the dashboard photo says (read by the AI, then confirmed or corrected by the person who took it). */
export interface DashValues { odometerKm: number | null; fuelPct: number | null; batteryPct: number | null; rangeKm: number | null; warnings: string[] }
/** One dashboard photo, confirmed (orgs/{org}/readings/{id}). Written only by the server; kept for good. */
export interface Reading extends DashValues {
  id: string;
  vehicleId: string;
  vehicleName: string;
  stationId: string | null;
  by: string;
  byName: string;
  /** The driver whose tour it starts or ends (null: a reading outside any tour). */
  driverId: string | null;
  at: number;
  createdAt: number;
  path: string;
  /** The photo was chosen from the phone, not taken (test photos, a demo company). */
  chosen?: boolean;
  /** What the AI read, and which values the person changed. */
  ai: DashValues & { confidence: number | null };
  corrected: string[];
  tourId: string | null;
  role: 'start' | 'end' | 'none';
}
/** One end of a tour: the dashboard at that moment. */
export interface TourEnd { readingId: string; at: number; km: number; fuelPct: number | null; batteryPct: number | null; by?: string; byName?: string; chosen?: boolean }
/**
 * A tour (orgs/{org}/tours/{id}): one driver, one van, from a dashboard photo at the start to one at the end.
 * Written only by the server, which works out the kilometres and, when it can, the fuel or energy used.
 * endedHow: photo (the end photo), next (no end photo: the van's next start photo ends it, an estimate), none
 * (no end photo and no next photo on that van: the driver started a tour elsewhere).
 */
export interface Tour {
  id: string;
  driverId: string;
  driverName: string;
  vehicleId: string;
  vehicleName: string;
  plate: string;
  stationId: string | null;
  /** Make and model (or the body class), to compare drivers on the same kind of van. */
  model: string | null;
  cls?: string | null;
  fuel: Vehicle['fuel'] | null;
  assignmentId: string | null;
  start: TourEnd;
  end: TourEnd | null;
  endedHow: 'photo' | 'next' | 'none' | null;
  /** Fuel or charge added during the tour, as the driver said at the end. */
  refuel: { litres: number | null; kwh: number | null; unknown: boolean } | null;
  km: number | null;
  hours: number | null;
  /** Litres (diesel, petrol) or kWh (electric) used, when it could be worked out. */
  used: number | null;
  unit: 'l' | 'kwh' | null;
  per100: number | null;
  warnings: string[];
  startAt: number;
  createdAt: number;
  /** Still going (no end yet). */
  open?: boolean;
}

/**
 * New damage found by a reviewed check, and who had the van while it could have happened
 * (orgs/{org}/damageLog/{checkId}). Written by the server from the review, for the driver numbers.
 */
/** Refuelling, washing, or parts bought for a van (written by the server; every attempt is kept). */
/** What can be marked done under "Follow up" in Review (product owner, 28 Dec 2026; lib/followups.ts). */
export type FollowKind = 'missing' | 'warn' | 'km' | 'problem' | 'buy';

/**
 * What a follow-up says, without a language, so a cleared one can still be shown when its record has moved on (a later
 * dashboard photo, a corrected km).
 */
export interface FollowAbout {
  /** The driver: by account, and by the name the record kept. */
  driver?: string | null; name?: string | null;
  /** missing */
  what?: 'no-pickup' | 'no-dropoff' | 'still-out'; since?: number;
  /** warn: the lights on the dashboard photo. */
  lights?: string[];
  /** km */
  typed?: number; kept?: number;
  /** problem */
  routine?: string; key?: string | null; note?: string | null;
  /** buy */
  buyKind?: BuyKind; flags?: Purchase['flags']; litres?: number | null;
}

/**
 * A follow-up marked done in Review (done: false once undone), orgs/{org}/reviewDone/{id}: owners and the station's
 * fleet managers only. The record it is about isn't changed, and nothing is deleted.
 */
export interface ReviewDone {
  id: string; vehicleId: string; stationId: string | null; kind: FollowKind; done: boolean;
  by: string; byName: string; at: number; createdAt: number; about: FollowAbout;
}

export type BuyKind = 'fuel' | 'wash' | 'parts';
export type BuyStatus = 'open' | 'waiting' | 'refused' | 'done' | 'cancelled';
export interface ReceiptItem { product: string; description: string; quantity: number | null; unit: 'l' | 'kWh' | 'pcs' | null; unitPrice: number | null; total: number | null }
export interface ReceiptRead {
  readable: boolean; merchant: string | null; date: string | null; time: string | null; items: ReceiptItem[]; total: number | null;
  currency: string | null; cardLast4: string | null; payment: 'card' | 'cash' | 'unknown'; confidence: number; issue: string | null;
}
export interface Purchase {
  id: string;
  kind: BuyKind;
  /** open: going on; waiting: a wrong card or no card, for a manager to allow or refuse; refused: the driver still has to cancel. */
  status: BuyStatus;
  vehicleId: string; vehicleName: string; plate: string | null; stationId: string | null; model?: string | null;
  vanFuel: Vehicle['fuel']; tankL: number | null;
  by: string; byName: string; role: Role;
  /** Who had the van, by account id (the buyer reads this record; the name only on older ones). */
  vanDriverId: string | null; vanDriverName?: string | null; notTheirVan: boolean;
  dash: { path: string; at: number; ai: DashValues | null; confidence: number | null; readable: boolean; issue: string | null; done: boolean; chosen?: boolean };
  lastKm: number | null;
  card: {
    needed: boolean; expected: string | null; result: 'match' | 'mismatch' | 'unclear' | 'missing' | null;
    read: { kind: 'fuel' | 'bank' | 'other'; issuer: string | null; last4: string | null; plate: string | null; expiry: string | null } | null;
    tries: number; why: string | null; expired: boolean | null; at: number | null;
    /** `why` as a template and its values, so each reader sees it in their own language. */
    whyT?: string; whyV?: Record<string, string | number>;
  };
  decision: { allow: boolean; by: string; byName: string; at: number; note: string } | null;
  receipt: { path: string; at: number; ai: ReceiptRead } | null;
  parts: string[]; note: string | null;
  /** The photo of the card, the receipt or the parts was chosen from the phone (test photos); the dashboard's: `dash.chosen`. */
  chosen?: boolean;
  /** `text` in English; `t` and `v`: the template and its values, so each reader sees it in their own language. */
  flags: { key: string; text: string; t?: string; v?: Record<string, string | number> }[]; corrected: string[];
  odometerKm: number | null; fuelPct: number | null; litres: number | null; total: number | null; currency: string | null; merchant: string | null;
  cancel: { by: string; byName: string; at: number; reason: string | null } | null;
  createdAt: number; updatedAt: number; doneAt: number | null;
}

export interface DamageLog {
  id: string;
  checkId: string;
  vehicleId: string;
  vehicleName: string;
  stationId: string | null;
  foundAt: number;
  /** The van's walk-around before (null: no earlier photos, so nobody can be named). */
  from: number | null;
  /** New damages (approved, not already on the van). */
  n: number;
  /** Ids (the name only on older lines: each driver reads the lines they're in; lib/names.ts). */
  drivers: { id: string; name?: string }[];
  driverIds: string[];
  reviewAt: number | null;
  createdAt: number;
}

/**
 * One person driving one van from `start` to `end` (null while it lasts). Written only by the server and never
 * edited or deleted: together they are the permanent history of every van and every driver.
 */
export type EndReason = 'reassigned' | 'ended' | 'dropped off' | 'taken over' | 'switched van' | 'driver removed' | 'driver moved' | 'role changed' | 'van retired' | 'van moved' | 'account deleted';
/** Why an assignment ended, for the history lists (shown with t()). */
export const END_REASON: Record<EndReason, string> = {
  reassigned: N_('given to someone else'), ended: N_('made free'), 'dropped off': N_('dropped off'), 'taken over': N_('taken over'),
  'switched van': N_('swapped for another van'), 'driver removed': N_('removed from the company'), 'driver moved': N_('moved to another station'),
  'role changed': N_('role changed'), 'van retired': N_('van retired'), 'van moved': N_('van moved to another station'),
  'account deleted': N_('driver deleted their account'),
};

/**
 * A van moving to another station (orgs/{org}/vanMoves, written by moveVan): from, to, who, when. It goes with the
 * van's other records to the van's station (product owner, 1 Dec 2026); owners and that station's managers read it.
 */
export interface VanMove {
  id: string;
  vehicleId: string;
  vehicleName: string;
  from: string | null;
  fromName: string;
  to: string;
  toName: string;
  by: string;
  byName: string;
  at: number;
  stationId: string;
}

export interface Assignment {
  id: string;
  vehicleId: string;
  vehicleName: string;
  plate: string;
  driverId: string;
  driverName: string;
  stationId: string | null;
  start: number;
  end: number | null;
  startedBy: string;
  startedByName: string;
  endedBy: string | null;
  endedByName: string | null;
  endReason: EndReason | null;
  createdAt: number;
  /** Photos taken at pick-up and drop-off when drivers pick up vans themselves. */
  startWalkId?: string | null;
  endWalkId?: string | null;
  /** Or a video instead of the photos. Videos added later point to the assignment instead (Video.late). */
  startVideoId?: string | null;
  endVideoId?: string | null;
  /** Given by a manager or owner: the driver is asked for pick-up photos or a video (added afterwards, pointing here). */
  pickupRequested?: boolean;
  /**
   * The km when the driver got the van (its last reading if from the 24 hours before, else their first) and the
   * latest while they had it, from dashboard photos (written by the server). Null: no photo in that time.
   */
  kmStart?: number | null;
  kmEnd?: number | null;
}

/** A handover video: one walk around the van at pick-up or drop-off. Written by the server after checking it. */
/** Shown with t(). */
export const VIDEO_TITLE: Record<Video['kind'], string> = { pickup: N_('Pick-up video'), dropoff: N_('Drop-off video'), walkaround: N_('Walk-around video') };
export interface Video {
  id: string;
  vehicleId: string;
  vehicleName: string;
  stationId: string | null;
  /** At a pick-up, at a drop-off, or a walk-around filmed any time (not a handover). */
  kind: 'pickup' | 'dropoff' | 'walkaround';
  /** The handover it belongs to; for a walk-around, the driver who had the van then (or null). */
  assignmentId: string | null;
  /** Added after the handover (for example by the manager when the driver didn't record one). */
  late: boolean;
  by: string;
  byName: string;
  createdAt: number;
  /** When the phone recorded it, if it says. */
  recordedAt: number | null;
  durationMs: number;
  path: string;
  size: number;
  contentType: string;
  device: string | null;
  width: number;
  height: number;
  /** The playback copy (720p H.264) is made after upload. */
  status: 'uploaded' | 'processing' | 'ready' | 'failed';
  playPath: string | null;
  posterPath: string | null;
  playSize?: number;
  error?: string | null;
  /** The phone's original is deleted once the playback copy is made. */
  originalDeleted?: boolean;
  keepMark?: KeepMark | null;
  keepUntil?: number | null;
  /** When the monthly clean-up deleted the photos or video (set by the server; the record stays). */
  mediaDeletedAt?: number | null;
}

/** An operating area of a company, such as an Amazon delivery station. */
export interface Station {
  id: string;
  name: string;
  code: string;
  createdAt: number;
  /** Drivers pick up and drop off vans themselves. Set on the server by owners or the station's managers. */
  selfAssign?: boolean;
  selfAssignBy?: string;
  selfAssignAt?: number;
}

/**
 * Who can do what:
 * - creator: the app creator (a sign-in claim, not a company role); sees and manages every company
 * - owner: owns the company; manages stations, managers, drivers and vans everywhere in it
 * - manager: the same for their own station(s); has the final word on damage
 * - driver: scans the vans of their station
 */
export type Role = 'owner' | 'manager' | 'driver';
/** Shown with t(). */
export const ROLE_NAME: Record<Role | 'creator', string> = { creator: N_('App creator'), owner: N_('Fleet owner'), manager: N_('Fleet manager'), driver: N_('Driver') };

/** A photo either still on this phone (uri) or uploaded (path in storage). */
export interface Photo {
  n: number;
  label: string;
  uri?: string;
  path?: string;
  w: number;
  h: number;
  takenAt: number;
  /** The photo check on the phone (lib/quality.ts): what it warned about (the driver used it anyway) and its measures. */
  q?: PhotoQuality | null;
}
export interface PhotoQuality { issues: ('dark' | 'bright' | 'blur' | 'glare')[]; light: number; sharp: number; glare: number }

export interface Walkaround {
  id: string;
  vehicleId: string;
  stationId?: string;
  vehicleName: string;
  cls: string;
  source: 'camera' | 'library';
  /** Some photos were chosen from the phone, not taken with the camera (test photos, a demo company; ROLES.md). */
  chosen?: boolean;
  createdAt: number;
  createdBy: string | null;
  totalMs: number | null;
  frames: number;
  taken: number;
  skipped: number;
  retakes: number;
  photos: Photo[];
  /** The frames the photos were lined up with: 6 = drawn from the vehicle's own 3D model where it has one (lib/exact); 5 = with both mirrors' close-ups, drawn from their models for the Vito and the Q3 Sportback only; 4 = the van's silhouette from its model, corners taken sideways (lib/outline.ts); 3 = the same, every frame upright; 2 = the first ones in perspective; missing = the flat ones. */
  overlay?: Ver;
  /** Set by the server when these photos were taken to pick up or drop off the van. */
  /** The photos of a pick-up or drop-off (set by the server); late: added after the handover, not by the driver at pick-up. */
  handover?: { kind: 'pickup' | 'dropoff'; assignmentId: string; late?: boolean };
  /** Written by the app: the pick-up or drop-off step follows these photos (a hint; `handover` is the server's mark). */
  forHandover?: 'pickup' | 'dropoff';
  /** Kept 90 days as damage (lib/media.ts), set by the server: marked as damage, or damage approved in these checks. */
  keepMark?: KeepMark | null;
  keepDamage?: string[];
  keepUntil?: number | null;
  /** When the monthly clean-up deleted the photos or video (set by the server; the record stays). */
  mediaDeletedAt?: number | null;
  /** The automatic comparison with the van's earlier photos (set by the server). */
  cmp?: CmpSummary | null;
  /** A made-up walk-around of a demo company (drawings): never compared. */
  demo?: boolean;
}

/** An owner or fleet manager marked photos or a video as damage (markDamage): kept 90 days. */
export interface KeepMark { by: string; byName: string; at: number }

export interface Usage {
  ms: number;
  calls: number;
  images: number;
  inTok: number;
  outTok: number;
  cost: number;
}

export type VerdictKind = 'damage' | 'dirt' | 'reflection' | 'no_damage' | 'unclear' | 'skipped';
export interface Verdict {
  verdict: VerdictKind;
  type: string | null;
  sizeCm: number | null;
  severity: 'cosmetic' | 'repair' | null;
  confidence: number | null;
  reason: string;
  /** How long the AI took (app creator only: filled in from checkUsage). */
  ms?: number | null;
  closeupBox: [number, number, number, number] | null;
}

export interface Spot {
  /** Its close-ups were chosen from the phone, not taken (test photos, a demo company). */
  chosen?: boolean;
  photo: number;
  photoLabel: string;
  box: [number, number, number, number];
  panel: string;
  type: string;
  sizeCm: number | null;
  conf: number;
  mightBe: 'dirt' | 'reflection' | null;
  closeup: string;
  refPath: string | null;
  closeups: string[];
  verdict: Verdict | null;
  feedback: 'right' | 'wrong' | null;
  /** The first close-up with the damage boxed, when the AI found damage. */
  markPath?: string | null;
  /**
   * Found by the automatic comparison: the same part of the earlier photo it was compared with (boxed), that
   * walk-around, and when that photo was taken.
   */
  beforePath?: string | null;
  beforeWalkId?: string | null;
  beforeAt?: number | null;
  /**
   * What the comparison's second look (Opus) said about this spot, kept apart from `verdict`: at a pick-up or drop-off
   * the close-ups give the spot its verdict (checkSpot), and this one stays for the manager.
   */
  cmp?: { verdict: 'damage' | 'unclear'; confidence: number; reason: string; severity: string | null } | null;
}

/** The manager's final word on one spot. */
export interface Decision {
  damage: boolean;
  note: string;
  by: string;
  byName: string;
  at: number;
  /** The damage already on the van this is (its key, see damage.ts), when it isn't new. */
  known?: string | null;
}
/** Damage the AI didn't mark, added by the manager during review. */
export interface ManualDamage {
  panel: string;
  type: string;
  note: string;
  by: string;
  byName: string;
  at: number;
  known?: string | null;
}

/** A comment on a damage by an owner or fleet manager. Kept for good: no edits, no deletes. */
export interface DamageNote {
  id: string;
  vehicleId: string;
  stationId: string | null;
  damageKey: string;
  text: string;
  by: string;
  byName: string;
  createdAt: number;
}
/**
 * checking: AI spots found, the driver is taking close-ups
 * submitted: the driver sent it to the manager
 * reviewed: a manager approved or rejected every spot
 */
export type CheckStatus = 'checking' | 'submitted' | 'reviewed';
export interface Review {
  decisions: Record<string, Decision>;
  manual: ManualDamage[];
  by: string | null;
  byName: string | null;
  at: number | null;
}

export interface Check {
  id: string;
  vehicleId: string;
  stationId?: string;
  status?: CheckStatus;
  createdByName?: string;
  submittedAt?: number | null;
  review?: Review | null;
  vehicleName: string;
  cls: string;
  walkId: string;
  createdAt: number;
  createdBy: string | null;
  tier: Tier;
  model: string;
  photos: number;
  /** AI speed and cost: only for the app creator, filled in from checkUsage (see CheckUsage). */
  pass1?: Usage | null;
  pass2?: Usage | null;
  spots: Spot[];
  notVisible: string[];
  missedNote: string;
  /** Damage was approved: its photos are kept 90 days (set by the server). */
  keepUntil?: number | null;
  /** When the monthly clean-up deleted the photos or video (set by the server; the record stays). */
  mediaDeletedAt?: number | null;
  /**
   * Made by the automatic comparison of a walk-around with the van's earlier photos (nobody ran it: createdBy is
   * null). walkBy: who took the photos (account id only); walkKind: a pick-up, a drop-off or another walk-around;
   * refWalkIds and refAt: the earlier walk-arounds compared with and the oldest one's time (the damage could have
   * happened since); notCompared: frames that couldn't be compared and why.
   */
  auto?: 'compare';
  /** Whose photos they are (account id only): the comparison's checks, and every check since 26 Nov 2026. */
  walkBy?: string | null;
  /**
   * Each time a finished review was opened again ("Change the review"), who and when (blind test, 26 Nov 2026,
   * cause 2). Only the rules' reopen step writes it; the review is locked while the check is reviewed.
   */
  reopens?: { by: string; byName?: string; at: number }[];
  walkKind?: 'pickup' | 'dropoff' | 'walkaround';
  refWalkIds?: string[];
  refAt?: number | null;
  notCompared?: CmpGap[];
  /**
   * A check waiting at the van (status 'checking'): a pick-up's or drop-off's (product owner, 2026-11-22), and since
   * 2026-12-28 one started with "Check for damage". Not sent by closeupBy, it goes to the fleet managers by itself.
   * submittedBy: who sent it (null: it went by itself); sentLate: it went by itself; noCloseups: without any close-ups.
   */
  closeupBy?: number | null;
  submittedBy?: string | null;
  sentLate?: boolean;
  noCloseups?: boolean;
}

/** A frame the automatic comparison couldn't compare, and why. */
export interface CmpGap { label: string; why: 'first' | 'missing' | 'unreadable' | 'not comparable' | 'other vehicle' | 'failed' }
/**
 * The automatic comparison of a walk-around with the van's earlier photos (written by the server on the walk-around).
 * first: the van's first walk-around (nothing to compare with); limit: the trial's comparisons for this van today are
 * used up; failed: it didn't finish (staff can run it again).
 */
export interface CmpSummary {
  status: 'running' | 'done' | 'failed' | 'first' | 'limit';
  at: number;
  frames: number;
  compared: number;
  notCompared: CmpGap[];
  /** Spots the AI calls new damage, and spots it couldn't decide (both in the check to review). */
  found: number;
  unsure: number;
  checkId: string | null;
  /** When the oldest photo it was compared with was taken. */
  refAt: number | null;
}

/** The app creator's log of one comparison (orgs/{org}/compares/{walkId}). */
export interface Compare {
  id: string;
  walkId: string;
  vehicleId: string;
  vehicleName: string;
  stationId: string | null;
  /** When the walk-around was taken (the list's order). */
  createdAt: number;
  walkAt: number;
  walkBy: string | null;
  startedAt: number;
  doneAt?: number;
  status: CmpSummary['status'];
  summary?: CmpSummary;
  /** Per frame: the earlier photo, what the first and the second look said. */
  frames?: { n: number; label: string; ref: { walkId: string; at: number } | null; why: CmpGap['why'] | null;
    haiku: { changes: unknown[]; unsure: boolean; issue: string | null; ms: number; cost: number } | null;
    opus: { decisions: { verdict?: string }[]; more: unknown[]; ms: number; cost: number } | null; found: number; failedAt: 'first' | 'second' | null }[];
  haiku?: Usage;
  opus?: Usage;
  cost?: number;
  checkId?: string | null;
  serverMs?: number;
  error?: string;
}

/** AI speed and cost of one damage check (orgs/{org}/checkUsage/{checkId}): only the app creator reads it. */
export interface CheckUsage {
  id: string;
  checkId: string;
  stationId: string | null;
  createdAt: number;
  pass1: Usage | null;
  pass2: Usage | null;
  serverMs: number | null;
  prepMs: number | null;
  /** AI time per spot, by spot number. */
  spotMs: Record<string, number | null>;
}

export interface Scan {
  id: string;
  stationId?: string | null;
  createdAt: number;
  createdBy: string | null;
  tier: Tier;
  model: string;
  /** AI speed and cost: null unless the app creator asked (type scans are only theirs to read). */
  ms: number | null;
  photos: number;
  inTok: number | null;
  outTok: number | null;
  cost: number | null;
  predicted: string | null;
  confidence: number | null;
  vMake: string | null;
  vModel: string | null;
  roof: Vehicle['roof'];
  slideL: Tri;
  slideR: Tri;
  rear: Vehicle['rear'];
  verdict: 'correct' | 'wrong' | null;
  actual: string | null;
  /** The number plate read from the photos (since 2026-11-12), and whether two reads agreed. */
  plate?: string | null;
  plateSure?: boolean | null;
}

export interface IdentifyResult {
  scan: Scan;
  reason: string | null;
  issues: string[];
  alternatives: { cls: string; confidence: number | null }[];
  /** The plate for the form's field; not sure means the reads didn't agree. Missing from servers before 2026-11-12. */
  plate?: { text: string; sure: boolean } | null;
}

export interface Org {
  id: string;
  name: string;
  createdBy: string;
  createdAt?: number;
  /** Set once the company has stations and every van, walk-around and check belongs to one. */
  stationsReady?: boolean;
  /** AI model for every check in the company, chosen by the owner. */
  aiTier?: Tier;
  /** The automatic damage comparison after every walk-around: on unless the app creator switched it off (false). */
  aiCompare?: boolean;
  /** Photos may also be chosen from the phone (demo companies only; the app creator's switch, ROLES.md). */
  testPhotos?: boolean;
  /** A demo company full of made-up data. */
  demo?: boolean;
  /**
   * Closed: its only member deleted their account (blind test, 26 Nov 2026, cause 2b). Records kept, read-only for
   * everyone; only the app creator sees it and reopens it (server only, with `reopens`).
   */
  closed?: { at: number; by: string; byName?: string } | null;
  reopens?: { at: number; by: string; closedAt: number }[];
  /** Drivers take a photo of the dashboard at the start and end of each tour (the owner turns it on). */
  dashScans?: boolean;
  dashScansBy?: string;
  dashScansAt?: number;
  /** How often drivers' licences are checked, in months (default 6). */
  licenceCheckMonths?: number;
  /** Sign-in accounts of the demo company (made up, for trying the roles). */
  demoLogins?: { role: 'driver' | 'manager'; name: string; email: string; password: string; uid: string }[];
  /** Free trial and plan, written only by the server (lib/billing.ts). Companies set up by hand have none. */
  billing?: {
    status: 'incomplete' | 'trialing' | 'active' | 'past_due' | 'unpaid' | 'paused' | 'canceled' | 'comped';
    trialStart?: number; trialEnd?: number; source?: 'website' | 'app'; plan?: string | null;
    /** Billed through Stripe (functions/src/payments.ts); then the rest is Stripe's. */
    via?: 'stripe'; interval?: 'month' | 'year'; addon?: boolean; vans?: number | null; card?: boolean;
    periodEnd?: number | null; cancelAt?: number | null; offer?: string | null; testMode?: boolean;
    /** On the early-bird price (the plan started before its end), and what Stripe charges per invoice before VAT and discounts. */
    early?: boolean; net?: number | null;
    /** The free days of a sign-up link that asked for no card: no card yet, the company stops at trialEnd without one. */
    cardLater?: boolean;
  };
  /** Vans in use (not retired), counted by the server for the plan's limit. */
  fleetSize?: number;
  /** The terms the fleet owner accepted when creating the company (server only). */
  terms?: { version: string; acceptedAt: number; byName?: string };
}

export interface Member {
  uid: string;
  /** 'admin' is the role name before stations existed; it means owner. */
  role: Role | 'admin';
  /** Stations a manager or driver works at. Owners see every station. */
  stationIds?: string[];
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  /** Amazon Transporter ID of a driver, if they gave it. */
  transporterId?: string;
  joinedAt?: number;
  /** A made-up person in a demo company. */
  demo?: boolean;
}

/** An invite link: one person can use it, within 24 hours, to join with this role at this station. */
/** What deleting your account does in one company (deleteAccount with check). */
export interface AccountCompany {
  id: string;
  name: string;
  role: Role;
  /** leave: you leave it; close: you're its only member (or it's your demo), it's deleted; blocked: hand it over first. */
  outcome: 'leave' | 'close' | 'blocked';
  demo: boolean;
}

export interface Invite {
  token: string;
  orgId: string;
  orgName: string;
  role: 'manager' | 'driver';
  stationId: string;
  stationName: string;
  createdBy: string;
  createdByName?: string;
  createdAt: number;
  expiresAt: number;
  usedBy: string | null;
  usedByName: string | null;
  usedAt: number | null;
}
export interface InvitePeek {
  /** replaced: a company link that was replaced by a new one; pending: you already asked; member: you're in. */
  status: 'ok' | 'used' | 'expired' | 'missing' | 'mine' | 'replaced' | 'pending' | 'member';
  /** company: the company's driver link (pick a station, then a manager approves); otherwise a one-time invite. */
  kind?: 'company';
  orgId?: string;
  orgName?: string;
  role?: 'manager' | 'driver';
  stationName?: string;
  invitedBy?: string;
  expiresAt?: number;
  stations?: { id: string; name: string; code: string }[];
  requestedAt?: number;
}

/** The company's driver link (orgs/{org}/links/drivers), made by the server. */
export interface DriverLink { token: string; createdAt: number; createdBy: string; createdByName: string }

/** A van's km corrected down by an owner or the station's manager (correctKm, server only): for good. */
export interface KmCorrection { id: string; vehicleId: string; stationId: string | null; from: number; to: number; reason: string; by: string; byName: string; at: number }

/** A driver who signed up with the company's link (orgs/{org}/joinRequests/{uid}), written by the server. */
export interface JoinRequest {
  uid: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  transporterId: string;
  stationId: string;
  stationName: string;
  createdAt: number;
  expiresAt: number;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'expired';
  /** Someone in the company already has this Amazon Transporter ID: their name. */
  sameTransporterId: string | null;
  decidedByName: string | null;
  decidedAt: number | null;
}
export interface JoinDetails { firstName: string; lastName: string; phone?: string; transporterId?: string }

/** Normalised role: 'admin' is an owner. */
export const roleOf = (m: Pick<Member, 'role'> | null | undefined): Role | null => (!m ? null : m.role === 'admin' ? 'owner' : m.role);

/** A spot counts as approved damage when the manager said so. Before review, the AI verdict is only a suggestion. */
/** `known`: the damage already on the van this one is (a repeat sighting), or null when it's new. */
export interface ApprovedDamage { panel: string; type: string; sizeCm: number | null; note: string; spot: number | null; known: string | null }
export function approvedDamage(k: Check): ApprovedDamage[] {
  const r = k.review;
  if (!r || k.status !== 'reviewed') return [];
  const out = k.spots.flatMap((p, i): ApprovedDamage[] => {
    const d = r.decisions?.[String(i)];
    return d?.damage ? [{ panel: p.panel, type: (p.verdict?.verdict === 'damage' && p.verdict.type) || p.type, sizeCm: p.verdict?.sizeCm ?? p.sizeCm, note: d.note, spot: i, known: d.known || null }] : [];
  });
  return out.concat((r.manual || []).map((m): ApprovedDamage => ({ panel: m.panel, type: m.type, sizeCm: null, note: m.note, spot: null, known: m.known || null })));
}
/** Damage a check added to the van's record (approved, and not a repeat of damage it already had). */
export function newDamage(k: Check): ApprovedDamage[] {
  return approvedDamage(k).filter((d) => !d.known);
}

/** Was the AI right about a spot, judged by the manager's decision (or the older right/wrong buttons)? */
export function aiWasRight(k: Check, i: number): boolean | null {
  const p = k.spots[i];
  const d = k.review?.decisions?.[String(i)];
  if (d) {
    const v = p.verdict?.verdict;
    if (!v || v === 'unclear' || v === 'skipped') return null;
    return (v === 'damage') === d.damage;
  }
  return p.feedback ? p.feedback === 'right' : null;
}

/** The plans (src/lib/billing.ts); Premium isn't offered any more. */
export type PlanName = 'basic' | 'pro' | 'business' | 'ultimate' | 'premium';
/** What the sign-up page and the plan screen need (billingConfig, functions/src/index.ts). */
export interface BillingConfig {
  /** null: payments are off. 'fake' only in the emulator tests. */
  mode: 'live' | 'test' | 'fake' | null;
  publishableKey: string | null;
  prices: Record<PlanName | 'addon', Record<'month' | 'year', number>>;
  planVans: Record<PlanName, number | null>;
  /** A plan started now gets the early-bird price (until earlyBirdEnd), earlyBirdOff % under the regular one. */
  earlyBird: boolean;
  earlyBirdEnd: number;
  earlyBirdOff: number;
  earlyPrices: Record<Exclude<PlanName, 'premium'>, Record<'month' | 'year', number>>;
  addonVans: number;
  trialDays: number;
  launchOffer: boolean;
  /** Yearly plans offered (the app creator's switch; a sign-up link with a yearly plan works anyway). */
  yearly: boolean;
  yearlyOff: number;
  offer: OfferPublic | null;
  offerError: { t: string } | null;
}
/** What billingStart made: what Stripe.js confirms, and the exact terms (the page checks them against what it showed). */
export interface BillingStarted {
  kind: 'setup' | 'payment' | 'none'; clientSecret: string | null;
  /** A payment now: the first invoice with VAT, in cents. */
  amount: number;
  trialEnd: number | null;
  /** The first invoice before VAT, after discounts. */
  firstNet: number;
}
/** A sign-up link's terms, as the sign-up page shows them. */
export interface OfferPublic {
  code: string; plan: PlanName | null; interval: 'month' | 'year' | null; trialDays: number;
  percentOff: number | null; amountOff: number | null; months: number | null; validUntil: number | null;
  /** false: the free days start without a card (billingTrial). */
  requireCard: boolean;
}
/** A sign-up link the app creator makes (offers/{code}; saveOffer). */
export interface OfferInput {
  note: string; plan: PlanName | null; interval: 'month' | 'year' | null; trialDays: number;
  percentOff: number | null; amountOff: number | null; months: number | null; validUntil: number | null; maxUses: number;
  /** A card at sign-up; false: the free days start without one (missing on links made before: true). */
  requireCard?: boolean;
}
export interface Offer extends OfferInput { code: string; uses: number; ended: boolean; createdAt: number; createdBy: string }
