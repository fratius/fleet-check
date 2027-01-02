import { createHash, randomBytes } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { logger, setGlobalOptions } from 'firebase-functions';
import { onCall, onRequest, type CallableRequest } from 'firebase-functions/https';
import { onSchedule } from 'firebase-functions/scheduler';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/firestore';
import { defineSecret } from 'firebase-functions/params';
import nodemailer from 'nodemailer';
import webpush from 'web-push';

import { AgentError, FOR_GOOD, askAgent, type Keys } from './agents';
import { FIRST_AGENTS, byPair, readAgent, readMarks, scores, type Agent, type Answer, type Mark } from './aitest';
import { ask, type Part } from './claude';
import {
  COMPARE_PER_VAN_DAY, MAX_CHANGES, MAX_FRAMES, cleanBox, comparePrompt, compareSchema, confirmPrompt, confirmSchema, foundIn, grow, pickRefs, pickSpots,
  type Found, type NotCompared, type Ref, type WalkLite,
} from './compare';
import { createDemo, deleteCompany, deleteDemo } from './demo';
import { fit, markBox, plainPhoto, plateCrop, refCrop, type Sent } from './images';
import { MODELS, TIERS, addUsage, noUsage, round, type Tier, type Usage } from './models';
import { CLASSES, CLASS_IDS, DAMAGE_TYPES, VERDICTS, dashPrompt, dashSchema, findPrompt, findSchema, identifyPrompt, identifySchema, platePrompt, plateSchema, spotPrompt, spotSchema, walkPlatePrompt } from './prompts';
import { FIRST_RUN, cleanMedia, keepUntil, thisMonthsRun } from './media';
import { vanName } from './vans';
import { moveVanRecords } from './vanmove';
import { CLOSEUP_MS } from './closeups';
import { damageLogFor, modelOf, planReading, tourNumbers, type Fuel, type Refuel, type TourDoc, type TourEnd } from './fleetlog';
import { DRIVER_FIELDS, VAN_FIELDS, cleanFields, docPrompt, docSchema } from './documents';
import {
  FileProblem, buildRows, classPrompt, classSchema, cleanMapping, descKey, fieldsFor, mapPrompt, mapSchema, plateKey, readTables, sniff, splitValues, tidyPlate,
  transcribePrompt, transcribeSchema, type Problem, type Table,
} from './fleetfile';
import { makePlayback, playsAsIs, probe } from './video';
import { N_, fail, langOf, tr, trp } from './i18n';
import { cleanRequests, onCallOnce } from './once';
import {
  BUY_KINDS, cardDigits, said, type Said, cardPrompt, cardSchema, cardVerdict, cleanCard, cleanReceipt, doneMessage, expired, fuelLitres, normPlate, purchaseFlags,
  receiptPrompt, receiptSchema, type BuyKind, type CardRead, type Flag, type Receipt,
} from './purchases';
import { joinMail } from './joinmail';
import { driverLinkIn, ensureDriverLink } from './links';
import { PER_CONNECTION, PER_DAY, PLANS, SIGNUP_TO, connectionKey, looksAutomated, readSignup, signupMail, welcomeMail } from './website';
import { afterRefuel, noteDash, startKm, type VanDash } from './vandash';
import {
  AI_DAY, AI_DAY_MESSAGE, ALL_PLANS, BLOCKED, EARLY_BIRD_END, EARLY_BIRD_OFF, EARLY_CENTS, MAX_COMPANIES, PLAN_IDS, PLAN_VANS, ADDON_VANS, PRICE_CENTS, TERMS_VERSION, TRIAL_DAYS, YEARLY_LAUNCH_OFF, addonOn, earlyBird,
  allowedVans, berlinDay, newTrial, standing, type AiKind, type Billing, type Interval, type PlanId,
} from './billing';
import {
  LAUNCH_COUPON, OFFER_CODE, billingOf, loc as payLoc, launchOfferOn, localesFor, switches as paySwitches, yearlyOn, netCents, newOfferCode, offerCoupon, offerPublic, offerUsable, orderMail,
  payConfig, payWith, planOf, priceKey, readKey, reverseCharge, startOf, trialMail, vatType, type Address, type Offer, type Pay, type Sub,
} from './payments';
import { NAMES, nameOf } from './names';
import { whichModel, yearOf } from './looks';
import { HOWS, SUGGESTIONS, applies, dayOf, loadRoutines, nagsDue, refreshTodo, vanTodo, type How, type Last, type Routine, type VanForRoutines } from './routines';
import { APPT_FIELDS, Bad, FIXABLE, SERVICE_NAME, nextVisit, detailsPatch, huQueryUpTo, huRemindNow, monthEnd, readAppointment, readService, remindAtFor, type ApptInput, type ServiceInput } from './service';

initializeApp();
// Same region as the Firestore database and Storage bucket (US), so photos don't cross the Atlantic twice.
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
/** The key pair for phone notifications (web push), made once by the Deploy workflow: {publicKey, privateKey}. */
const WEBPUSH_KEYS = defineSecret('WEBPUSH_KEYS');
/** How the website's request form sends email, e.g. smtps://info%40fratius.com:APP-PASSWORD@smtp.gmail.com:465, or "none". */
const SMTP_URL = defineSecret('SMTP_URL');
/** Stripe's secret key (sk_test_… or sk_live_…), or "none" while payments are off; and its webhook's signing secret. */
const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
/** The keys of the AI test's other AI companies, {"openai": "…", "google": "…"} (section 20; made by the Deploy workflow). */
const AI_TEST_KEYS = defineSecret('AI_TEST_KEYS');
const db = () => getFirestore();
const bucket = () => getStorage().bucket();
const opts = (timeoutSeconds: number) => ({ secrets: [ANTHROPIC_API_KEY], memory: '2GiB' as const, cpu: 1, timeoutSeconds, concurrency: 4 });

/* ---------- helpers ---------- */
type Box = [number, number, number, number];
const clamp01 = (v: unknown) => Math.max(0, Math.min(1, Number(v) || 0));
const str = (v: unknown, n: number) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim().slice(0, n) : null);
const posInt = (v: unknown) => (Number(v) > 0 ? Math.round(Number(v)) : null);
function normBox(b: unknown): Box | null {
  if (!Array.isArray(b) || b.length !== 4) return null;
  let [x0, y0, x1, y1] = b.map(clamp01);
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  const mw = 0.04;
  if (x1 - x0 < mw) { const c = (x0 + x1) / 2; x0 = Math.max(0, c - mw / 2); x1 = Math.min(1, c + mw / 2); }
  if (y1 - y0 < mw) { const c = (y0 + y1) / 2; y0 = Math.max(0, c - mw / 2); y1 = Math.min(1, c + mw / 2); }
  return [x0, y0, x1, y1];
}
const ID = /^[A-Za-z0-9_-]{1,64}$/;

type Role = 'owner' | 'manager' | 'driver';
/**
 * `creator`: the app creator as themselves (every company). `claim`: the app creator's sign-in, also while they view
 * a company as an owner, manager or driver. That one account may be on both sides of a handover or a decision, to
 * try the app from one sign-in (ROLES.md, "View as"): it's given a van without being a driver on the people list
 * (assignVan), and allows its own stopped refuel as a fleet manager (buyDecide). Nobody else gets either.
 */
interface Who { uid: string; name: string; orgId: string; tier: Tier; role: Role; stationIds: string[]; creator: boolean; claim?: boolean }

/**
 * The app creator viewing the app as an owner, fleet manager or driver of one company (set in the Account tab, on
 * their profile). Only counts with the creator claim; then they get exactly that role's access, here and in the rules.
 */
export interface ViewAs { org: string; role: Role; st: string | null }
async function viewAsOf(uid: string): Promise<ViewAs | null> {
  const v = (await db().doc(`users/${uid}`).get()).data()?.viewAs as { org?: unknown; role?: unknown; st?: unknown } | null | undefined;
  if (!v || typeof v.org !== 'string') return null;
  const role: Role = v.role === 'owner' ? 'owner' : v.role === 'manager' ? 'manager' : 'driver';
  return { org: v.org, role, st: role !== 'owner' && typeof v.st === 'string' ? v.st : null };
}

/**
 * The company can't work until the owner adds a card or a plan (billing.ts, BLOCKED). Only while payments are on:
 * with live keys for every company that signed up after self-serve started; with test keys only for the companies
 * that signed up through Stripe (so testing doesn't stop real companies). The app creator is never stopped.
 */
async function paymentsBlock(org: { createdAt?: unknown; demo?: unknown; billing?: unknown } | undefined): Promise<boolean> {
  const mode = (await payConfig()).mode;
  if (!mode || !org) return false;
  const b = org.billing as Partial<Billing> | undefined;
  if (mode !== 'live' && b?.via !== 'stripe') return false;
  // Signed up with Stripe's test keys: nothing real was ever agreed, so with live keys it starts again (a card first).
  if (mode === 'live' && b?.testMode) return true;
  return BLOCKED.includes(standing(org).standing);
}
const BLOCKED_MESSAGE = N_('This company has no active plan. The owner adds a card or a plan in the web app: Account, then Plan and billing.');

/**
 * Signed in, a member of the company (or the app creator); the company's model tier. Companies without an active
 * plan are stopped here (paymentsBlock), except for what works without one (unpaid: true): adding a plan, and making
 * room for a smaller one or leaving (retiring vans, removing people, handing the company to another owner).
 */
async function guard(req: CallableRequest<{ orgId?: unknown }>, o: { unpaid?: boolean } = {}): Promise<Who> {
  const orgId = String(req.data?.orgId || '');
  // The company is read next to the membership, not after it: whether it may work, and its AI model as the app creator
  // set it (aiTier; Fast by default since 2026-10-25). Only the app creator picks it (product owner, 2026-11-02), so the
  // model a phone asks for is never used.
  const orgP = ID.test(orgId) ? db().doc(`orgs/${orgId}`).get().then((d) => d.data(), () => undefined) : Promise.resolve(undefined);
  const who = await guardOnly(req, orgP.then((d) => (TIERS.includes(d?.aiTier as Tier) ? (d?.aiTier as Tier) : 'quick')));
  // A closed company (its only member deleted their account, ROLES.md): read-only for everyone, the app creator too,
  // until the app creator reopens it (reopenCompany).
  if ((await orgP)?.closed) throw fail('failed-precondition', 'This company is closed. Only the app creator can reopen it.');
  if (!o.unpaid && req.auth?.token?.creator !== true && (await paymentsBlock(await orgP))) throw fail('failed-precondition', BLOCKED_MESSAGE);
  return who;
}
async function guardOnly(req: CallableRequest<{ orgId?: unknown }>, tierP: Promise<Tier>): Promise<Who> {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in again, then try again.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const creator = req.auth?.token?.creator === true;
  const tokenName = String(req.auth?.token?.name || req.auth?.token?.email || '').split('@')[0];
  if (creator) {
    const va = await viewAsOf(uid);
    if (va) {
      if (va.org !== orgId) throw fail('permission-denied', 'You\'re viewing another company as someone else. Switch back to yourself in the Account tab first.');
      const real = (await db().doc(`orgs/${orgId}/members/${uid}`).get()).data() as { name?: string } | undefined;
      return { uid, name: real?.name || tokenName || 'App creator', orgId, tier: await tierP, role: va.role, stationIds: va.st ? [va.st] : [], creator: false, claim: true };
    }
  }
  const m = await db().doc(`orgs/${orgId}/members/${uid}`).get();
  if (!m.exists) {
    if (creator) return { uid, name: tokenName || 'App creator', orgId, tier: await tierP, role: 'owner', stationIds: [], creator, claim: true };
    throw fail('permission-denied', 'Your account isn\'t a member of this company.');
  }
  const d = m.data() as { role?: string; stationIds?: string[]; name?: string };
  const role: Role = creator || d.role === 'owner' || d.role === 'admin' ? 'owner' : d.role === 'manager' ? 'manager' : 'driver';
  return { uid, name: d.name || tokenName, orgId, tier: await tierP, role, stationIds: Array.isArray(d.stationIds) ? d.stationIds : [], creator, claim: creator };
}
/** Can this person work at this station? Owners and the app creator can work everywhere. */
function needStation(w: Who, stationId: string | undefined | null, message: string = N_('This van belongs to another station.')) {
  if (w.role === 'owner') return;
  if (!stationId || !w.stationIds.includes(stationId)) throw fail('permission-denied', message);
}
function needStaff(w: Who) {
  if (w.role === 'driver') throw fail('permission-denied', 'Only fleet managers and owners can do this.');
}
function checkPath(p: unknown, prefix: string): string {
  const s = String(p || '');
  if (!s.startsWith(prefix) || s.includes('..') || s.length > 300) throw fail('invalid-argument', 'A photo path is outside this company.');
  return s;
}
async function download(path: string): Promise<Buffer> {
  try { const [b] = await bucket().file(path).download(); return b; } catch {
    throw fail('not-found', 'A photo is missing from storage. Upload it again.');
  }
}
async function save(path: string, buf: Buffer) {
  await bucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false, metadata: { cacheControl: 'private, max-age=31536000' } });
  return path;
}
/**
 * The AI allowance of a trial or demo company (billing.ts): one more damage check or photo reading today, or a refusal
 * once today's are used. Counted before the AI runs, in orgs/{org}/aiDaily/{day} (server only). The app creator and
 * companies with no trial (set up by hand, or paying) aren't counted.
 */
async function useAi(who: Who, kind: AiKind) {
  if (who.creator) return;
  const org = db().doc(`orgs/${who.orgId}`);
  if (!standing((await org.get()).data()).limited) return;
  const day = berlinDay();
  const ref = org.collection('aiDaily').doc(day);
  await db().runTransaction(async (tx) => {
    const used = Number((await tx.get(ref)).data()?.[kind]) || 0;
    if (used >= AI_DAY[kind]) throw fail('resource-exhausted', AI_DAY_MESSAGE[kind], { n: AI_DAY[kind] });
    tx.set(ref, { [kind]: FieldValue.increment(1), day, at: Date.now() }, { merge: true });
  });
}
async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/* ---------- 1. identifyVehicle: which body class, so the app picks the photo frames; and the number plate ---------- */

/** A plate as the AI wrote it, tidied: capitals, single spaces, at most 14 characters (the app's plate field). */
function cleanPlate(v: unknown): string | null {
  const p = str(v, 20)?.toUpperCase().replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-');
  const k = normPlate(p);
  return p && k.length >= 2 && k.length <= 12 && p.length <= 14 ? p : null;
}
/** The plate read for the Add vehicle form. Not sure: the person is asked to check it against the van. */
interface PlateRead { text: string; sure: boolean }

/**
 * The van's number plate from the type scan's photos (product owner, 2026-11-12: the photo that identifies the type
 * fills in the plate too). The type scan finds the plate and reads it, but it sees each photo at about 2,000 image
 * tokens, where a plate from a front corner is only a few dozen pixels high. So the plate is cut out of the full-size
 * photo and read again: two reads that agree are sure. Otherwise a stronger model reads the crop; if it agrees with
 * one of the two, that's sure too, else its reading (or the one there is) goes to the form marked not sure.
 * Nothing is saved from here: the plate goes into the form's field, the person checks it and saves the van.
 * A failure here never fails the type scan: the person types the plate as before.
 */
async function readPlate(tier: Tier, first: Record<string, unknown>, originals: Buffer[]): Promise<{ plate: PlateRead | null; usage: Usage; models: string[] }> {
  let usage = noUsage();
  const models: string[] = [];
  const t1 = cleanPlate(first.plate);
  const n = Math.round(Number(first.plateImage));
  const box = n >= 1 && n <= originals.length ? normBox(first.plateBox) : null;
  const unsure = (x: string | null) => (x ? { text: x, sure: false } : null);
  if (!box) return { plate: unsure(t1), usage, models };
  try {
    const crop = await fit(await plateCrop(originals[n - 1], box), 1600, 1600);
    const read = async (t: Tier) => {
      const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), t, [{ image: crop }], platePrompt(), plateSchema, 200);
      usage = addUsage(usage, a.usage);
      models.push(a.model);
      return a.obj.readable === false ? null : cleanPlate(a.obj.plate);
    };
    const same = (a: string | null, b: string | null) => !!a && !!b && normPlate(a) === normPlate(b);
    const t2 = await read(tier);
    if (same(t1, t2)) return { plate: { text: t2!, sure: true }, usage, models };
    const t3 = await read(tier === 'quick' ? 'default' : 'complex');
    if (same(t3, t2) || same(t3, t1)) return { plate: { text: t3!, sure: true }, usage, models };
    return { plate: unsure(t3 || t2 || t1), usage, models };
  } catch (e) {
    logger.warn('Plate read failed, the type scan goes on', { message: String((e as Error)?.message || e) });
    return { plate: unsure(t1), usage, models };
  }
}

export const identifyVehicle = onCallOnce('identifyVehicle', opts(120), async (req) => {
  const who = await guard(req);
  const { uid, orgId, tier } = who;
  needStaff(who);
  const stationId = req.data?.stationId ? String(req.data.stationId) : null;
  if (stationId) needStation(who, stationId);
  const scanId = String(req.data?.scanId || '');
  if (!ID.test(scanId)) throw fail('invalid-argument', 'Unknown scan.');
  const raw = Array.isArray(req.data?.paths) ? req.data.paths : [];
  if (!raw.length || raw.length > 3) throw fail('invalid-argument', 'Send 1 to 3 photos.');
  const paths = raw.map((p: unknown) => checkPath(p, `orgs/${orgId}/scans/${scanId}/`));
  await useAi(who, 'reads');

  // The body shape doesn't need full detail: about 2,000 image tokens per photo keeps it fast and cheap. The plate is
  // read again from the full-size photo (readPlate).
  const originals = await Promise.all(paths.map((p: string) => download(p)));
  const imgs = await Promise.all(originals.map((b) => fit(b, 2000, 1568)));
  const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), tier, imgs.map((image) => ({ image })), identifyPrompt(imgs.length), identifySchema, 1500);
  const r = a.obj;
  const pick = <K extends string>(v: unknown, ok: K[], d: K): K => (ok.includes(v as K) ? (v as K) : d);
  const cls = CLASS_IDS.includes(r.class as string) ? (r.class as string) : null;
  // No vehicle found: no plate either.
  const pr = cls ? await readPlate(tier, r, originals) : { plate: null, usage: noUsage(), models: [] };
  const usage = addUsage(a.usage, pr.usage);
  const alternatives = (Array.isArray(r.alternatives) ? r.alternatives : [])
    .filter((x: { class?: string }) => x && CLASS_IDS.includes(x.class as string) && x.class !== cls).slice(0, 2)
    .map((x: { class: string; confidence?: unknown }) => ({ cls: x.class, confidence: typeof x.confidence === 'number' ? clamp01(x.confidence) : null }));
  const issues = (Array.isArray(r.photoIssues) ? r.photoIssues : []).filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 4).map((x: string) => x.trim().slice(0, 90));
  const scan = {
    createdAt: Date.now(), createdBy: uid, tier, model: a.model, ms: usage.ms, photos: imgs.length,
    inTok: usage.inTok, outTok: usage.outTok, cost: usage.cost,
    predicted: cls, confidence: typeof r.confidence === 'number' ? clamp01(r.confidence) : null,
    vMake: str(r.make, 40), vModel: str(r.model, 40),
    roof: pick(r.roof, ['high', 'low', 'unknown'], 'unknown'),
    slideL: pick(r.slidingDoorLeft, ['yes', 'no', 'unknown'], 'unknown'),
    slideR: pick(r.slidingDoorRight, ['yes', 'no', 'unknown'], 'unknown'),
    rear: pick(r.rearDoors, ['barn', 'tailgate', 'roller', 'open_bed', 'unknown'], 'unknown'),
    verdict: null, actual: null, paths, reason: str(r.reason, 200), issues, stationId,
    // The plate read (kept so its accuracy can be compared with the plate the van was saved with) and the models
    // that read the crop. Time and cost above include those reads.
    plate: pr.plate?.text ?? null, plateSure: pr.plate ? pr.plate.sure : null, plateModels: pr.models,
  };
  await db().doc(`orgs/${orgId}/scans/${scanId}`).set(scan);
  // AI speed and cost are for the app creator only (type scans are read only by them, see the rules).
  const shown = who.creator ? scan : { ...scan, ms: null, inTok: null, outTok: null, cost: null };
  return { scan: { ...shown, id: scanId }, reason: scan.reason, issues, alternatives, plate: pr.plate };
});

/**
 * AI speed and cost of a damage check, kept apart from the check (orgs/{org}/checkUsage/{checkId}) because only
 * the app creator may see them: everyone at the station reads the check itself. Written only here.
 */
const usageRef = (orgId: string, checkId: string) => db().doc(`orgs/${orgId}/checkUsage/${checkId}`);

/* ---------- 2. findDamage: mark every spot that could be damage in a walk-around ---------- */
const BATCH = 10; // photos per call: keeps every request well under 100k tokens and lets batches run in parallel

interface Spot {
  photo: number; photoLabel: string; box: Box; panel: string; type: string; sizeCm: number | null; conf: number;
  chosen?: boolean; mightBe: 'dirt' | 'reflection' | null; closeup: string; refPath: string | null; closeups: string[];
  verdict: null | Record<string, unknown>; feedback: null; markPath: string | null;
  /** The automatic comparison's verdict (Opus), kept apart from the close-ups' verdict. */
  cmp?: { verdict: 'damage' | 'unclear'; confidence: number; reason: string; severity: string | null } | null;
}

export const findDamage = onCallOnce('findDamage', opts(300), async (req) => {
  const t0 = Date.now();
  const who = await guard(req);
  const { uid, orgId, tier } = who;
  const walkId = String(req.data?.walkId || '');
  if (!ID.test(walkId)) throw fail('invalid-argument', 'Unknown walk-around.');
  const walk = await db().doc(`orgs/${orgId}/walkarounds/${walkId}`).get();
  if (!walk.exists) throw fail('not-found', 'This walk-around was deleted.');
  const w = walk.data() as { vehicleId: string; vehicleName: string; cls: string; stationId?: string; createdBy?: string | null; photos: { n: number; label: string; path?: string }[] };
  needStation(who, w.stationId);
  needPhotoTaker(who, w.createdBy);
  const photos = (w.photos || []).filter((p) => p.path).slice(0, 30);
  if (!photos.length) throw fail('failed-precondition', 'This walk-around has no uploaded photos.');
  await useAi(who, 'checks');

  const originals = await pool(photos, 6, (p) => download(checkPath(p.path, `orgs/${orgId}/walkarounds/${walkId}/`)));
  const sent: Sent[] = await pool(originals, 4, (b) => fit(b));
  const prepMs = Date.now() - t0;

  const batches: number[][] = [];
  for (let i = 0; i < photos.length; i += BATCH) batches.push(photos.slice(i, i + BATCH).map((_, k) => i + k));
  const ta = Date.now();
  const answers = await Promise.all(batches.map((b) => ask<{ spots?: unknown[]; notVisible?: unknown[] }>(
    ANTHROPIC_API_KEY.value(), tier,
    b.map((i, k) => ({ label: `Image ${k + 1}: ${photos[i].label}`, image: sent[i] })),
    findPrompt(w.vehicleName, w.cls, b.map((i) => photos[i].label)), findSchema, 4000)));
  const aiMs = Date.now() - ta;

  let usage = noUsage();
  const notVisible = new Set<string>();
  let spots: Spot[] = [];
  answers.forEach((a, bi) => {
    usage = addUsage(usage, a.usage);
    (Array.isArray(a.obj.notVisible) ? a.obj.notVisible : []).forEach((x) => { if (typeof x === 'string' && x.trim()) notVisible.add(x.trim().slice(0, 80)); });
    for (const s of (Array.isArray(a.obj.spots) ? a.obj.spots : []) as Record<string, unknown>[]) {
      const img = Math.round(Number(s.image)), box = normBox(s.box), b = batches[bi];
      if (!(img >= 1 && img <= b.length) || !box) continue;
      const pi = b[img - 1];
      spots.push({
        photo: pi, photoLabel: photos[pi].label, box, panel: str(s.panel, 60) || 'Body panel',
        type: DAMAGE_TYPES.includes(s.type as string) ? (s.type as string) : 'other', sizeCm: posInt(s.sizeCm), conf: round(clamp01(s.confidence)),
        mightBe: s.mightBe === 'dirt' || s.mightBe === 'reflection' ? s.mightBe : null, closeup: str(s.closeup, 160) || '',
        refPath: null, closeups: [], verdict: null, feedback: null, markPath: null,
      });
    }
  });
  usage.ms = aiMs; // wall time of the AI step; the batches run in parallel
  spots = spots.sort((a, b) => b.conf - a.conf).slice(0, 8);

  const ref = db().collection(`orgs/${orgId}/checks`).doc();
  await pool(spots, 4, async (s, i) => { s.refPath = await save(`orgs/${orgId}/checks/${ref.id}/ref${i + 1}.jpg`, await refCrop(originals[s.photo], s.box)); });

  const createdAt = Date.now();
  const check = {
    // Who ran it, and whose photos they are (the damage is found by them: lib/damage.ts), by account id only:
    // drivers of the station read checks (names.ts).
    vehicleId: w.vehicleId, vehicleName: w.vehicleName, cls: w.cls, walkId, createdAt, createdBy: uid, walkBy: w.createdBy || null,
    stationId: w.stationId || null, status: spots.length ? 'checking' : 'submitted',
    submittedAt: spots.length ? null : createdAt, review: null,
    // Not sent within CLOSEUP_MS, it goes to the fleet manager by itself (closeupSweep), like the comparison's checks.
    closeupBy: spots.length ? createdAt + CLOSEUP_MS : null,
    tier, model: MODELS[tier].id, photos: photos.length, spots, notVisible: [...notVisible].slice(0, 6), missedNote: '',
  };
  const b = db().batch();
  b.set(ref, check);
  if (spots.length) b.set(db().doc(`closeupDue/${orgId}__${ref.id}`), { orgId, checkId: ref.id, at: createdAt + CLOSEUP_MS });
  b.set(usageRef(orgId, ref.id), {
    checkId: ref.id, stationId: check.stationId, createdAt: check.createdAt, tier, model: check.model,
    pass1: usage, pass2: null, serverMs: Date.now() - t0, prepMs, spotMs: {},
  });
  await b.commit();
  return { checkId: ref.id, spots, notVisible: check.notVisible, model: check.model, ...(who.creator ? { usage } : {}) };
});

/* ---------- 3. checkSpot: decide one spot from the driver's close-ups ---------- */
export const checkSpot = onCallOnce('checkSpot', { ...opts(180), secrets: [ANTHROPIC_API_KEY, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  const { orgId, tier } = who;
  const checkId = String(req.data?.checkId || '');
  if (!ID.test(checkId)) throw fail('invalid-argument', 'Unknown check.');
  const j = Number(req.data?.spot);
  const raw = Array.isArray(req.data?.closeups) ? req.data.closeups : [];
  if (!raw.length || raw.length > 2) throw fail('invalid-argument', 'Send 1 or 2 close-ups.');
  const closeups = raw.map((p: unknown) => checkPath(p, `orgs/${orgId}/checks/${checkId}/`));
  const chosen = req.data?.chosen === true;
  if (chosen) await needTestPhotos(orgId);
  const cref = db().doc(`orgs/${orgId}/checks/${checkId}`);
  const snap = await cref.get();
  if (!snap.exists) throw fail('not-found', 'This check was deleted.');
  const k = snap.data() as { vehicleName: string; cls: string; spots: Spot[]; stationId?: string; status?: string; auto?: string; walkBy?: string | null; createdBy?: string | null };
  needStation(who, k.stationId);
  if (k.status === 'reviewed') throw fail('failed-precondition', 'A manager has already reviewed this check.');
  needPhotoTaker(who, takerOf(k));
  const spot = k.spots?.[j];
  if (!Number.isInteger(j) || !spot) throw fail('invalid-argument', 'Unknown spot.');
  if (!spot.refPath) throw fail('failed-precondition', 'The marked photo for this spot is missing.');

  const [refBuf, ...closeBufs] = await Promise.all([download(spot.refPath), ...closeups.map((p: string) => download(p))]);
  const [refImg, ...closeImgs] = await Promise.all([fit(refBuf), ...closeBufs.map((b) => fit(b))]);
  // The comparison's close-ups are checked by the strongest model (product owner, 2026-11-22: Opus double-checks).
  const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), k.auto === 'compare' ? 'complex' : tier,
    [{ label: 'Image 1', image: refImg }, ...closeImgs.map((image, m) => ({ label: `Image ${m + 2}`, image }))],
    spotPrompt(k.vehicleName, k.cls, spot, closeImgs.length), spotSchema, 1200);
  const o = a.obj;
  const v = VERDICTS.includes(o.verdict as string) ? (o.verdict as string) : 'unclear';
  const dmg = v === 'damage';
  const cb = dmg ? normBox(o.closeupBox) : null;
  const verdict = {
    verdict: v, type: dmg && DAMAGE_TYPES.includes(o.type as string) ? o.type : null, sizeCm: dmg ? posInt(o.sizeCm) : null,
    severity: dmg && (o.severity === 'cosmetic' || o.severity === 'repair') ? o.severity : null,
    confidence: round(clamp01(o.confidence)), reason: str(o.reason, 300) || '', closeupBox: cb,
  };
  const markPath = cb ? await save(`orgs/${orgId}/checks/${checkId}/mark${j + 1}_${Date.now().toString(36)}.jpg`, await markBox(closeBufs[0], cb)) : null;

  const uref = usageRef(orgId, checkId);
  await db().runTransaction(async (tx) => {
    const [cur, u] = await Promise.all([tx.get(cref), tx.get(uref)]);
    const d = cur.data() as { spots: Spot[] };
    const prev = (u.data() as { pass2?: Usage | null } | undefined)?.pass2 || noUsage();
    const next = d.spots.slice();
    const { chosen: _before, ...was } = next[j];
    next[j] = { ...was, closeups, verdict, markPath, feedback: null, ...(chosen ? { chosen: true } : {}) };
    tx.update(cref, { spots: next, updatedAt: FieldValue.serverTimestamp() });
    tx.set(uref, { checkId, pass2: addUsage(prev, a.usage), spotMs: { [j]: a.usage.ms } }, { merge: true });
  });
  // The comparison's check goes to the fleet manager once every spot has a clear answer from the close-ups.
  if (k.auto === 'compare') await sendCompareCheck(orgId, checkId, who.uid, 'closeups').catch((e) => logger.warn('Check not sent on', e as Error));
  return { verdict, model: a.model, ...(who.creator ? { usage: a.usage, ms: a.usage.ms } : {}) };
});

/**
 * A walk-around's photos and their damage check (blind test, 26 Nov 2026, cause 2): the driver who took the photos, or
 * the station's staff (needStation before), start the check, add close-ups and send it; never another driver, also
 * not by the check's link. The app creator trying the app (claim) as a driver isn't held back.
 */
function needPhotoTaker(who: Who, takenBy: string | null | undefined) {
  if (who.role !== 'driver' || who.claim) return;
  if (!takenBy || takenBy !== who.uid) throw fail('permission-denied', 'Only the driver who took these photos, or a fleet manager, can do this.');
}
/** Whose photos a check is about: walkBy (the comparison's checks, and checks since 26 Nov 2026), else who ran it. */
const takerOf = (k: { walkBy?: string | null; createdBy?: string | null }) => (k.walkBy !== undefined ? k.walkBy : k.createdBy);

/**
 * A check from the person at the van to the fleet manager. how: 'closeups' (only when every spot has a close-up
 * answer other than unclear), 'sent' (they sent it), 'late' (not sent within CLOSEUP_MS). For the comparison's
 * checks the managers get a notification when there's damage: in a close-up, or where no close-up says otherwise.
 * A check started by hand comes here only when 'late', and nobody is told, as when it's sent by hand. Returns
 * whether it was sent now.
 */
async function sendCompareCheck(orgId: string, checkId: string, by: string | null, how: 'closeups' | 'sent' | 'late'): Promise<boolean> {
  const cref = db().doc(`orgs/${orgId}/checks/${checkId}`);
  type K = { spots: Spot[]; stationId?: string | null; status?: string; auto?: string; walkId: string; walkBy?: string | null; vehicleId: string; vehicleName: string };
  const k = await db().runTransaction(async (tx) => {
    const cur = await tx.get(cref);
    const d = cur.data() as K | undefined;
    if (!d || d.status !== 'checking') return null;
    if (how === 'closeups' && !d.spots.every((p) => p.verdict && p.verdict.verdict !== 'unclear')) return null;
    const skipped = { verdict: 'skipped', type: null, sizeCm: null, severity: null, confidence: null, reason: '', closeupBox: null };
    const none = d.spots.every((p) => !p.closeups?.length);
    tx.update(cref, {
      spots: d.spots.map((p) => (p.verdict ? p : { ...p, verdict: skipped })), status: 'submitted', submittedAt: Date.now(), submittedBy: by,
      ...(how === 'late' ? { noCloseups: none, sentLate: true } : {}),
    });
    tx.delete(db().doc(`closeupDue/${orgId}__${checkId}`));
    return d;
  });
  if (!k) return false;
  if (k.auto !== 'compare') return true;
  const dmg = k.spots.filter((p) => p.verdict?.verdict === 'damage'
    || ((!p.verdict || ['skipped', 'unclear'].includes(String(p.verdict.verdict))) && p.cmp?.verdict === 'damage')).length;
  const vanDoc = (await db().doc(`orgs/${orgId}/vehicles/${k.vehicleId}`).get()).data() as { name?: string; plate?: string } | undefined;
  const van = vanName(vanDoc || { name: k.vehicleName });
  const w = { id: k.walkId, stationId: k.stationId || null, createdBy: k.walkBy || null } as CmpWalk;
  if (dmg) await tellDamage(orgId, w, van, checkId, dmg).catch((e) => logger.warn('Damage notification not sent', e as Error));
  if (how === 'late' && k.walkBy) {
    await notify(k.walkBy, (lang) => ({
      title: tr(lang, 'Sent to your fleet manager: {van}', { van }),
      body: tr(lang, 'Nobody took close-ups within 30 minutes, so the spots the AI found went to your fleet manager without them.'),
      url: `/check/${checkId}`, tag: `check-${checkId}`,
    })).catch(() => 0);
  }
  return true;
}

/** Every 10 minutes: the checks not sent within CLOSEUP_MS (the comparison's and those started by hand) go to the manager. */
async function sendDueCloseups(now: number, orgId?: string) {
  let q = db().collection('closeupDue').where('at', '<=', now).limit(200);
  if (orgId) q = db().collection('closeupDue').where('orgId', '==', orgId).where('at', '<=', now).limit(200);
  const due = (await q.get()).docs;
  let sent = 0;
  for (const d of due) {
    const x = d.data() as { orgId: string; checkId: string };
    try {
      if (await sendCompareCheck(x.orgId, x.checkId, null, 'late')) sent++;
      else await d.ref.delete();
    } catch (e) { logger.warn('A check wasn\'t sent on', { ...x, message: String((e as Error)?.message || e) }); }
  }
  return { due: due.length, sent };
}
export const closeupSweep = onSchedule({ schedule: 'every 10 minutes', timeZone: 'Europe/Berlin', secrets: [WEBPUSH_KEYS], timeoutSeconds: 300 }, async () => {
  logger.info('Close-ups due', await sendDueCloseups(Date.now()));
});
/** The app creator runs it now for one company (the tests: with a time ahead). */
export const closeupSweepNow = onCall({ timeoutSeconds: 300, secrets: [WEBPUSH_KEYS] }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const now = process.env.FUNCTIONS_EMULATOR === 'true' && Number(req.data?.now) > 0 ? Number(req.data.now) : Date.now();
  return sendDueCloseups(now, orgId);
});

/* ---------- 4. submitCheck: the driver is done with close-ups and sends the check to the manager ---------- */
export const submitCheck = onCallOnce('submitCheck', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  const checkId = String(req.data?.checkId || '');
  if (!ID.test(checkId)) throw fail('invalid-argument', 'Unknown check.');
  const note = typeof req.data?.missedNote === 'string' ? req.data.missedNote.trim().slice(0, 500) : '';
  const cref = db().doc(`orgs/${who.orgId}/checks/${checkId}`);
  let auto = false;
  await db().runTransaction(async (tx) => {
    const cur = await tx.get(cref);
    if (!cur.exists) throw fail('not-found', 'This check was deleted.');
    const d = cur.data() as { spots: Spot[]; stationId?: string; status?: string; auto?: string; walkBy?: string | null; createdBy?: string | null };
    needStation(who, d.stationId);
    if (d.status === 'reviewed') throw fail('failed-precondition', 'A manager has already reviewed this check.');
    needPhotoTaker(who, takerOf(d));
    auto = d.auto === 'compare' && d.status === 'checking';
    if (auto) return;
    const skipped = { verdict: 'skipped', type: null, sizeCm: null, severity: null, confidence: null, reason: '', closeupBox: null };
    tx.update(cref, {
      spots: d.spots.map((p) => (p.verdict ? p : { ...p, verdict: skipped })),
      status: 'submitted', submittedAt: Date.now(), submittedBy: who.uid, missedNote: note,
    });
    tx.delete(db().doc(`closeupDue/${who.orgId}__${checkId}`));
  });
  // The comparison's check: sent on (the managers hear about damage), with the note.
  if (auto) {
    if (note) await cref.update({ missedNote: note });
    await sendCompareCheck(who.orgId, checkId, who.uid, 'sent');
  }
  return { ok: true };
});

/* ---------- 4a. The automatic damage comparison after every walk-around (compare.ts) ---------- */
// Product owner, 2026-11-20: after each walk-around (a pick-up, a drop-off or any other taken with the camera) every
// photo is compared with the newest earlier photo of the same frame of that van. Haiku looks at every pair; the
// frames it marks, or isn't sure about, get a second look by Opus with close crops from the full-size photos. What
// Opus calls new damage, or can't decide, becomes a damage check for the station's fleet managers to review (the
// final word stays theirs, ROLES.md); new damage also sends them a notification (the owners where the station has no
// manager). Runs on its own after the walk-around is saved (compareOnWalk); staff can run it again when it failed or
// never ran (compareWalk). On for every company unless the app creator switches it off (orgs/{org}.aiCompare = false).
// Video handovers have no frames and are skipped. Trial and demo companies: COMPARE_PER_VAN_DAY per van a day.
//   orgs/{org}/compares/{walkId}   server only, read by the app creator: every frame's answers, time and cost
//   walkarounds/{walkId}.cmp       server only: the summary the station's staff see on the walk-around
//   checks/cmp-{walkId}            the damage check to review, when something was found (auto: 'compare')

/** The comparison is on unless the app creator switched it off for the company. */
const compareOn = (org: { aiCompare?: unknown } | undefined) => !!org && org.aiCompare !== false;
const cmpCheckId = (walkId: string) => `cmp-${walkId}`;
/** A run marked running for longer than this died (the function was stopped): it can run again. */
const CMP_STALE_MS = 15 * 60_000;
/*
 * The driver's part (product owner, 2026-11-22): after a pick-up or drop-off with photos, whoever took them is told the
 * result: nothing new, the van's starting point, or spots to take close-ups of. The close-ups (checked by Opus) and
 * the check then go to the station's fleet managers; without close-ups after CLOSEUP_MS it goes to them by itself.
 */
/**
 * The walk-around is a pick-up or drop-off only once the handover step (pickUpVan, dropOffVan, addHandoverPhotos)
 * marked it, just after it was saved. The app says one follows (forHandover): the comparison waits that long for it.
 */
const HANDOVER_WAIT_MS = 120_000;
/** A comparison run again later (compareWalk) doesn't ask the driver for close-ups: they've long left the van. */
const DRIVER_FRESH_MS = 60 * 60_000;
type HandKind = 'pickup' | 'dropoff' | null;
async function handoverKind(wref: FirebaseFirestore.DocumentReference, w: CmpWalk): Promise<HandKind> {
  if (Date.now() - w.createdAt > DRIVER_FRESH_MS) return null;
  const kindOf = (x?: CmpWalk): HandKind => { const k = x?.handover?.kind; return k === 'pickup' || k === 'dropoff' ? k : null; };
  let k = kindOf((await wref.get()).data() as CmpWalk | undefined);
  const until = Date.now() + HANDOVER_WAIT_MS;
  // Photos the app saved for a pick-up or drop-off may not have the server's mark yet: wait for it a little.
  while (!k && (w.forHandover === 'pickup' || w.forHandover === 'dropoff') && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 1500));
    k = kindOf((await wref.get()).data() as CmpWalk | undefined);
  }
  return k;
}
/** The driver (whoever took the pick-up or drop-off photos) hears how the comparison went. */
async function tellDriver(orgId: string, uid: string | null | undefined, van: string, kind: HandKind,
  what: { found: number; checkId: string } | 'none' | 'first', walkId: string) {
  if (!uid || !kind) return;
  const pick = kind === 'pickup';
  await notify(uid, (lang) => (what === 'first' ? {
    title: tr(lang, 'Starting point: {van}', { van }),
    body: tr(lang, 'These are the first photos of this van: the next pick-ups and drop-offs are compared with them.'),
    url: `/walk/${walkId}`, tag: `cmp-${walkId}`,
  } : what === 'none' ? {
    title: tr(lang, 'No new damage: {van}', { van }),
    body: pick ? tr(lang, 'The AI compared your pick-up photos with the van\'s earlier photos and found no new damage.')
      : tr(lang, 'The AI compared your drop-off photos with the van\'s earlier photos and found no new damage.'),
    url: `/walk/${walkId}`, tag: `cmp-${walkId}`,
  } : {
    title: tr(lang, 'Take close-ups: {van}', { van }),
    body: pick ? trp(lang, what.found, 'The AI found {n} spot on your pick-up photos that may be new damage. Take close-ups of it now.', 'The AI found {n} spots on your pick-up photos that may be new damage. Take close-ups of them now.')
      : trp(lang, what.found, 'The AI found {n} spot on your drop-off photos that may be new damage. Take close-ups of it now.', 'The AI found {n} spots on your drop-off photos that may be new damage. Take close-ups of them now.'),
    url: `/check/${what.checkId}`, tag: `check-${what.checkId}`,
  })).catch((e) => { logger.warn('Driver not told about the comparison', e as Error); return 0; });
}

type CmpStatus = 'running' | 'done' | 'failed' | 'first' | 'limit';
interface CmpSummary {
  status: CmpStatus; at: number; frames: number; compared: number; notCompared: { label: string; why: NotCompared }[];
  found: number; unsure: number; checkId: string | null; refAt: number | null;
}
interface CmpWalk extends WalkLite {
  vehicleId: string; vehicleName: string; cls: string; stationId?: string | null; createdBy?: string | null;
  handover?: { kind?: string } | null; forHandover?: string; cmp?: CmpSummary | null;
}

/**
 * One more comparison of this van today for a trial or demo company (COMPARE_PER_VAN_DAY), counted with the rest of
 * its AI allowance (orgs/{org}/aiDaily/{day}). Paying companies and the ones set up by hand aren't counted.
 */
async function compareAllowed(orgId: string, org: Record<string, unknown>, vehicleId: string): Promise<boolean> {
  if (!standing(org).limited) return true;
  const day = berlinDay();
  const ref = db().doc(`orgs/${orgId}/aiDaily/${day}`);
  return db().runTransaction(async (tx) => {
    const used = Number(((await tx.get(ref)).data()?.compare as Record<string, unknown> | undefined)?.[vehicleId]) || 0;
    if (used >= COMPARE_PER_VAN_DAY) return false;
    tx.set(ref, { compare: { [vehicleId]: FieldValue.increment(1) }, day, at: Date.now() }, { merge: true });
    return true;
  });
}

/** One frame: what the first look said, what the second look said, and the spots for the manager. */
interface FrameRun {
  n: number; label: string; ref: Ref | null; why: NotCompared | null;
  haiku: { changes: unknown[]; unsure: boolean; issue: string | null; ms: number; cost: number } | null;
  opus: { decisions: unknown[]; more: unknown[]; ms: number; cost: number } | null;
  found: Found[]; bufs?: { now: Buffer; before: Buffer };
  /** AI use of the two looks, and which one failed (the error is logged; the frame counts as not compared or unclear). */
  usage1?: Usage; usage2?: Usage; failedAt?: 'first' | 'second';
}

/**
 * Compares one walk-around with the van's earlier photos. Returns the summary written on the walk-around, or null
 * when it doesn't run (not a camera walk-around, the comparison is off, it ran already or is running).
 * again: staff asked for it (it failed, or the walk-around was taken before comparisons started).
 */
async function runCompare(orgId: string, walkId: string, o: { again?: boolean } = {}): Promise<CmpSummary | null> {
  const t0 = Date.now();
  const org = db().doc(`orgs/${orgId}`);
  const wref = org.collection('walkarounds').doc(walkId);
  const [oSnap, wSnap] = await Promise.all([org.get(), wref.get()]);
  const od = oSnap.data() as Record<string, unknown> | undefined;
  const w = wSnap.exists ? ({ id: walkId, ...wSnap.data() } as CmpWalk) : undefined;
  if (!w || !od || w.demo === true || w.source !== 'camera' || !compareOn(od)) return null;
  // A company without an active plan can't work (guard): nothing is compared for it either.
  if (await paymentsBlock(od)) return null;
  // The van by its plate, as everywhere (vans.ts).
  const vanDoc = (await org.collection('vehicles').doc(w.vehicleId).get()).data() as { name?: string; plate?: string } | undefined;
  const van = vanName(vanDoc || { name: w.vehicleName });
  const photos = (w.photos || []).filter((p) => p.path).slice(0, MAX_FRAMES);
  if (!photos.length) return null;

  // One run per walk-around (a trigger can fire twice); again only after a failed run, or one that never ran.
  const cref = org.collection('compares').doc(walkId);
  const claimed = await db().runTransaction(async (tx) => {
    const c = await tx.get(cref);
    const x = c.data() as { status?: CmpStatus; startedAt?: number } | undefined;
    const dead = x?.status === 'running' && Date.now() - Number(x.startedAt || 0) > CMP_STALE_MS;
    if (c.exists && !dead && !(o.again && x?.status === 'failed')) return false;
    tx.set(cref, {
      walkId, vehicleId: w.vehicleId, vehicleName: w.vehicleName, stationId: w.stationId || null, createdAt: w.createdAt, walkAt: w.createdAt, walkBy: w.createdBy || null,
      startedAt: Date.now(), status: 'running', runs: FieldValue.increment(1),
    }, { merge: true });
    tx.update(wref, { cmp: { status: 'running', at: Date.now(), frames: photos.length, compared: 0, notCompared: [], found: 0, unsure: 0, checkId: null, refAt: null } });
    return true;
  });
  if (!claimed) return null;

  const finish = async (sum: CmpSummary, extra: Record<string, unknown>) => {
    await Promise.all([wref.update({ cmp: sum }), cref.set({ ...extra, status: sum.status, doneAt: Date.now(), serverMs: Date.now() - t0, summary: sum }, { merge: true })]);
    return sum;
  };
  try {
    // The van's earlier walk-arounds, newest first: each frame is compared with the newest earlier photo of it.
    const earlier = (await org.collection('walkarounds').where('vehicleId', '==', w.vehicleId).where('createdAt', '<', w.createdAt)
      .orderBy('createdAt', 'desc').limit(12).get()).docs.map((d) => ({ id: d.id, ...d.data() } as WalkLite));
    const refs = pickRefs({ ...w, photos }, earlier);
    const base = { at: Date.now(), frames: photos.length, found: 0, unsure: 0, checkId: null };
    if (!refs.some(Boolean)) {
      const sum0 = await finish({ ...base, status: 'first', compared: 0, notCompared: photos.map((p) => ({ label: p.label, why: 'first' as const })), refAt: null }, { frames: [] });
      await tellDriver(orgId, w.createdBy, van, await handoverKind(wref, w), 'first', walkId);
      return sum0;
    }
    if (!(await compareAllowed(orgId, od, w.vehicleId))) {
      return finish({ ...base, status: 'limit', compared: 0, notCompared: [], refAt: null }, { frames: [] });
    }

    const key = ANTHROPIC_API_KEY.value();
    const runs: FrameRun[] = await pool(photos, 4, async (p, i): Promise<FrameRun> => {
      const ref = refs[i];
      const fr: FrameRun = { n: p.n, label: p.label, ref, why: null, haiku: null, opus: null, found: [] };
      if (!ref) return { ...fr, why: 'first' };
      let now: Buffer, before: Buffer;
      try {
        [now, before] = await Promise.all([download(checkPath(p.path, `orgs/${orgId}/walkarounds/${walkId}/`)), download(checkPath(ref.path, `orgs/${orgId}/walkarounds/`))]);
      } catch { return { ...fr, why: 'missing' }; }
      let imgs: [Sent, Sent];
      try { imgs = await Promise.all([fit(before), fit(now)]) as [Sent, Sent]; } catch { return { ...fr, why: 'unreadable' }; }
      const nowAt = typeof p.takenAt === 'number' ? p.takenAt : w.createdAt;
      try {
        const a = await ask<Record<string, unknown>>(key, 'quick', [{ label: 'Image 1 (BEFORE)', image: imgs[0] }, { label: 'Image 2 (NOW)', image: imgs[1] }],
          comparePrompt(van, w.cls, p.label, p.n, ref.at, nowAt), compareSchema, 1500);
        fr.usage1 = a.usage;
        const changes = ((Array.isArray(a.obj.changes) ? a.obj.changes : []) as Record<string, unknown>[])
          .map((c) => ({ box: cleanBox(c.box), beforeBox: cleanBox(c.beforeBox), panel: str(c.panel, 60) || 'Body panel', type: DAMAGE_TYPES.includes(c.type as string) ? (c.type as string) : 'other',
            sizeCm: posInt(c.sizeCm), confidence: round(clamp01(c.confidence)), why: str(c.why, 200) || '' }))
          .filter((c): c is typeof c & { box: Box } => !!c.box).slice(0, MAX_CHANGES);
        const unsure = a.obj.unsure === true;
        fr.haiku = { changes, unsure, issue: str(a.obj.issue, 120), ms: a.usage.ms, cost: a.usage.cost };
        if (a.obj.sameVan === false) return { ...fr, why: 'other vehicle' };
        if (a.obj.comparable === false) return { ...fr, why: 'not comparable' };
        if (!changes.length && !unsure) return fr;
        // Kept for the crops the manager sees, only while this frame has something to show.
        fr.bufs = { now, before };
        // The second look: both whole frames (smaller when there are crops to look at), and a BEFORE and a NOW crop
        // of every marked spot from the full-size photos.
        const whole = changes.length ? 2000 : undefined;
        const [b1, n1] = whole ? await Promise.all([fit(before, whole), fit(now, whole)]) : imgs;
        const crops = await Promise.all(changes.map(async (c) => {
          const [bc, nc] = await Promise.all([refCrop(before, c.beforeBox || grow(c.box, 1.6)), refCrop(now, c.box)]);
          return Promise.all([fit(bc, 1600), fit(nc, 1600)]);
        }));
        const parts: Part[] = [{ label: 'Image 1 (BEFORE, whole frame)', image: b1 }, { label: 'Image 2 (NOW, whole frame)', image: n1 }];
        crops.forEach(([bc, nc], k) => parts.push({ label: `Image ${3 + k * 2} (spot ${k + 1}, BEFORE)`, image: bc }, { label: `Image ${4 + k * 2} (spot ${k + 1}, NOW)`, image: nc }));
        const b = await ask<Record<string, unknown>>(key, 'complex', parts, confirmPrompt(van, w.cls, p.label, ref.at, nowAt, changes), confirmSchema, 2500);
        fr.usage2 = b.usage;
        fr.opus = { decisions: Array.isArray(b.obj.decisions) ? b.obj.decisions : [], more: Array.isArray(b.obj.more) ? b.obj.more : [], ms: b.usage.ms, cost: b.usage.cost };
        fr.found = foundIn(i, p.label, ref, changes, b.obj);
        if (!fr.found.length) delete fr.bufs;
        return fr;
      } catch (e) {
        logger.warn('A frame wasn\'t compared', { orgId, walkId, label: p.label, message: String((e as Error)?.message || e) });
        return fr.haiku ? { ...fr, failedAt: 'second' } : { ...fr, why: 'failed', failedAt: 'first' };
      }
    });

    let haiku = noUsage(), opus = noUsage();
    for (const r of runs) {
      if (r.usage1) haiku = addUsage(haiku, r.usage1);
      if (r.usage2) opus = addUsage(opus, r.usage2);
    }
    // A frame whose second look failed still goes to the manager: its marked spots, unclear.
    for (const r of runs) {
      if (r.failedAt !== 'second' || !r.haiku || !r.ref) continue;
      r.found = (r.haiku.changes as { box: Box; beforeBox: Box | null; panel: string; type: string }[])
        .map((c) => ({ frame: photos.findIndex((p) => p.n === r.n), label: r.label, box: c.box, beforeBox: c.beforeBox, panel: c.panel, type: c.type, sizeCm: null,
          severity: null, verdict: 'unclear' as const, confidence: 0, reason: '', ref: r.ref! }));
    }
    const notCompared = runs.filter((r) => r.why).map((r) => ({ label: r.label, why: r.why! }));
    const compared = runs.length - notCompared.length;
    const spots = pickSpots(runs.flatMap((r) => r.found));
    const refAt = spots.length ? Math.min(...spots.map((s) => s.ref.at)) : Math.min(...runs.filter((r) => r.ref && !r.why).map((r) => r.ref!.at), Infinity);
    // What the app creator's log keeps of each frame (no photos, no usage per frame: the totals are kept).
    const log = runs.map((r) => ({ n: r.n, label: r.label, ref: r.ref, why: r.why, haiku: r.haiku, opus: r.opus, found: r.found.length, failedAt: r.failedAt || null }));
    if (!compared && runs.every((r) => r.why === 'failed' || r.why === 'first')) {
      return finish({ ...base, status: 'failed', compared: 0, notCompared, refAt: null }, { frames: log, haiku, opus });
    }

    let checkId: string | null = null;
    // A pick-up or drop-off: whoever took the photos takes close-ups of the spots first (CLOSEUP_MS).
    const kind = await handoverKind(wref, w);
    const closeups = !!kind && !!w.createdBy;
    if (spots.length) {
      checkId = cmpCheckId(walkId);
      const kref = org.collection('checks').doc(checkId);
      const bufOf = (s: Found) => runs.find((r) => r.n === photos[s.frame]?.n)?.bufs;
      const out = await pool(spots, 4, async (s, j) => {
        const bufs = bufOf(s);
        const [refPath, beforePath] = bufs ? await Promise.all([
          save(`orgs/${orgId}/checks/${checkId}/ref${j + 1}.jpg`, await refCrop(bufs.now, s.box)),
          save(`orgs/${orgId}/checks/${checkId}/before${j + 1}.jpg`, await refCrop(bufs.before, s.beforeBox || grow(s.box, 1.6))),
        ]) : [null, null];
        return {
          photo: s.frame, photoLabel: s.label, box: s.box, panel: s.panel, type: s.type, sizeCm: s.sizeCm, conf: s.confidence, mightBe: null, closeup: '',
          refPath, closeups: [], feedback: null, markPath: null, beforePath, beforeWalkId: s.ref.walkId, beforeAt: s.ref.at,
          cmp: { verdict: s.verdict, confidence: s.confidence, reason: s.reason, severity: s.severity },
          // With close-ups to come the spot has no verdict yet (the close-ups give it); otherwise the comparison's.
          verdict: closeups ? null : { verdict: s.verdict, type: s.verdict === 'damage' ? s.type : null, sizeCm: s.sizeCm, severity: s.severity, confidence: s.confidence, reason: s.reason, closeupBox: null },
        };
      });
      const createdAt = Date.now();
      const b = db().batch();
      b.set(kref, {
        // Who ran it: nobody (the app compares by itself); whose photos: walkBy, by account id only (names.ts).
        vehicleId: w.vehicleId, vehicleName: w.vehicleName, cls: w.cls, walkId, createdAt, createdBy: null, auto: 'compare',
        walkBy: w.createdBy || null, walkKind: kind || 'walkaround',
        refWalkIds: [...new Set(spots.map((s) => s.ref.walkId))], refAt,
        stationId: w.stationId || null, status: closeups ? 'checking' : 'submitted', submittedAt: closeups ? null : createdAt, review: null,
        closeupBy: closeups ? createdAt + CLOSEUP_MS : null,
        tier: 'complex', model: MODELS.complex.id, photos: compared, spots: out, notVisible: [], notCompared, missedNote: '',
      });
      b.set(usageRef(orgId, checkId), {
        checkId, stationId: w.stationId || null, createdAt, tier: 'complex', model: MODELS.complex.id, auto: 'compare',
        pass1: haiku, pass2: opus, serverMs: Date.now() - t0, prepMs: null, spotMs: {},
      });
      // The clock for the close-ups (sendDueCloseups looks here every 10 minutes).
      if (closeups) b.set(db().doc(`closeupDue/${orgId}__${checkId}`), { orgId, checkId, at: createdAt + CLOSEUP_MS });
      await b.commit();
    }
    const found = spots.filter((s) => s.verdict === 'damage').length;
    const sum: CmpSummary = { ...base, status: 'done', compared, notCompared, found, unsure: spots.length - found, checkId, refAt: Number.isFinite(refAt) ? refAt : null };
    await finish(sum, { frames: log, haiku, opus, cost: round(haiku.cost + opus.cost), checkId });
    if (closeups) {
      // The driver first: nothing new, or close-ups to take. The managers hear when the check reaches them.
      if (checkId || compared) await tellDriver(orgId, w.createdBy, van, kind, checkId ? { found: spots.length, checkId } : 'none', walkId);
    } else if (found && checkId) await tellDamage(orgId, w, van, checkId, found).catch((e) => logger.warn('Damage notification not sent', e as Error));
    return sum;
  } catch (e) {
    logger.error('Comparison failed', { orgId, walkId, message: String((e as Error)?.message || e) });
    await finish({ status: 'failed', at: Date.now(), frames: photos.length, compared: 0, notCompared: [], found: 0, unsure: 0, checkId: null, refAt: null },
      { error: String((e as Error)?.message || e).slice(0, 300) }).catch(() => {});
    return null;
  }
}

/** New damage found: the station's fleet managers hear about it (the owners where it has none), not whoever took the photos. */
async function tellDamage(orgId: string, w: CmpWalk, van: string, checkId: string, n: number) {
  const kind = ((await db().doc(`orgs/${orgId}/walkarounds/${w.id}`).get()).data() as CmpWalk | undefined)?.handover?.kind;
  const people = await bossesOf(orgId, w.stationId || null, 'fuel', w.createdBy || '');
  await tell(people, (lang) => ({
    title: tr(lang, 'Possible new damage: {van}', { van }),
    body: kind === 'dropoff' ? trp(lang, n, 'The drop-off photos show {n} possible new damage. Review it.', 'The drop-off photos show {n} possible new damages. Review them.')
      : kind === 'pickup' ? trp(lang, n, 'The pick-up photos show {n} possible new damage. Review it.', 'The pick-up photos show {n} possible new damages. Review them.')
        : trp(lang, n, 'A walk-around shows {n} possible new damage. Review it.', 'A walk-around shows {n} possible new damages. Review them.'),
    url: `/check/${checkId}`, tag: `check-${checkId}`,
  }));
}

/** Runs by itself once a walk-around is saved. */
export const compareOnWalk = onDocumentCreated({
  document: 'orgs/{orgId}/walkarounds/{walkId}', secrets: [ANTHROPIC_API_KEY, WEBPUSH_KEYS], timeoutSeconds: 540, memory: '2GiB', cpu: 1, concurrency: 4, maxInstances: 20,
}, async (e) => {
  await runCompare(e.params.orgId, e.params.walkId);
});

/**
 * Owners and the station's fleet managers run the comparison of a walk-around again when it failed, or for one taken
 * before comparisons started. The app creator too (any company).
 */
export const compareWalk = onCallOnce('compareWalk', { ...opts(540), secrets: [ANTHROPIC_API_KEY, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const walkId = String(req.data?.walkId || '');
  if (!ID.test(walkId)) throw fail('invalid-argument', 'Unknown walk-around.');
  const org = db().doc(`orgs/${who.orgId}`);
  const [oSnap, wSnap, cSnap] = await Promise.all([org.get(), org.collection('walkarounds').doc(walkId).get(), org.collection('compares').doc(walkId).get()]);
  const w = wSnap.data() as CmpWalk | undefined;
  if (!w) throw fail('not-found', 'This walk-around was deleted.');
  needStation(who, w.stationId);
  if (!compareOn(oSnap.data())) throw fail('failed-precondition', 'Automatic damage comparison is off for this company.');
  if (w.source !== 'camera') throw fail('failed-precondition', 'Only walk-arounds taken with the camera are compared.');
  if (w.mediaDeletedAt) throw fail('failed-precondition', 'These photos or this video were deleted already.');
  const cx = cSnap.data() as { status?: CmpStatus; startedAt?: number } | undefined;
  const stuck = cx?.status === 'failed' || (cx?.status === 'running' && Date.now() - Number(cx.startedAt || 0) > CMP_STALE_MS);
  if (cSnap.exists && !stuck) throw fail('failed-precondition', 'This walk-around was compared already.');
  const sum = await runCompare(who.orgId, walkId, { again: true });
  if (!sum) throw fail('failed-precondition', 'This walk-around was compared already.');
  return { cmp: sum };
});

/* ---------- 5. setupStations: moves a company made before stations existed onto stations ---------- */
export const setupStations = onCallOnce('setupStations', { timeoutSeconds: 120 }, async (req) => {
  const who = await guard(req);
  if (who.role !== 'owner') throw fail('permission-denied', 'Only the fleet owner can do this.');
  const org = db().doc(`orgs/${who.orgId}`);
  const o = await org.get();
  if (!o.exists) throw fail('not-found', 'Unknown company.');
  if (o.data()?.stationsReady) return { done: false };
  const stations = await org.collection('stations').orderBy('createdAt').limit(1).get();
  let mainId: string;
  if (stations.empty) {
    const ref = org.collection('stations').doc();
    await ref.set({ name: 'Main station', code: '', createdAt: Date.now() });
    mainId = ref.id;
  } else mainId = stations.docs[0].id;

  let writer = db().batch(), n = 0;
  const put = async (ref: FirebaseFirestore.DocumentReference, data: Record<string, unknown>) => {
    writer.update(ref, data);
    if (++n % 400 === 0) { await writer.commit(); writer = db().batch(); }
  };
  for (const c of ['vehicles', 'walkarounds', 'checks', 'scans']) {
    const all = await org.collection(c).get();
    for (const d of all.docs) {
      const x = d.data();
      const patch: Record<string, unknown> = {};
      if (!x.stationId) patch.stationId = mainId;
      if (c === 'checks' && !x.status) { patch.status = 'submitted'; patch.review = null; }
      if (Object.keys(patch).length) await put(d.ref, patch);
    }
  }
  const members = await org.collection('members').get();
  for (const d of members.docs) {
    const x = d.data();
    if (x.role === 'admin') await put(d.ref, { role: 'owner', stationIds: [] });
    else if (!Array.isArray(x.stationIds) || !x.stationIds.length) await put(d.ref, { stationIds: [mainId] });
  }
  // Invite codes from before stations carry no role or station and can't be used any more.
  const old = await db().collection('invites').where('orgId', '==', who.orgId).get();
  for (const d of old.docs) if (!d.data().role) writer.delete(d.ref);
  writer.update(org, { stationsReady: true, inviteCode: FieldValue.delete() });
  await writer.commit();
  return { done: true, stationId: mainId };
});

/* ---------- 6. Invite links: one person, one use, valid for 24 hours ---------- */
const INVITE_HOURS = 24;
const inviteToken = () => randomBytes(18).toString('base64url'); // 24 characters, not guessable

/** Makes 1 to 20 invite links for one role at one station. */
export const createInvite = onCallOnce('createInvite', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  const role = req.data?.role === 'manager' ? 'manager' : req.data?.role === 'driver' ? 'driver' : null;
  const stationId = String(req.data?.stationId || '');
  const count = Math.max(1, Math.min(20, Math.round(Number(req.data?.count) || 1)));
  if (!role || !ID.test(stationId)) throw fail('invalid-argument', 'Pick a role and a station.');
  // Owners invite fleet managers and drivers; managers invite drivers to their own station.
  if (role === 'manager' && who.role !== 'owner') throw fail('permission-denied', 'Only the fleet owner can invite fleet managers.');
  needStaff(who);
  needStation(who, stationId, N_('You can only invite drivers to your own station.'));
  const [org, station] = await Promise.all([db().doc(`orgs/${who.orgId}`).get(), db().doc(`orgs/${who.orgId}/stations/${stationId}`).get()]);
  if (!org.exists || !station.exists) throw fail('not-found', 'Unknown station.');
  const now = Date.now();
  const batch = db().batch();
  const invites = Array.from({ length: count }, () => {
    const token = inviteToken();
    const invite = {
      token, orgId: who.orgId, orgName: String(org.data()?.name || ''), role, stationId, stationName: String(station.data()?.name || ''),
      createdBy: who.uid, createdByName: who.name, createdAt: now, expiresAt: now + INVITE_HOURS * 3600_000,
      usedBy: null, usedByName: null, usedAt: null,
    };
    batch.create(db().doc(`invites/${token}`), invite);
    return invite;
  });
  await batch.commit();
  return { invites };
});

/** What an invite link is for, shown before signing in. Needs no account: the link itself is the secret. */
export const peekInvite = onCall({ timeoutSeconds: 15 }, async (req) => {
  const token = String(req.data?.token || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return { status: 'missing' };
  const snap = await db().doc(`invites/${token}`).get();
  if (!snap.exists) return peekCompanyLink(token, req.auth?.uid || null);
  const i = snap.data() as { orgName: string; role: string; stationName: string; createdByName?: string; expiresAt: number; usedBy: string | null };
  const status = i.usedBy ? (i.usedBy === req.auth?.uid ? 'mine' : 'used') : Date.now() > i.expiresAt ? 'expired' : 'ok';
  return { status, orgName: i.orgName, role: i.role, stationName: i.stationName, invitedBy: i.createdByName || '', expiresAt: i.expiresAt };
});

const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');
/** The longest first or last name (src/lib/vans.ts has the same): a longer one is refused with a message, never cut
 * without a word (blind test, 26 Nov 2026, cause 4.3). */
const NAME_MAX = 40;
function personNames(d: Record<string, unknown>) {
  const firstName = clean(d.firstName, 1000), lastName = clean(d.lastName, 1000);
  if (firstName.length > NAME_MAX || lastName.length > NAME_MAX) throw fail('invalid-argument', 'A first or last name can have at most {n} characters.', { n: NAME_MAX });
  return { firstName, lastName };
}

/** Uses an invite link: the signed-in person joins with the link's role and station, with their details. */
export const acceptInvite = onCallOnce('acceptInvite', { timeoutSeconds: 30 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in or create an account first.');
  const token = String(req.data?.token || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw fail('invalid-argument', 'This invite link isn\'t complete. Ask for a new one.');
  const email = String(req.auth?.token?.email || '');
  const d = (req.data?.details || {}) as Record<string, unknown>;
  const { firstName, lastName } = personNames(d);
  const phone = clean(d.phone, 30), transporterId = clean(d.transporterId, 20).toUpperCase();
  const name = [firstName, lastName].filter(Boolean).join(' ') || String(req.auth?.token?.name || email.split('@')[0] || 'New member');
  if (!firstName || !lastName) throw fail('invalid-argument', 'Enter your first and last name.');
  if (phone && !/^[+0-9 ()/-]{6,30}$/.test(phone)) throw fail('invalid-argument', 'That phone number doesn\'t look right.');
  const iref = db().doc(`invites/${token}`);
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(iref);
    if (!snap.exists) throw fail('not-found', 'This invite link doesn\'t exist or was cancelled. Ask for a new one.');
    const i = snap.data() as { orgId: string; orgName: string; role: string; stationId: string | null; stationName: string; expiresAt: number; usedBy: string | null };
    if (i.usedBy === uid) return { orgId: i.orgId, orgName: i.orgName, role: i.role, stationName: i.stationName, already: true };
    if (i.usedBy) throw fail('failed-precondition', 'This invite link was already used. Each link works for one person; ask for a new one.');
    if (Date.now() > i.expiresAt) throw fail('deadline-exceeded', 'This invite link has expired. Links work for 24 hours; ask for a new one.');
    const mref = db().doc(`orgs/${i.orgId}/members/${uid}`);
    const m = await tx.get(mref);
    if (m.exists) throw fail('already-exists', 'You\'re already in {company}. Ask the fleet owner to change your role or station.', { company: i.orgName });
    tx.create(mref, { role: i.role, stationIds: i.role === 'owner' || !i.stationId ? [] : [i.stationId], email, name, firstName, lastName, phone, transporterId, joinedAt: Date.now(), invite: token });
    tx.update(iref, { usedBy: uid, usedByName: name, usedAt: Date.now() });
    tx.set(db().doc(`users/${uid}`), { orgIds: FieldValue.arrayUnion(i.orgId), orgId: i.orgId, email, name, firstName, lastName, phone }, { merge: true });
    return { orgId: i.orgId, orgName: i.orgName, role: i.role, stationName: i.stationName, already: false };
  });
  await getAuth().updateUser(uid, { displayName: name }).catch(() => {});
  return out;
});

/* ---------- 6a. The company's driver link: one link for all drivers, then a fleet manager or owner approves ---------- */
// Product owner, 2026-11-05: each company has one link its drivers sign up with; they pick their station and an
// owner or a fleet manager of that station approves them. Until then they're not members and see nothing. Owners
// and fleet managers make a new link (the old one stops working; product owner, 2026-11-26). One-time 24-hour links
// stay for fleet managers.
//   companyLinks/{token}             server only: which company the link is for, and whether it still works
//   orgs/{org}/links/drivers         the current link, for owners and managers to share
//   orgs/{org}/joinRequests/{uid}    one request per person: owners and the station's managers, and the person
//   users/{uid}.pendingJoin          what the person waits for (shown on their "Your company" screen)
//   users/{uid}.joinDecided          a request that ended without them joining (rejected or expired), so the app can
//                                    say so when they open it, and when they can ask again (fix plan 6.7)
const REQUEST_DAYS = 14;
const REQUEST_AGAIN_HOURS = 24;
const MAX_PENDING = 200;
/** A request that ends without the person joining keeps only their name: contact details go. */
const NO_CONTACT = { phone: '', email: '', transporterId: '' };
type JoinStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'expired';
interface JoinRequest {
  uid: string; email: string; name: string; firstName: string; lastName: string; phone: string; transporterId: string;
  stationId: string; stationName: string; link: string; createdAt: number; expiresAt: number; status: JoinStatus;
  sameTransporterId: string | null; decidedBy: string | null; decidedByName: string | null; decidedAt: number | null;
  /** The welcome email (joinmail.ts): when it was tried for this request, and whether the mail server took it. */
  welcomeAt?: number; welcomed?: boolean;
}

// Every company has its driver link from the start (links.ts): owners and fleet managers see it, and both make a new
// one (product owner, 2026-11-26; blind test, cause 2b). The old one stops at once, for every station, and the
// company's other owners and managers are told who made the new one.
export const driverLink = onCallOnce('driverLink', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const reset = req.data?.reset === true;
  const r = await db().runTransaction((tx) => driverLinkIn(tx, who.orgId, { uid: who.uid, name: who.name }, reset));
  if (reset && r.old) await tellNewLink(who).catch((e) => logger.warn('The new driver link wasn\'t announced', e as Error));
  return r.link;
});
async function tellNewLink(who: Who) {
  const org = db().doc(`orgs/${who.orgId}`);
  const [o, staff] = await Promise.all([org.get(), org.collection('members').where('role', 'in', ['owner', 'admin', 'manager']).get()]);
  const company = String(o.data()?.name || '');
  return Promise.all(staff.docs.filter((d) => d.id !== who.uid).map((d) => notify(d.id, (lang) => ({
    title: tr(lang, 'New driver link for {company}', { company }),
    body: tr(lang, '{name} made a new driver link. The old one no longer works, at any station: share the new one from People.', { name: who.name }),
    url: '/people', tag: `driverlink-${who.orgId}`,
  })).catch(() => 0)));
}
/** A new company gets its driver link right away (also companies not made by createCompany: demo, older apps). */
export const driverLinkOnNewCompany = onDocumentCreated({ document: 'orgs/{orgId}', timeoutSeconds: 30, memory: '256MiB' }, async (e) => {
  const o = e.data?.data();
  if (!o) return;
  const by = String(o.createdBy || '');
  const m = by && ID.test(by) ? (await db().doc(`orgs/${e.params.orgId}/members/${by}`).get()).data() : undefined;
  await ensureDriverLink(e.params.orgId, { uid: by, name: String(m?.name || '') });
});

/** What a company's driver link is for: the company and its stations, and where this person stands with it. */
async function peekCompanyLink(token: string, uid: string | null) {
  const l = await db().doc(`companyLinks/${token}`).get();
  if (!l.exists) return { status: 'missing' };
  const link = l.data() as { orgId: string; active: boolean };
  const org = await db().doc(`orgs/${link.orgId}`).get();
  if (!org.exists) return { status: 'missing' };
  const orgName = String(org.data()?.name || '');
  if (!link.active) return { status: 'replaced', kind: 'company', orgName };
  const stations = (await db().collection(`orgs/${link.orgId}/stations`).orderBy('createdAt').get()).docs
    .map((d) => ({ id: d.id, name: String(d.data().name || ''), code: String(d.data().code || '') }));
  if (uid) {
    const [m, r] = await Promise.all([db().doc(`orgs/${link.orgId}/members/${uid}`).get(), db().doc(`orgs/${link.orgId}/joinRequests/${uid}`).get()]);
    if (m.exists) return { status: 'member', kind: 'company', orgId: link.orgId, orgName, stations };
    const jr = r.exists ? (r.data() as JoinRequest) : null;
    if (jr?.status === 'pending' && jr.expiresAt > Date.now()) {
      return { status: 'pending', kind: 'company', orgId: link.orgId, orgName, stations, stationName: jr.stationName, requestedAt: jr.createdAt };
    }
  }
  return { status: 'ok', kind: 'company', orgId: link.orgId, orgName, stations };
}

/** Requests nobody decided in REQUEST_DAYS: marked expired, contact details removed, the person's waiting note cleared. */
export async function expireJoinRequests(now = Date.now()) {
  const old = await db().collectionGroup('joinRequests').where('status', '==', 'pending').where('expiresAt', '<', now).limit(300).get();
  for (const d of old.docs) {
    const uid = (d.data() as JoinRequest).uid;
    const orgId = d.ref.parent.parent!.id;
    await db().runTransaction(async (tx) => {
      const u = await tx.get(db().doc(`users/${uid}`));
      tx.update(d.ref, { status: 'expired', decidedAt: now, ...NO_CONTACT });
      const pj = u.data()?.pendingJoin;
      if (u.exists && pj?.orgId === orgId) tx.update(u.ref, { pendingJoin: FieldValue.delete(), joinDecided: { orgId, orgName: String(pj.orgName || ''), status: 'expired', at: now, againAt: now } });
    }).catch((e) => logger.warn('Join request not expired', e as Error));
  }
  return old.size;
}

/** Bosses of a station: its fleet managers and the company's owners (not the person themselves). */
async function staffOf(orgId: string, stationId: string, not: string) {
  const all = (await db().collection(`orgs/${orgId}/members`).get()).docs;
  return all.filter((d) => d.id !== not && (['owner', 'admin'].includes(d.data().role) || (d.data().role === 'manager' && (d.data().stationIds || []).includes(stationId))))
    .map((d) => ({ uid: d.id }));
}

/** A driver signs up with the company's link: picks a station and waits for an owner or that station's manager. */
export const requestToJoin = onCallOnce('requestToJoin', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS, SMTP_URL] }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in or create an account first.');
  const token = String(req.data?.token || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw fail('invalid-argument', 'This link isn\'t complete. Ask your fleet manager for the link again.');
  const stationId = String(req.data?.stationId || '');
  if (!ID.test(stationId)) throw fail('invalid-argument', 'Pick your station.');
  const email = String(req.auth?.token?.email || '');
  const d = (req.data?.details || {}) as Record<string, unknown>;
  const { firstName, lastName } = personNames(d);
  const phone = clean(d.phone, 30), transporterId = clean(d.transporterId, 20).toUpperCase();
  if (!firstName || !lastName) throw fail('invalid-argument', 'Enter your first and last name.');
  if (phone && !/^[+0-9 ()/-]{6,30}$/.test(phone)) throw fail('invalid-argument', 'That phone number doesn\'t look right.');
  const name = `${firstName} ${lastName}`;

  const l = await db().doc(`companyLinks/${token}`).get();
  if (!l.exists) throw fail('not-found', 'This link doesn\'t exist. Ask your fleet manager for the link again.');
  const link = l.data() as { orgId: string; active: boolean };
  if (!link.active) throw fail('failed-precondition', 'This link was replaced by a new one. Ask your fleet manager for the new link.');
  const orgId = link.orgId;
  const [org, station] = await Promise.all([db().doc(`orgs/${orgId}`).get(), db().doc(`orgs/${orgId}/stations/${stationId}`).get()]);
  if (!org.exists) throw fail('not-found', 'This link doesn\'t exist. Ask your fleet manager for the link again.');
  if (!station.exists) throw fail('not-found', 'That station doesn\'t exist any more. Pick another one.');
  const orgName = String(org.data()?.name || ''), stationName = String(station.data()?.name || '');
  // Someone with the same Amazon Transporter ID is already in the company: the approver should know.
  let same: string | null = null;
  if (transporterId) {
    const q = await db().collection(`orgs/${orgId}/members`).where('transporterId', '==', transporterId).limit(1).get();
    same = q.empty ? null : String(q.docs[0].data().name || '');
  }
  const pending = await db().collection(`orgs/${orgId}/joinRequests`).where('status', '==', 'pending').count().get();

  const rref = db().doc(`orgs/${orgId}/joinRequests/${uid}`);
  const now = Date.now();
  const out = await db().runTransaction(async (tx) => {
    const [m, r] = await Promise.all([tx.get(db().doc(`orgs/${orgId}/members/${uid}`)), tx.get(rref)]);
    if (m.exists) throw fail('already-exists', 'You\'re already in {company}. Ask the fleet owner to change your role or station.', { company: orgName });
    const was = r.exists ? (r.data() as JoinRequest) : null;
    const open = was?.status === 'pending' && was.expiresAt > now;
    if (was?.status === 'rejected' && now - (was.decidedAt || 0) < REQUEST_AGAIN_HOURS * 3600_000) {
      throw fail('failed-precondition', 'Your request to join {company} wasn\'t approved. You can ask again tomorrow, or talk to your fleet manager.', { company: orgName });
    }
    if (!open && pending.data().count >= MAX_PENDING) throw fail('resource-exhausted', '{company} has too many requests waiting. Ask your fleet manager.', { company: orgName });
    const jr: JoinRequest = {
      uid, email, name, firstName, lastName, phone, transporterId, stationId, stationName, link: token,
      createdAt: open ? was!.createdAt : now, expiresAt: now + REQUEST_DAYS * 86400_000, status: 'pending',
      sameTransporterId: same, decidedBy: null, decidedByName: null, decidedAt: null,
      // Asking again while waiting keeps the welcome already sent: one email per request.
      ...(open && was?.welcomeAt ? { welcomeAt: was.welcomeAt, welcomed: !!was.welcomed } : {}),
    };
    tx.set(rref, jr);
    // signedUpAs: this account came in through a driver link; the app then offers no "Create a company" (product
    // owner, 2026-11-24: a driver was offered it). Server-only in the rules, like pendingJoin.
    tx.set(db().doc(`users/${uid}`), { pendingJoin: { orgId, orgName, stationName, at: now }, joinDecided: FieldValue.delete(), email, name, firstName, lastName, phone, signedUpAs: 'driver' }, { merge: true });
    return { orgId, orgName, stationName, again: open, movedStation: open && was!.stationId !== stationId };
  });
  await getAuth().updateUser(uid, { displayName: name }).catch(() => {});
  // New requests (and a changed station) reach the people who decide; asking again for the same station doesn't.
  if (!out.again || out.movedStation) {
    await tell(await staffOf(orgId, stationId, uid), (lang) => ({
      title: tr(lang, 'New driver: {name}', { name }),
      body: tr(lang, '{name} wants to join {station} as a driver. Approve or reject it under People.', { name, station: stationName }),
      url: '/people', tag: `join-${uid}`,
    })).catch(() => 0);
  }
  // A welcome email for a new request (not for asking again), in the language the sign-up page was in.
  if (!out.again && email) {
    const asked = String(req.data?.lang || '');
    const lang = /^[a-z]{2,3}$/.test(asked) ? asked : await langOf(uid);
    const welcomeAt = Date.now();
    const welcomed = await joinWelcome({ lang, name: firstName, company: orgName, station: stationName, email });
    await rref.update({ welcomeAt, welcomed }).catch((e) => logger.warn('Welcome not recorded', e as Error));
  }
  logger.info('Join request', { orgId, stationId, again: out.again });
  return out;
});

/** Sends the driver's welcome email (joinmail.ts); false when it wasn't sent (no SMTP_URL, or the mail server refused). */
async function joinWelcome(o: { lang: string; name: string; company: string; station: string; email: string }): Promise<boolean> {
  const smtp = (SMTP_URL.value() || '').trim();
  if (!smtp || smtp === 'none') return false;
  const mail = joinMail({ ...o, appUrl: await appUrl() });
  const from = decodeURIComponent((smtp.match(/^smtps?:\/\/([^:@/]+)/) || [])[1] || '') || SIGNUP_TO;
  return nodemailer.createTransport(smtp).sendMail({ from: `Fratius <${from}>`, to: o.email, replyTo: SIGNUP_TO, subject: mail.subject, text: mail.text, html: mail.html })
    .then(() => true, (e) => { logger.error('Driver welcome email not sent', { message: String((e as Error)?.message || e) }); return false; });
}

/** An owner, or a fleet manager of the station, approves or rejects a driver who signed up with the link. */
export const decideJoinRequest = onCallOnce('decideJoinRequest', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const uid = String(req.data?.uid || '');
  if (!ID.test(uid)) throw fail('invalid-argument', 'Unknown request.');
  const approve = req.data?.approve === true;
  const rref = db().doc(`orgs/${who.orgId}/joinRequests/${uid}`);
  const org = await db().doc(`orgs/${who.orgId}`).get();
  const orgName = String(org.data()?.name || '');
  const out = await db().runTransaction(async (tx) => {
    const r = await tx.get(rref);
    if (!r.exists) throw fail('not-found', 'Unknown request.');
    const jr = r.data() as JoinRequest;
    needStation(who, jr.stationId, N_('You can only decide about drivers of your own station.'));
    if (jr.status !== 'pending') throw fail('failed-precondition', 'This request was already decided.');
    if (jr.expiresAt < Date.now()) throw fail('deadline-exceeded', 'This request is older than {n} days. Ask the driver to sign up with the link again.', { n: REQUEST_DAYS });
    const mref = db().doc(`orgs/${who.orgId}/members/${uid}`);
    const [m, st] = await Promise.all([tx.get(mref), tx.get(db().doc(`orgs/${who.orgId}/stations/${jr.stationId}`))]);
    const now = Date.now();
    if (approve) {
      if (!st.exists) throw fail('failed-precondition', 'This station was removed. Reject the request and ask the driver to pick another station.');
      if (!m.exists) {
        tx.create(mref, {
          role: 'driver', stationIds: [jr.stationId], email: jr.email, name: jr.name, firstName: jr.firstName, lastName: jr.lastName,
          phone: jr.phone, transporterId: jr.transporterId, joinedAt: now, approvedBy: who.uid, approvedByName: who.name,
        });
      }
      tx.set(db().doc(`users/${uid}`), { orgIds: FieldValue.arrayUnion(who.orgId), orgId: who.orgId, pendingJoin: FieldValue.delete(), joinDecided: FieldValue.delete() }, { merge: true });
    } else {
      // Kept on the person's profile: opening the app (not the link) tells them, and when they can ask again (it said
      // nothing: blind test, 26 Nov 2026, fix plan 6.7).
      tx.set(db().doc(`users/${uid}`), { pendingJoin: FieldValue.delete(),
        joinDecided: { orgId: who.orgId, orgName, status: 'rejected', at: now, againAt: now + REQUEST_AGAIN_HOURS * 3600_000 } }, { merge: true });
    }
    tx.update(rref, { status: approve ? 'approved' : 'rejected', decidedBy: who.uid, decidedByName: who.name, decidedAt: now, ...(approve ? {} : NO_CONTACT) });
    return { stationName: jr.stationName, name: jr.name };
  });
  await notify(uid, (lang) => (approve
    ? { title: tr(lang, 'You\'re in {company}', { company: orgName }), body: tr(lang, '{name} approved you as a driver at {station}. Open Fratius to start.', { name: who.name, station: out.stationName }), url: '/', tag: `joined-${who.orgId}` }
    : { title: tr(lang, 'Request not approved', {}), body: tr(lang, 'Your request to join {company} wasn\'t approved. Talk to your fleet manager.', { company: orgName }), url: '/', tag: `joined-${who.orgId}` })).catch(() => 0);
  return { ok: true, approved: approve };
});

/** The person takes back their own request (signed up with the wrong company, or by mistake). */
export const withdrawJoinRequest = onCallOnce('withdrawJoinRequest', { timeoutSeconds: 30 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in again, then try again.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const rref = db().doc(`orgs/${orgId}/joinRequests/${uid}`);
  await db().runTransaction(async (tx) => {
    const r = await tx.get(rref);
    if (r.exists && (r.data() as JoinRequest).status === 'pending') tx.update(rref, { status: 'withdrawn', decidedAt: Date.now(), decidedBy: uid, ...NO_CONTACT });
    tx.set(db().doc(`users/${uid}`), { pendingJoin: FieldValue.delete(), joinDecided: FieldValue.delete() }, { merge: true });
  });
  return { ok: true };
});

/* ---------- 6b. A new company: sign-up from the app or from the website's button ---------- */
// The person becomes its fleet owner, with a first station and 30 days free (billing.ts). Written here so the trial
// and the accepted terms can't be set from the app (the rules keep `billing` and `terms` server-only). The app
// creator is told about every new company. Older apps still create companies themselves (allowed by the rules,
// without billing): their trial counts from createdAt.
export const createCompany = onCallOnce('createCompany', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in again, then try again.');
  const company = clean(req.data?.company, 60);
  if (!company) throw fail('invalid-argument', 'Enter your company name.');
  const stationName = clean(req.data?.station, 40) || clean(req.data?.mainStation, 40) || 'Main station';
  const source = req.data?.source === 'website' ? 'website' : 'app';
  const plan = PLAN_IDS.find((p) => p === req.data?.plan) || null;
  if (TERMS_VERSION && req.data?.terms !== TERMS_VERSION) throw fail('failed-precondition', 'Accept the terms and the data processing agreement to create the company.');
  const creator = req.auth?.token?.creator === true;
  const email = String(req.auth?.token?.email || '');
  // Right after sign-up the token may not carry the name yet: the app sends it too.
  const name = clean(req.data?.name, 60) || String(req.auth?.token?.name || email.split('@')[0] || 'Owner');
  if (!creator) {
    const mine = (await db().collection('orgs').where('createdBy', '==', uid).get()).docs.filter((d) => d.data().demo !== true);
    if (mine.length >= MAX_COMPANIES) throw fail('resource-exhausted', 'One account can create up to {n} companies. To add another, write to info@fratius.com.', { n: MAX_COMPANIES });
  }
  const now = Date.now();
  const org = db().collection('orgs').doc();
  // With payments on, the company starts without a card and the web app asks the owner for one next (payments.ts):
  // the trial starts once it's added. With Stripe's test keys only the new sign-up page does this (payments: true), so
  // a test doesn't change sign-up for real companies.
  const mode = (await payConfig(true)).mode;
  const viaStripe = mode === 'live' || (!!mode && req.data?.payments === true);
  const interval: Interval = req.data?.interval === 'year' ? 'year' : 'month';
  const billing: Billing = viaStripe ? { ...newTrial(now, source, plan), status: 'incomplete', via: 'stripe', interval, card: false } : newTrial(now, source, plan);
  const b = db().batch();
  b.create(org, {
    name: company, createdBy: uid, createdAt: now, stationsReady: true, billing,
    ...(TERMS_VERSION ? { terms: { version: TERMS_VERSION, acceptedAt: now, by: uid, byName: name, byEmail: email } } : {}),
  });
  b.create(org.collection('members').doc(uid), { role: 'owner', stationIds: [], email, name, joinedAt: now });
  b.create(org.collection('stations').doc(), { name: stationName, code: '', createdAt: now });
  b.set(db().doc(`users/${uid}`), { orgIds: FieldValue.arrayUnion(org.id), orgId: org.id, email, name }, { merge: true });
  await b.commit();
  await ensureDriverLink(org.id, { uid, name }).catch((e) => logger.warn('Driver link not made with the company', e as Error));
  const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
  const until = new Date(billing.trialEnd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });
  await Promise.all(creators.filter((c) => c !== uid).map((c) => notify(c, {
    title: `New company: ${company}`,
    body: `${name}, ${email} · ${source === 'website' ? 'from the website' : 'in the app'}${plan ? ` · ${plan}` : ''} · ${viaStripe ? 'adding a card' : `free until ${until}`}`,
    url: '/', tag: `org-${org.id}`,
  }).catch(() => 0)));
  logger.info('New company', { orgId: org.id, source, plan, viaStripe });
  return { orgId: org.id, trialEnd: billing.trialEnd, needsCard: viaStripe };
});

/* ---------- 7. Demo company: made-up stations, people, vans and checks to try the app with ---------- */
// Only the app creator opens one (product owner, 2026-11-02: customers start with their real company; demos were
// unproductive). Demos made before stay until their maker removes them or deletes the account.
export const createDemoCompany = onCallOnce('createDemoCompany', { timeoutSeconds: 120, memory: '1GiB' }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in again, then try again.');
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can open a demo company.');
  const email = String(req.auth?.token?.email || '');
  const name = String(req.auth?.token?.name || email.split('@')[0] || 'You');
  return createDemo(uid, name, email, req.data?.fresh === true);
});

export const deleteDemoCompany = onCallOnce('deleteDemoCompany', { timeoutSeconds: 120 }, async (req) => {
  const who = await guard(req, { unpaid: true });
  if (who.role !== 'owner') throw fail('permission-denied', 'Only the owner can remove the demo company.');
  const org = await db().doc(`orgs/${who.orgId}`).get();
  if (!org.exists || org.data()?.demo !== true) throw fail('failed-precondition', 'Only a demo company can be removed this way.');
  await deleteDemo(who.orgId);
  return { ok: true };
});

/* ---------- 8. Vans and drivers: assignments with a permanent history ---------- */
// An assignment links one van to one person from `start` to `end` (null while it lasts). A van has at most one
// open assignment and so does a person. Assignments are written only here and never edited or deleted: the only
// changes are closing an open one and, while it's open, its km from each dashboard photo (vandash.ts). That record
// is the history of every van and every driver.

type EndReason = 'reassigned' | 'ended' | 'dropped off' | 'taken over' | 'switched van' | 'driver removed' | 'driver moved' | 'role changed' | 'van retired' | 'van moved' | 'account deleted';
interface Assignment {
  vehicleId: string; vehicleName: string; plate: string; driverId: string; driverName: string; stationId: string | null;
  start: number; end: number | null; startedBy: string; startedByName: string; endedBy: string | null; endedByName: string | null; endReason: EndReason | null;
  /** The walk-around taken at pick-up and at drop-off (drivers who pick up vans themselves); null when a manager assigned. */
  startWalkId: string | null; endWalkId?: string | null;
  /** Or a video instead of photos (see section 10). */
  startVideoId?: string | null; endVideoId?: string | null;
  /** Given by someone else (a manager or owner): the driver is asked for pick-up photos or a video (section 11). */
  pickupRequested?: boolean;
  /** The km when the driver got the van and the latest while they have it, from dashboard photos (vandash.ts). */
  kmStart?: number | null; kmEnd?: number | null;
}
/** Proof at a handover: the photos of a walk-around, or a video. */
interface Media { walkId: string | null; videoId: string | null }
const NO_MEDIA: Media = { walkId: null, videoId: null };
const closeWith = (who: Who, reason: EndReason, media: Media = NO_MEDIA) =>
  ({ end: Date.now(), endedBy: who.uid, endedByName: who.name, endReason: reason, endWalkId: media.walkId, endVideoId: media.videoId });

/**
 * Gives a van to a driver (or a manager) of its station, or ends its assignment when `driverId` is null. The driver
 * is told on their phone and asked for pick-up photos or a video (section 11).
 */
export const assignVan = onCallOnce('assignVan', { timeoutSeconds: 30, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const vehicleId = String(req.data?.vehicleId || '');
  const driverId = req.data?.driverId ? String(req.data.driverId) : null;
  if (!ID.test(vehicleId) || (driverId && !/^[A-Za-z0-9_-]{1,128}$/.test(driverId))) throw fail('invalid-argument', 'Unknown van or driver.');
  const org = db().doc(`orgs/${who.orgId}`);
  const vref = org.collection('vehicles').doc(vehicleId);
  const aCol = org.collection('assignments');
  let touched = [vehicleId];
  // The app creator trying the app from their one sign-in gives a van to themselves, to have it as a driver
  // afterwards (ROLES.md, "View as"). It's recorded like a van given by someone else: the pick-up proof is asked for.
  const tryOut = !!driverId && driverId === who.uid && who.claim === true;
  const r = await db().runTransaction(async (tx) => {
    touched = [vehicleId];
    const v = await tx.get(vref);
    if (!v.exists) throw fail('not-found', 'This van was removed.');
    const van = v.data() as { name: string; plate?: string; stationId?: string; retired?: boolean; assignedTo?: { assignmentId: string; driverId: string } | null; dash?: VanDash | null };
    needStation(who, van.stationId);
    if (van.retired && driverId) throw fail('failed-precondition', 'This van is retired. Bring it back first.');
    let person: { name: string; role: string; stationIds?: string[] } | null = null;
    let personOpen: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    if (driverId && tryOut) {
      // The app creator, to themselves: a driver of the van's station for this, whatever they are in the company
      // (nothing, or its owner). Then they view the company as a driver of that station and have the van.
      if (!van.stationId) throw fail('failed-precondition', 'This van has no station yet.');
      person = { name: who.name, role: 'driver', stationIds: [van.stationId] };
      personOpen = (await tx.get(aCol.where('driverId', '==', driverId).where('end', '==', null))).docs;
    } else if (driverId) {
      const m = await tx.get(org.collection('members').doc(driverId));
      if (!m.exists) throw fail('not-found', 'This person isn\'t in the company any more.');
      person = m.data() as { name: string; role: string; stationIds?: string[] };
      if (!['driver', 'manager'].includes(person.role)) throw fail('invalid-argument', 'Vans go to drivers or fleet managers.');
      if (!van.stationId || !(person.stationIds || []).includes(van.stationId)) throw fail('failed-precondition', '{name} works at another station. Move the van or the person first.', { name: person.name });
      personOpen = (await tx.get(aCol.where('driverId', '==', driverId).where('end', '==', null))).docs;
    }
    if (driverId && van.assignedTo?.driverId === driverId) return { assignmentId: van.assignedTo.assignmentId, unchanged: true };
    // From a screen that was out of date (offline, or another manager was quicker): when it would end a handover the
    // person didn't see, nothing changes and they are asked, naming who has it now (blind test, cause 3b). "Give it
    // anyway" sends it again with that handover. One that would end nobody's handover just goes through.
    const cur = van.assignedTo;
    if (req.data && 'expect' in req.data && cur && cur.assignmentId !== (req.data.expect ?? null)) {
      const h = await tx.get(org.collection('names').doc(cur.driverId));
      const holder = (h.data() as { name?: string } | undefined)?.name || '';
      const vars = { holder, name: person?.name || '', van: vanName(van), expect: cur.assignmentId };
      // Plain texts, one per case, so each is translated (scripts/i18n.mjs reads fail() with a string).
      if (!holder) throw driverId ? fail('already-exists', 'Another driver has this van now. Give it to {name} anyway?', vars) : fail('already-exists', 'Another driver has this van now. Make it free anyway?', vars);
      throw driverId ? fail('already-exists', '{holder} has this van now. Give it to {name} anyway?', vars) : fail('already-exists', '{holder} has this van now. Make it free anyway?', vars);
    }
    // The driver whose handover this ends (not the one giving it), to tell them.
    const ended = cur && cur.driverId !== who.uid && cur.driverId !== driverId ? cur.driverId : null;
    // Close the van's current assignment and the person's current one (their other van becomes free).
    if (van.assignedTo?.assignmentId) tx.update(aCol.doc(van.assignedTo.assignmentId), closeWith(who, driverId ? 'reassigned' : 'ended'));
    for (const d of personOpen) {
      if (d.id === van.assignedTo?.assignmentId) continue;
      // Their other van: a swap for this one, not "given to someone else" (blind test, cause 5.5).
      tx.update(d.ref, closeWith(who, 'switched van'));
      tx.update(org.collection('vehicles').doc((d.data() as Assignment).vehicleId), { assignedTo: null });
      touched.push((d.data() as Assignment).vehicleId);
    }
    if (!driverId || !person) { tx.update(vref, { assignedTo: null }); return { assignmentId: null as string | null, ended, endedVan: vanName(van) }; }
    const now = Date.now();
    const aref = aCol.doc();
    const kmStart = startKm(van.dash, now);
    const a: Assignment & { createdAt: number } = {
      vehicleId, vehicleName: vanName(van), plate: van.plate || '', driverId, driverName: person.name, stationId: van.stationId || null,
      start: now, end: null, startedBy: who.uid, startedByName: who.name, endedBy: null, endedByName: null, endReason: null, createdAt: now,
      startWalkId: null, endWalkId: null, startVideoId: null, endVideoId: null, pickupRequested: driverId !== who.uid || tryOut, kmStart, kmEnd: null,
    };
    tx.set(aref, a);
    // On the van, which every driver of the station reads: who has it by account id only (names.ts).
    tx.update(vref, { assignedTo: { assignmentId: aref.id, driverId, since: now, kmStart, kmEnd: null } });
    return { assignmentId: aref.id as string | null, vanName: vanName(van), plate: van.plate || '', ended, endedVan: vanName(van) };
  });
  // The driver who had it hears that it isn't theirs any more, and from whom (their manager), never to whom.
  if ('ended' in r && r.ended) {
    const gone = r.ended, van = r.endedVan;
    await notify(gone, (lang) => ({
      title: tr(lang, '{van} isn\'t yours any more', { van }),
      body: driverId ? tr(lang, '{name} gave it to another driver.', { name: who.name }) : tr(lang, '{name} made it free.', { name: who.name }),
      url: '/', tag: `van-${vehicleId}`,
    })).catch(() => 0);
  }
  // The checks due now go with the van to its new driver (section 17).
  if (!('unchanged' in r)) await refreshTodo(org, touched).catch((e) => logger.warn('Checks not worked out', e as Error));
  // Tell the driver on their phone (best effort: the van is theirs either way, and the app shows it too).
  let notified = 0;
  if (driverId && r.assignmentId && !('unchanged' in r) && (driverId !== who.uid || tryOut) && 'vanName' in r) {
    const van = r.vanName;
    notified = await notify(driverId, (lang) => ({
      title: tr(lang, '{van} is yours', { van: r.vanName }),
      body: tr(lang, '{name} gave you {van}. Before you drive, take the pick-up video or photos.', { name: who.name, van }),
      url: `/vehicle/${vehicleId}`, tag: `van-${vehicleId}`,
    })).catch(() => 0);
  }
  return { assignmentId: r.assignmentId, notified };
});

/** Retires a van (or brings it back). Vans are never deleted: their walk-arounds, checks and history stay. */
/**
 * What the screen showed (blind test, 26 Nov 2026, cause 3, the guard): an action that gives out, takes over or ends a
 * handover sends `expect`, the open assignment it saw (or null). Changed since, it's refused, so a screen that's out
 * of date never ends someone else's handover by surprise. tests/permissions.mjs (HANDOVER) lists every such action.
 */
function needSameHandover(data: unknown, now: string | null | undefined) {
  const d = data as Record<string, unknown> | null;
  if (d && 'expect' in d && (now ?? null) !== (d.expect ?? null)) {
    throw fail('failed-precondition', 'Someone changed who has this van since your screen showed it. Look at it again, then try again.');
  }
}

export const retireVan = onCallOnce('retireVan', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needStaff(who);
  const vehicleId = String(req.data?.vehicleId || '');
  const restore = req.data?.restore === true;
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const org = db().doc(`orgs/${who.orgId}`);
  const vref = org.collection('vehicles').doc(vehicleId);
  await db().runTransaction(async (tx) => {
    const v = await tx.get(vref);
    if (!v.exists) throw fail('not-found', 'Unknown van.');
    const van = v.data() as { stationId?: string; assignedTo?: { assignmentId: string } | null };
    needStation(who, van.stationId);
    needSameHandover(req.data, van.assignedTo?.assignmentId);
    if (restore) {
      // Back in use: only while the company has a plan, and with room on it.
      const o = (await tx.get(org)).data();
      if (!who.creator && (await paymentsBlock(o))) throw fail('failed-precondition', BLOCKED_MESSAGE);
      const max = (o?.billing as Partial<Billing> | undefined)?.vans;
      if (max != null && !who.creator && Number(o?.fleetSize || 0) >= max) {
        throw fail('failed-precondition', 'Your plan is for {n} vans and they are all in use. Add 15 more vans, or choose a bigger plan, under Account, then Plan and billing.', { n: max });
      }
      tx.update(vref, { retired: false, retiredAt: null, retiredBy: null });
      return;
    }
    if (van.assignedTo?.assignmentId) tx.update(org.collection('assignments').doc(van.assignedTo.assignmentId), closeWith(who, 'van retired'));
    tx.update(vref, { retired: true, retiredAt: Date.now(), retiredBy: who.name, assignedTo: null });
  });
  return { ok: true };
});

/**
 * Moves a van to another station (owners). A handover open then ends (the driver stays at theirs), and every record of
 * the van goes with it (product owner, 1 Dec 2026; vanmove.ts, ROLES.md "A van moves"), with the move itself in its
 * history (vanMoves). Asked again for the station it's at, it finishes moving records a broken earlier call left.
 */
export const moveVan = onCallOnce('moveVan', { timeoutSeconds: 120 }, async (req) => {
  const who = await guard(req);
  // Who may comes first (the permission table, tests/permissions.mjs), then what was sent.
  if (who.role !== 'owner') throw fail('permission-denied', 'Only the fleet owner moves vans between stations.');
  const vehicleId = String(req.data?.vehicleId || '');
  const stationId = String(req.data?.stationId || '');
  if (!ID.test(vehicleId) || !ID.test(stationId)) throw fail('invalid-argument', 'Unknown van or station.');
  const org = db().doc(`orgs/${who.orgId}`);
  const vref = org.collection('vehicles').doc(vehicleId);
  const moved = await db().runTransaction(async (tx) => {
    const [v, st] = await Promise.all([tx.get(vref), tx.get(org.collection('stations').doc(stationId))]);
    if (!v.exists || !st.exists) throw fail('not-found', 'Unknown van or station.');
    const van = v.data() as { stationId?: string; plate?: string; name?: string; assignedTo?: { assignmentId: string } | null };
    needSameHandover(req.data, van.assignedTo?.assignmentId);
    if (van.stationId === stationId) return null;
    const from = van.stationId ? await tx.get(org.collection('stations').doc(van.stationId)) : null;
    const dref = org.collection('vehicleDetails').doc(vehicleId);
    const details = await tx.get(dref);
    if (van.assignedTo?.assignmentId) tx.update(org.collection('assignments').doc(van.assignedTo.assignmentId), closeWith(who, 'van moved'));
    tx.update(vref, { stationId, assignedTo: null });
    // Its contract, costs and deadlines go with it, so the new station's managers see them (and the old one's don't).
    if (details.exists) tx.update(dref, { stationId });
    // The move, in the van's history: from where, to where, who, when. With the van's station, like its records.
    tx.set(org.collection('vanMoves').doc(), {
      vehicleId, vehicleName: vanName(van), from: van.stationId || null, fromName: String(from?.data()?.name || ''), to: stationId,
      toName: String(st.data()?.name || ''), by: who.uid, byName: who.name, at: Date.now(), stationId,
    });
    return true;
  });
  // Every other record of the van: handovers, damage checks and walk-arounds, tours, refuels, services, and earlier moves.
  const records = await moveVanRecords(org, vehicleId, stationId, () => db().batch());
  return { ok: true, moved: !!moved, records };
});

/** Removes someone from the company. Their van becomes free; their history stays. */
export const removePerson = onCallOnce('removePerson', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needStaff(who);
  const uid = String(req.data?.uid || '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw fail('invalid-argument', 'Unknown person.');
  if (uid === who.uid) throw fail('failed-precondition', 'You can\'t remove yourself here.');
  const org = db().doc(`orgs/${who.orgId}`);
  const mref = org.collection('members').doc(uid);
  await db().runTransaction(async (tx) => {
    const m = await tx.get(mref);
    if (!m.exists) return;
    const p = m.data() as { role: string; stationIds?: string[] };
    // Owners remove anyone; managers remove drivers of their station.
    if (who.role !== 'owner' && !(p.role === 'driver' && (p.stationIds || []).some((s) => who.stationIds.includes(s)))) {
      throw fail('permission-denied', 'Fleet managers can only remove drivers of their station.');
    }
    const open = (await tx.get(org.collection('assignments').where('driverId', '==', uid).where('end', '==', null))).docs;
    needSameHandover(req.data, open[0]?.id);
    for (const d of open) {
      tx.update(d.ref, closeWith(who, 'driver removed'));
      tx.update(org.collection('vehicles').doc((d.data() as Assignment).vehicleId), { assignedTo: null });
    }
    tx.delete(mref);
  });
  return { ok: true };
});

/**
 * The owner changes someone's role or station. Done here, not in the app, so a person who leaves a station
 * also leaves its van: their open assignment ends and the van becomes free. Their history stays.
 */
export const changePerson = onCallOnce('changePerson', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req, { unpaid: true });
  if (who.role !== 'owner') throw fail('permission-denied', 'Only the fleet owner changes roles and stations.');
  const uid = String(req.data?.uid || '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw fail('invalid-argument', 'Unknown person.');
  if (uid === who.uid) throw fail('failed-precondition', 'You can\'t change your own role or station.');
  const role = req.data?.role == null ? null : String(req.data.role);
  const stationId = req.data?.stationId == null ? null : String(req.data.stationId);
  if (role && !['owner', 'manager', 'driver'].includes(role)) throw fail('invalid-argument', 'Unknown role.');
  if (stationId && !ID.test(stationId)) throw fail('invalid-argument', 'Unknown station.');
  if (!role && !stationId) return { ok: true };
  const org = db().doc(`orgs/${who.orgId}`);
  const mref = org.collection('members').doc(uid);
  await db().runTransaction(async (tx) => {
    const m = await tx.get(mref);
    if (!m.exists) throw fail('not-found', 'This person isn\'t in the company any more.');
    if (stationId && !(await tx.get(org.collection('stations').doc(stationId))).exists) throw fail('not-found', 'Unknown station.');
    const p = m.data() as { role: string; stationIds?: string[] };
    const nextRole = role || (p.role === 'admin' ? 'owner' : p.role);
    const nextStations = stationId ? [stationId] : p.stationIds || [];
    const open = (await tx.get(org.collection('assignments').where('driverId', '==', uid).where('end', '==', null))).docs;
    needSameHandover(req.data, open[0]?.id);
    // Their driver record goes with them, so the new station's managers keep it (and the old one's don't see it).
    const rref = org.collection('driverRecords').doc(uid);
    const rec = await tx.get(rref);
    if (rec.exists && nextStations[0] && rec.data()?.stationId !== nextStations[0]) tx.update(rref, { stationId: nextStations[0] });
    for (const d of open) {
      const a = d.data() as Assignment;
      const reason: EndReason | null = nextRole === 'owner' ? 'role changed' : !a.stationId || !nextStations.includes(a.stationId) ? 'driver moved' : null;
      if (!reason) continue;
      tx.update(d.ref, closeWith(who, reason));
      tx.update(org.collection('vehicles').doc(a.vehicleId), { assignedTo: null });
    }
    tx.update(mref, { role: nextRole, stationIds: nextStations });
  });
  return { ok: true };
});

/* ---------- 9. Drivers pick up and drop off vans themselves, where the station allows it ---------- */
// Some DSPs assign vans in Amazon's tools and just tell drivers to pick one up. Owners (any station) and fleet
// managers (their station) can let drivers record that themselves. Off by default. Every pick-up and drop-off is
// an ordinary assignment, so it lands in the same permanent history (startedBy is the driver).

export const setSelfAssign = onCallOnce('setSelfAssign', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const stationId = String(req.data?.stationId || '');
  if (!ID.test(stationId)) throw fail('invalid-argument', 'Unknown station.');
  needStation(who, stationId, N_('Fleet managers can only change this for their station.'));
  const ref = db().doc(`orgs/${who.orgId}/stations/${stationId}`);
  if (!(await ref.get()).exists) throw fail('not-found', 'Unknown station.');
  await ref.update({ selfAssign: req.data?.on === true, selfAssignBy: who.name, selfAssignAt: Date.now() });
  return { ok: true };
});

/** Reads the van and checks this person may pick it up or drop it off at its station right now. */
async function selfService(tx: FirebaseFirestore.Transaction, who: Who, vehicleId: string) {
  if (!['driver', 'manager'].includes(who.role)) throw fail('permission-denied', 'Only drivers and fleet managers pick up vans.');
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const org = db().doc(`orgs/${who.orgId}`);
  const vref = org.collection('vehicles').doc(vehicleId);
  const v = await tx.get(vref);
  if (!v.exists) throw fail('not-found', 'Unknown van.');
  const van = v.data() as { name: string; plate?: string; stationId?: string; retired?: boolean; assignedTo?: { assignmentId: string; driverId: string } | null; dash?: VanDash | null };
  needStation(who, van.stationId);
  const st = await tx.get(org.collection('stations').doc(van.stationId!));
  if (st.data()?.selfAssign !== true) throw fail('failed-precondition', 'At this station your fleet manager gives out the vans. Ask them, or ask them to let drivers pick up vans themselves.');
  return { org, vref, van };
}

/** Photos chosen from the phone instead of taken: only in a demo company while the app creator has test photos on (ROLES.md). */
async function needTestPhotos(orgId: string) {
  const o = (await db().doc(`orgs/${orgId}`).get()).data();
  if (o?.demo !== true || o.testPhotos !== true) throw fail('failed-precondition', 'Chosen photos only work in the demo company while "Test photos" is on.');
}

// A pick-up or drop-off needs a full walk-around of that van, taken with the camera by this person just now:
// every photo of the van's frame set, none skipped, uploaded in the last two hours, used for one handover only.
const HANDOVER_MAX_AGE = 2 * 3600_000;
interface WalkDoc { vehicleId: string; createdBy: string | null; source: string; frames: number; taken: number; skipped: number; photos: { path?: string; takenAt?: number }[]; handover?: unknown; chosen?: boolean }
async function checkHandoverPhotos(who: Who, vehicleId: string, walkId: string) {
  if (!ID.test(walkId)) throw fail('invalid-argument', 'Take the photos of the van first.');
  const w = await db().doc(`orgs/${who.orgId}/walkarounds/${walkId}`).get();
  const d = w.data() as WalkDoc | undefined;
  if (!d || d.vehicleId !== vehicleId || d.createdBy !== who.uid) throw fail('failed-precondition', 'These photos aren\'t yours or aren\'t of this van.');
  if (d.handover) throw fail('failed-precondition', 'These photos were already used. Take new ones.');
  if (d.chosen) await needTestPhotos(who.orgId);
  if (d.source !== 'camera' || d.skipped > 0 || d.frames < 1 || d.taken < d.frames || (d.photos || []).length < d.frames) {
    throw fail('failed-precondition', 'Every photo of the walk-around is needed, taken with the camera. Take the missing ones.');
  }
  const prefix = `orgs/${who.orgId}/walkarounds/${walkId}/`;
  const files = await Promise.all(d.photos.map(async (p) => {
    if (!p.path || !p.path.startsWith(prefix)) return null;
    try { const [m] = await bucket().file(p.path).getMetadata(); return m; } catch { return null; }
  }));
  // Uploaded in the last two hours, and taken in the last two hours too: photos can wait on the phone without a
  // connection (src/lib/outbox.ts), but a handover's proof shows the van as it is now. Some clock difference allowed.
  if (files.some((m) => !m || Date.now() - new Date(String(m.timeCreated)).getTime() > HANDOVER_MAX_AGE)
    || d.photos.some((p) => typeof p.takenAt !== 'number' || Date.now() - p.takenAt > HANDOVER_MAX_AGE + 10 * 60_000)) {
    throw fail('failed-precondition', 'Some photos didn\'t finish uploading or are more than two hours old. Take them again.');
  }
}
/** In the transaction: the walk-around is still unused; mark it as this handover's photos. */
async function useHandoverPhotos(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, walkId: string) {
  const ref = org.collection('walkarounds').doc(walkId);
  const w = await tx.get(ref);
  if ((w.data() as WalkDoc | undefined)?.handover) throw fail('failed-precondition', 'These photos were already used. Take new ones.');
  return ref;
}

/**
 * A repeat of a handover step that already went through: the phone sent it, the answer got lost on the way (no
 * connection), and its outbox tried again (src/lib/outbox.ts). The same photos or video, by the same person, for the
 * same van and the same thing: answered as done (with the handover's id) instead of "already used".
 */
async function alreadyDone(who: Who, data: { walkId?: unknown; videoId?: unknown } | undefined, kind: 'pickup' | 'dropoff' | 'walkaround', vehicleId: string,
  o: { assignmentId?: string; direct?: boolean } = {}): Promise<string | null> {
  const org = db().doc(`orgs/${who.orgId}`);
  const videoId = data?.videoId ? String(data.videoId) : '';
  const walkId = videoId ? '' : String(data?.walkId || '');
  let found: string | null = null;
  if (videoId) {
    if (!ID.test(videoId)) return null;
    const v = (await org.collection('videos').doc(videoId).get()).data() as { by?: string; kind?: string; vehicleId?: string; assignmentId?: string | null } | undefined;
    const same = !!v && v.by === who.uid && v.kind === kind && v.vehicleId === vehicleId && (!o.assignmentId || v.assignmentId === o.assignmentId);
    if (!same) return null;
    found = v!.assignmentId || null;
    if (kind === 'walkaround') return videoId;
  } else {
    if (!ID.test(walkId) || kind === 'walkaround') return null;
    const w = (await org.collection('walkarounds').doc(walkId).get()).data() as (WalkDoc & { handover?: { kind?: string; assignmentId?: string } }) | undefined;
    const h = w?.handover;
    const same = !!w && w.createdBy === who.uid && w.vehicleId === vehicleId && h?.kind === kind && !!h.assignmentId && (!o.assignmentId || h.assignmentId === o.assignmentId);
    if (!same) return null;
    found = h!.assignmentId!;
  }
  if (!found) return null;
  // A pick-up or drop-off done with this proof (not proof added to a handover afterwards).
  if (o.direct) {
    const a = (await org.collection('assignments').doc(found).get()).data() as Assignment | undefined;
    const proof = kind === 'pickup' ? (videoId ? a?.startVideoId : a?.startWalkId) : (videoId ? a?.endVideoId : a?.endWalkId);
    if (!a || a.driverId !== who.uid || proof !== (videoId || walkId)) return null;
  }
  return found;
}

/**
 * Runs a handover step that may be a repeat. Already done: answered as done. Failing because the same step went
 * through meanwhile (a repeat that overlapped the first call, which was still running): answered as done too.
 */
async function orDone<T>(again: () => Promise<T | null>, run: () => Promise<T>): Promise<T> {
  const done = await again();
  if (done) return done;
  try {
    return await run();
  } catch (e) {
    const d = await again().catch(() => null);
    if (d) return d;
    throw e;
  }
}

/** The photos or the video given for a handover, checked before anything changes. */
async function checkMedia(who: Who, vehicleId: string, data: { walkId?: unknown; videoId?: unknown }): Promise<{ media: Media; video: VideoCheck | null }> {
  const videoId = data?.videoId ? String(data.videoId) : '';
  if (videoId) return { media: { walkId: null, videoId }, video: await checkHandoverVideo(who, videoId) };
  const walkId = String(data?.walkId || '');
  await checkHandoverPhotos(who, vehicleId, walkId);
  return { media: { walkId, videoId: null }, video: null };
}
/** In the transaction: the photos or video aren't used yet. Returns how to mark them as this handover's proof. */
async function useMedia(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, who: Who, m: { media: Media; video: VideoCheck | null },
  van: { id: string; name: string; stationId?: string }) {
  if (m.media.walkId) {
    const wref = await useHandoverPhotos(tx, org, m.media.walkId);
    return (kind: 'pickup' | 'dropoff', assignmentId: string) => tx.update(wref, { handover: { kind, assignmentId } });
  }
  const vref = org.collection('videos').doc(m.media.videoId!);
  if ((await tx.get(vref)).exists) throw fail('failed-precondition', 'This video was already used. Record a new one.');
  return (kind: 'pickup' | 'dropoff', assignmentId: string) => tx.create(vref, videoDoc(who, van, m.video!, kind, assignmentId, false));
}

/**
 * The driver takes this van, with pick-up photos or a video. A van someone else still has in the app (they didn't
 * drop it off) is taken over, with photos only: their assignment ends with this proof and counts as their missed
 * drop-off (src/lib/videos.ts). A driver who has another van drops that off first.
 */
/**
 * Drivers pick up a van by its plate (product owner, 2026-11-26; blind test, cause 3a): they photograph it or type it
 * and the server finds the van. Drivers don't see the station's other vans, so this is how the camera gets the van.
 * A van without a plate can't be picked up by a driver.
 */
export const vanByPlate = onCall({ ...opts(60) }, async (req) => {
  const who = await guard(req);
  let plate = cleanPlate(req.data?.plate);
  if (req.data?.path) {
    const path = checkPath(req.data.path, `orgs/${who.orgId}/dash/${who.uid}/`);
    if (req.data.chosen === true) await needTestPhotos(who.orgId);
    const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), 'quick', [{ image: await fit(await download(path), 1600, 1600) }], walkPlatePrompt(), plateSchema, 200);
    plate = a.obj.readable === false ? null : cleanPlate(a.obj.plate);
    if (!plate) throw fail('failed-precondition', 'The plate can\'t be read on this photo. Take it again closer, or type it.');
  }
  if (!plate) throw fail('invalid-argument', 'Type the van\'s number plate, or take a photo of it.');
  const all = (await db().collection(`orgs/${who.orgId}/vehicles`).get()).docs;
  const hit = all.find((d) => !!d.data().plate && normPlate(String(d.data().plate)) === normPlate(plate));
  if (!hit) throw fail('not-found', 'No van with the plate {plate}. Check the plate, or ask your fleet manager.', { plate });
  const van = hit.data() as VanDoc & { roof?: string; slideL?: string; slideR?: string; rear?: string; selfAssign?: boolean };
  needStation(who, van.stationId);
  if (van.retired) throw fail('failed-precondition', 'This van is retired.');
  const st = (await db().doc(`orgs/${who.orgId}/stations/${van.stationId}`).get()).data();
  if (st?.selfAssign !== true) throw fail('failed-precondition', 'At this station your fleet manager gives out the vans. Ask them, or ask them to let drivers pick up vans themselves.');
  const holder = van.assignedTo?.driverId || null;
  return {
    id: hit.id, plate: van.plate, name: van.name || '', cls: van.cls || null, make: van.make || null, model: van.model || null, fuel: van.fuel || null,
    roof: van.roof || null, slideL: van.slideL || null, slideR: van.slideR || null, rear: van.rear || null, stationId: van.stationId || null,
    // Another driver has it now (no name: drivers don't see other drivers' names), and what the screen will send back.
    mine: holder === who.uid, taken: !!holder && holder !== who.uid, expect: van.assignedTo?.assignmentId ?? null,
  };
});

/** The van's plate on a pick-up's photos (the front and the rear, by the AI): the same, another one, or unreadable. */
async function plateOnWalk(orgId: string, walkId: string, plate: string): Promise<{ result: 'same' | 'other' | 'unread'; read: string | null }> {
  try {
    const w = (await db().doc(`orgs/${orgId}/walkarounds/${walkId}`).get()).data() as { photos?: { label?: string; path?: string }[] } | undefined;
    const ps = (w?.photos || []).filter((p) => p.path);
    const ends = ps.filter((p) => /front|rear|back/i.test(p.label || '') && !/corner|left|right|side/i.test(p.label || ''));
    const pick = Array.from(new Set([...ends, ps[0], ps[ps.length - 1]].filter(Boolean))).slice(0, 2) as { path: string }[];
    if (!pick.length) return { result: 'unread', read: null };
    const imgs = await Promise.all(pick.map(async (p) => fit(await download(p.path), 1600, 1600)));
    // The emulators' stand-in for the AI answers with the van's own plate (claude.ts testAnswer).
    const test = process.env.FUNCTIONS_EMULATOR === 'true' ? `\n[test-plate: ${plate}]` : '';
    const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), 'quick', imgs.map((image, i) => ({ label: `Image ${i + 1}`, image })), walkPlatePrompt() + test, plateSchema, 200);
    const read = a.obj.readable === false ? null : cleanPlate(a.obj.plate);
    if (!read) return { result: 'unread', read: null };
    return { result: normPlate(read) === normPlate(plate) ? 'same' : 'other', read };
  } catch (e) {
    logger.warn('Plate on the pick-up photos not read', { message: String((e as Error)?.message || e) });
    return { result: 'unread', read: null };
  }
}
const TAKEN = N_('Another driver has this van now. Take it over?');

export const pickUpVan = onCallOnce('pickUpVan', { ...opts(120), secrets: [ANTHROPIC_API_KEY, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  const vehicleId = String(req.data?.vehicleId || '');
  type Out = { assignmentId: string; unchanged?: true; tookOver?: boolean };
  const again = async (): Promise<Out | null> => { const d = await alreadyDone(who, req.data, 'pickup', vehicleId, { direct: true }); return d ? { assignmentId: d, unchanged: true } : null; };
  return orDone<Out>(again, async () => {
    // The plate the driver gave (product owner, 2026-11-26): the van's, exactly. No plate, no pick-up by a driver.
    const before = ID.test(vehicleId) ? (await db().doc(`orgs/${who.orgId}/vehicles/${vehicleId}`).get()).data() as VanDoc | undefined : undefined;
    // Another station's van: refused as such, before anything about its plate.
    if (before) needStation(who, before.stationId);
    if (before && !before.plate) throw fail('failed-precondition', 'This van has no number plate yet. Your fleet manager gives it out.');
    if (before && normPlate(String(req.data?.plate || '')) !== normPlate(before.plate!)) {
      throw fail('failed-precondition', 'This isn\'t the plate of this van. Pick up a van by its number plate.');
    }
    const m = await checkMedia(who, vehicleId, req.data);
    // The photos must show that plate: another plate is refused; one that can't be read is let through and flagged.
    const pc = before && m.media.walkId ? await plateOnWalk(who.orgId, m.media.walkId, before.plate!) : null;
    if (pc?.result === 'other') throw fail('failed-precondition', 'These photos show {read}, not {plate}. Take the photos at {plate}.', { read: pc.read!, plate: before!.plate! });
    let taken: { driverId: string; name: string } | null = null;
    const out = await db().runTransaction(async (tx) => {
      const { org, vref, van } = await selfService(tx, who, vehicleId);
      if (van.retired) throw fail('failed-precondition', 'This van is retired.');
      if (van.assignedTo?.driverId === who.uid) return { assignmentId: van.assignedTo.assignmentId, unchanged: true };
      // Another driver has it: taken over only with `takeOver` and only the handover the screen showed (blind test, cause
      // 3a). "Pick up a van" sends both without asking when the last driver didn't drop it off; a van someone got after
      // the photos were taken is asked about on the stopped upload (product owner, 28 Dec 2026).
      const aCol = org.collection('assignments');
      const mine = (await tx.get(aCol.where('driverId', '==', who.uid).where('end', '==', null))).docs;
      if (mine.length) throw fail('failed-precondition', 'Drop off {van} first, with its photos or a video.', { van: (mine[0].data() as Assignment).vehicleName });
      // Photos only then: the automatic comparison can't compare a video.
      if (van.assignedTo && m.media.videoId) throw fail('failed-precondition', 'Another driver has this van now. Pick it up with the photos, not a video.');
      // (The refusal carries the handover it saw, which the phone sends back with "Take it over": outbox takeOver.)
      if (van.assignedTo && req.data?.takeOver !== true) throw fail('already-exists', TAKEN, { expect: van.assignedTo.assignmentId });
      needSameHandover(req.data, van.assignedTo?.assignmentId);
      const mark = await useMedia(tx, org, who, m, { id: vehicleId, name: vanName(van), stationId: van.stationId });
      // The driver it's taken from reads that assignment: not the name of the driver who took it (names.ts).
      if (van.assignedTo?.assignmentId) {
        const prev = (await tx.get(aCol.doc(van.assignedTo.assignmentId))).data() as Assignment | undefined;
        if (prev) taken = { driverId: prev.driverId, name: prev.driverName };
        tx.update(aCol.doc(van.assignedTo.assignmentId), { ...closeWith(who, 'taken over', m.media), endedByName: null });
      }
      const now = Date.now();
      const aref = aCol.doc();
      const kmStart = startKm(van.dash, now);
      const a: Assignment & { createdAt: number; plateUnread?: boolean } = {
        vehicleId, vehicleName: vanName(van), plate: van.plate || '', driverId: who.uid, driverName: who.name, stationId: van.stationId || null,
        start: now, end: null, startedBy: who.uid, startedByName: who.name, endedBy: null, endedByName: null, endReason: null, createdAt: now,
        startWalkId: m.media.walkId, endWalkId: null, startVideoId: m.media.videoId, endVideoId: null, kmStart, kmEnd: null,
        // The plate couldn't be read on the photos: the managers see it (Review) and hear about it.
        ...(pc?.result === 'unread' ? { plateUnread: true } : {}),
      };
      tx.set(aref, a);
      // How it was picked up goes on the van, which its driver reads: the drop-off is done the same way (needSameWay).
      tx.update(vref, { assignedTo: { assignmentId: aref.id, driverId: who.uid, since: now, kmStart, kmEnd: null, pickup: m.media.walkId ? 'photos' : 'video' } });
      mark('pickup', aref.id);
      return { assignmentId: aref.id, tookOver: !!van.assignedTo, van: vanName(van), stationId: van.stationId || null };
    });
    if (!('unchanged' in out)) {
      const o = out as { assignmentId: string; tookOver: boolean; van: string; stationId: string | null };
      // The checks due now (section 17), for the driver who just got the van.
      await refreshTodo(db().doc(`orgs/${who.orgId}`), [vehicleId]).catch((e) => logger.warn('Checks not worked out', e as Error));
      await tellPickUp(who, o, taken, pc?.result === 'unread').catch((e) => logger.warn('Pick-up not announced', e as Error));
      return { assignmentId: o.assignmentId, tookOver: o.tookOver };
    }
    return out as Out;
  });
});

/** After a pick-up: the driver it was taken from, and the station's managers (the plate unreadable, a take-over). */
async function tellPickUp(who: Who, o: { van: string; stationId: string | null; assignmentId: string }, taken: { driverId: string; name: string } | null, unread: boolean) {
  if (taken && taken.driverId !== who.uid) {
    await notify(taken.driverId, (lang) => ({
      title: tr(lang, '{van} was taken over', { van: o.van }),
      body: tr(lang, 'Another driver picked it up with its photos. If you still have this van, tell your fleet manager.'),
      url: '/', tag: `takeover-${o.assignmentId}`,
    })).catch(() => 0);
  }
  if (!taken && !unread) return;
  const bosses = await bossesOf(who.orgId, o.stationId, 'fuel', who.uid);
  await tell(bosses, (lang) => ({
    // A take-over: the driver who had it didn't drop it off (product owner, 28 Dec 2026).
    title: taken ? o.van : tr(lang, 'Plate not read: {van}', { van: o.van }),
    body: [taken ? tr(lang, '{other} didn\'t drop it off. {name} picked it up.', { name: who.name, other: taken.name }) : '',
      unread ? tr(lang, 'The plate couldn\'t be read on {name}\'s pick-up photos. Check it\'s the right van.', { name: who.name }) : ''].filter(Boolean).join(' '),
    url: '/', tag: `pickup-${o.assignmentId}`,
  }));
}

/**
 * A driver drops a van off only once its pick-up has photos or a video, and the same way: photos after photos, a video
 * after a video (product owner, 2026-12-23). A handover that never asked for a pick-up (older ones) takes either.
 */
async function needSameWay(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, assignmentId: string, media: Media) {
  const a = (await tx.get(org.collection('assignments').doc(assignmentId))).data() as Assignment | undefined;
  // Given with the pick-up itself, or added to it later (a van a manager gave).
  const added = a?.startWalkId || a?.startVideoId ? null : await addedProof(tx, org, assignmentId, 'pickup');
  const photos = !!a?.startWalkId || !!added?.photos, video = !!a?.startVideoId || !!added?.video;
  if (!photos && !video) {
    if (a?.pickupRequested) throw fail('failed-precondition', 'First the pick-up photos or video, then you can drop it off.');
    return;
  }
  if (!photos && !media.videoId) throw fail('failed-precondition', 'You picked it up with a video, so drop it off with a video too.');
  if (!video && !media.walkId) throw fail('failed-precondition', 'You picked it up with photos, so drop it off with photos too.');
}

/** The driver hands back the van they have, with drop-off photos or a video. */
export const dropOffVan = onCallOnce('dropOffVan', { timeoutSeconds: 120, memory: '2GiB' }, async (req) => {
  const who = await guard(req);
  const vehicleId = String(req.data?.vehicleId || '');
  const again = async () => ((await alreadyDone(who, req.data, 'dropoff', vehicleId, { direct: true })) ? { ok: true, unchanged: true as boolean } : null);
  return orDone(again, async () => {
    const m = await checkMedia(who, vehicleId, req.data);
    await db().runTransaction(async (tx) => {
      const { org, vref, van } = await selfService(tx, who, vehicleId);
      if (van.assignedTo?.driverId !== who.uid) throw fail('failed-precondition', 'You don\'t have this van.');
      await needSameWay(tx, org, van.assignedTo.assignmentId, m.media);
      const mark = await useMedia(tx, org, who, m, { id: vehicleId, name: vanName(van), stationId: van.stationId });
      tx.update(org.collection('assignments').doc(van.assignedTo.assignmentId), closeWith(who, 'dropped off', m.media));
      tx.update(vref, { assignedTo: null });
      mark('dropoff', van.assignedTo.assignmentId);
    });
    return { ok: true, unchanged: false as boolean };
  });
});

/* ---------- 10. Videos ---------- */
// An alternative to the photos: one video walking around the van, at pick-up and at drop-off, or any time as a
// walk-around (addVanVideo). The phone uploads the
// original to orgs/{org}/videos/{uploader}/{videoId}/original.*; the server checks it is this person's, recent and
// long enough, writes the video record, and later makes a playback copy (processVideo). Video records are written
// only by the server.

const VIDEO_MIN_MS = 8_000, VIDEO_MAX_MS = 5 * 60_000;
interface VideoCheck { path: string; size: number; contentType: string; durationMs: number; recordedAt: number | null; device: string | null; width: number; height: number; hdr: boolean }

/** Downloads a video to a temporary file, runs fn with its path, then deletes it. */
async function withLocal<T>(path: string, fn: (file: string) => Promise<T>): Promise<T> {
  const dir = await fsp.mkdtemp(join(tmpdir(), 'v-'));
  const file = join(dir, path.split('/').pop() || 'video');
  try {
    await bucket().file(path).download({ destination: file });
    return await fn(file);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** The uploaded video (for a handover or a walk-around): this person's, uploaded and recorded in the last two hours, 8 seconds to 5 minutes long. */
async function checkHandoverVideo(who: Who, videoId: string): Promise<VideoCheck> {
  if (!ID.test(videoId)) throw fail('invalid-argument', 'Record the video of the van first.');
  const prefix = `orgs/${who.orgId}/videos/${who.uid}/${videoId}/`;
  const [files] = await bucket().getFiles({ prefix });
  const f = files.find((x) => /\/original\.[A-Za-z0-9]{2,5}$/.test(x.name));
  if (!f) throw fail('failed-precondition', 'The video didn\'t finish uploading. Try again.');
  const meta = f.metadata;
  const size = Number(meta.size || 0), contentType = String(meta.contentType || '');
  if (!contentType.startsWith('video/')) throw fail('failed-precondition', 'That file isn\'t a video.');
  if (Date.now() - new Date(String(meta.timeCreated)).getTime() > HANDOVER_MAX_AGE) throw fail('failed-precondition', 'This video was uploaded more than two hours ago. Record a new one.');
  const p = await withLocal(f.name, (file) => probe(file));
  if (!p.hasVideo || !p.durationMs) throw fail('failed-precondition', 'This video can\'t be read. Record it again.');
  if (p.durationMs < VIDEO_MIN_MS) throw fail('failed-precondition', 'The video is {s} seconds long. Walk all the way around the van: at least {min} seconds.', { s: Math.round(p.durationMs / 1000), min: VIDEO_MIN_MS / 1000 });
  if (p.durationMs > VIDEO_MAX_MS) throw fail('failed-precondition', 'The video is longer than 5 minutes. One walk around the van is enough.');
  // Phones write when they recorded it. Allow some clock difference; not every phone or browser writes it.
  if (p.recordedAt && Date.now() - p.recordedAt > HANDOVER_MAX_AGE + 10 * 60_000) {
    throw fail('failed-precondition', 'This video was recorded more than two hours ago. Record a new one at the van.');
  }
  return { path: f.name, size, contentType, durationMs: p.durationMs, recordedAt: p.recordedAt, device: p.device, width: p.width, height: p.height, hdr: p.hdr };
}

type VideoKind = 'pickup' | 'dropoff' | 'walkaround';
function videoDoc(who: Who, van: { id: string; name: string; stationId?: string }, v: VideoCheck, kind: VideoKind, assignmentId: string | null, late: boolean) {
  return {
    vehicleId: van.id, vehicleName: vanName(van), stationId: van.stationId || null, kind, assignmentId, late,
    by: who.uid, byName: who.name, createdAt: Date.now(), recordedAt: v.recordedAt, durationMs: v.durationMs,
    path: v.path, size: v.size, contentType: v.contentType, device: v.device, width: v.width, height: v.height, hdr: v.hdr,
    status: 'uploaded', playPath: null, posterPath: null, error: null,
  };
}

/**
 * Adds a missing pick-up or drop-off video to a handover after the fact (for example the manager films the van
 * when the driver left without a drop-off video). The handover itself doesn't change: the video points to it.
 */
export const addHandoverVideo = onCallOnce('addHandoverVideo', { timeoutSeconds: 120, memory: '2GiB' }, async (req) => {
  const who = await guard(req);
  const assignmentId = String(req.data?.assignmentId || '');
  const kind = req.data?.kind === 'dropoff' ? 'dropoff' : req.data?.kind === 'pickup' ? 'pickup' : null;
  const videoId = String(req.data?.videoId || '');
  if (!ID.test(assignmentId) || !kind) throw fail('invalid-argument', 'Unknown handover.');
  const org = db().doc(`orgs/${who.orgId}`);
  const aref = org.collection('assignments').doc(assignmentId);
  const a = (await aref.get()).data() as Assignment | undefined;
  if (!a) throw fail('not-found', 'Unknown handover.');
  // The station's staff, or the driver for their own handover.
  if (a.driverId !== who.uid) { needStaff(who); needStation(who, a.stationId, N_('This handover belongs to another station.')); }
  const again = async () => ((await alreadyDone(who, { videoId }, kind, a.vehicleId, { assignmentId })) ? { ok: true, unchanged: true as boolean } : null);
  return orDone(again, async () => {
    if (kind === 'dropoff' && a.end == null) throw fail('failed-precondition', 'The van hasn\'t been dropped off yet. Drop it off with the video instead.');
    if ((kind === 'pickup' ? a.startWalkId || a.startVideoId : a.endWalkId || a.endVideoId)) throw fail('failed-precondition', kind === 'pickup' ? 'This pick-up already has photos or a video.' : 'This drop-off already has photos or a video.');
    const v = await checkHandoverVideo(who, videoId);
    await db().runTransaction(async (tx) => {
      const vref = org.collection('videos').doc(videoId);
      const used = await tx.get(vref);
      if (used.exists) throw fail('failed-precondition', 'This video was already used. Record a new one.');
      await noProofYet(tx, org, assignmentId, kind);
      const van = kind === 'pickup' ? await vanOnHandover(tx, org, a.vehicleId, assignmentId) : null;
      tx.create(vref, videoDoc(who, { id: a.vehicleId, name: a.vehicleName, stationId: a.stationId || undefined }, v, kind, assignmentId, isLate(who, a, kind)));
      if (van) tx.update(van, { 'assignedTo.pickup': 'video' });
    });
    return { ok: true, unchanged: false as boolean };
  });
});

/**
 * Was this proof added late? A driver filming the van a manager gave them is the normal pick-up, not late (also the
 * app creator's, who gave it to themselves to try the app: pickupRequested). Anything
 * else added after the handover (a drop-off video later, or a manager's video) is marked as added later.
 */
function isLate(who: Who, a: Assignment, kind: 'pickup' | 'dropoff') {
  return !(kind === 'pickup' && a.driverId === who.uid && (a.startedBy !== a.driverId || a.pickupRequested === true));
}
/** In the transaction: what was added to one end of a handover, photos or a video. */
async function addedProof(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, assignmentId: string, kind: 'pickup' | 'dropoff') {
  const [vids, walks] = await Promise.all([
    tx.get(org.collection('videos').where('assignmentId', '==', assignmentId).where('kind', '==', kind).limit(1)),
    tx.get(org.collection('walkarounds').where('handover.assignmentId', '==', assignmentId).where('handover.kind', '==', kind).limit(1)),
  ]);
  return { video: !vids.empty, photos: !walks.empty };
}
/** In the transaction: nobody added photos or a video for this end of the handover yet. */
async function noProofYet(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, assignmentId: string, kind: 'pickup' | 'dropoff') {
  const added = await addedProof(tx, org, assignmentId, kind);
  if (added.video || added.photos) throw fail('failed-precondition', 'Someone already added photos or a video for this.');
}
/** In the transaction: the van, while it's on this handover (where a pick-up added later is noted for its driver). */
async function vanOnHandover(tx: FirebaseFirestore.Transaction, org: FirebaseFirestore.DocumentReference, vehicleId: string, assignmentId: string) {
  const ref = org.collection('vehicles').doc(vehicleId);
  const v = (await tx.get(ref)).data() as { assignedTo?: { assignmentId?: string } | null } | undefined;
  return v?.assignedTo?.assignmentId === assignmentId ? ref : null;
}

/**
 * The same with photos: a full walk-around taken with the camera by this person in the last two hours (the driver
 * of the handover, or the station's staff). The walk-around is marked as this handover's photos; the handover
 * itself doesn't change.
 */
export const addHandoverPhotos = onCallOnce('addHandoverPhotos', { timeoutSeconds: 60 }, async (req) => {
  const who = await guard(req);
  const assignmentId = String(req.data?.assignmentId || '');
  const kind = req.data?.kind === 'dropoff' ? 'dropoff' : req.data?.kind === 'pickup' ? 'pickup' : null;
  const walkId = String(req.data?.walkId || '');
  if (!ID.test(assignmentId) || !kind) throw fail('invalid-argument', 'Unknown handover.');
  const org = db().doc(`orgs/${who.orgId}`);
  const a = (await org.collection('assignments').doc(assignmentId).get()).data() as Assignment | undefined;
  if (!a) throw fail('not-found', 'Unknown handover.');
  if (a.driverId !== who.uid) { needStaff(who); needStation(who, a.stationId, N_('This handover belongs to another station.')); }
  const again = async () => ((await alreadyDone(who, { walkId }, kind, a.vehicleId, { assignmentId })) ? { ok: true, unchanged: true as boolean } : null);
  return orDone(again, async () => {
    if (kind === 'dropoff' && a.end == null) throw fail('failed-precondition', 'The van hasn\'t been dropped off yet. Drop it off with the photos instead.');
    if ((kind === 'pickup' ? a.startWalkId || a.startVideoId : a.endWalkId || a.endVideoId)) throw fail('failed-precondition', kind === 'pickup' ? 'This pick-up already has photos or a video.' : 'This drop-off already has photos or a video.');
    await checkHandoverPhotos(who, a.vehicleId, walkId);
    await db().runTransaction(async (tx) => {
      const wref = await useHandoverPhotos(tx, org, walkId);
      await noProofYet(tx, org, assignmentId, kind);
      const van = kind === 'pickup' ? await vanOnHandover(tx, org, a.vehicleId, assignmentId) : null;
      tx.update(wref, { handover: { kind, assignmentId, late: isLate(who, a, kind) } });
      if (van) tx.update(van, { 'assignedTo.pickup': 'photos' });
    });
    return { ok: true, unchanged: false as boolean };
  });
});

/**
 * A walk-around video of a van, outside any handover: anyone who can scan the van (its station's drivers and fleet
 * managers, the owners) can film it at any time, the same way they'd take the walk-around photos. It's kept with
 * the van; if a driver has the van at that moment, the video notes their handover for context. It doesn't pick up
 * or drop off anything.
 */
export const addVanVideo = onCallOnce('addVanVideo', { timeoutSeconds: 120, memory: '2GiB' }, async (req) => {
  const who = await guard(req);
  const vehicleId = String(req.data?.vehicleId || '');
  const videoId = String(req.data?.videoId || '');
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const org = db().doc(`orgs/${who.orgId}`);
  const van = (await org.collection('vehicles').doc(vehicleId).get()).data() as { name: string; stationId?: string; retired?: boolean; assignedTo?: { assignmentId: string } | null } | undefined;
  if (!van) throw fail('not-found', 'Unknown van.');
  needStation(who, van.stationId);
  const again = async () => ((await alreadyDone(who, { videoId }, 'walkaround', vehicleId)) ? { ok: true, unchanged: true as boolean } : null);
  return orDone(again, async () => {
    if (van.retired) throw fail('failed-precondition', 'This van is retired.');
    const v = await checkHandoverVideo(who, videoId);
    await db().runTransaction(async (tx) => {
      const vref = org.collection('videos').doc(videoId);
      if ((await tx.get(vref)).exists) throw fail('failed-precondition', 'This video was already used. Record a new one.');
      tx.create(vref, videoDoc(who, { id: vehicleId, name: vanName(van), stationId: van.stationId }, v, 'walkaround', van.assignedTo?.assignmentId || null, false));
    });
    return { ok: true, unchanged: false as boolean };
  });
});

/**
 * Makes the playback copy and poster of a video. The app starts it right after a handover; anyone who opens a
 * video that isn't ready starts it again, so it gets done even if the phone went offline. Safe to run twice.
 */
export const processVideo = onCall({ timeoutSeconds: 540, memory: '4GiB', cpu: 4, concurrency: 1 }, async (req) => {
  const who = await guard(req);
  const videoId = String(req.data?.videoId || '');
  if (!ID.test(videoId)) throw fail('invalid-argument', 'Unknown video.');
  const ref = db().doc(`orgs/${who.orgId}/videos/${videoId}`);
  const go = await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as { stationId: string | null; by: string; status: string; processingAt?: number } | undefined;
    if (!d) throw fail('not-found', 'Unknown video.');
    if (d.by !== who.uid) needStation(who, d.stationId, N_('This video belongs to another station.'));
    if (d.status === 'ready') return false;
    if (d.status === 'processing' && Date.now() - (d.processingAt || 0) < 10 * 60_000) return false;
    tx.update(ref, { status: 'processing', processingAt: Date.now() });
    return true;
  });
  if (!go) return { started: false };
  const d = (await ref.get()).data() as { path: string; hdr?: boolean };
  const base = d.path.replace(/original\.[A-Za-z0-9]+$/, '');
  try {
    await withLocal(d.path, async (file) => {
      const out = file.replace(/[^/]+$/, 'play.mp4'), jpg = file.replace(/[^/]+$/, 'poster.jpg');
      const pr = await probe(file);
      const asIs = playsAsIs(pr, (await fsp.stat(file)).size);
      await makePlayback(file, out, jpg, pr.hdr || !!d.hdr, asIs);
      const playSize = (await fsp.stat(out)).size;
      await Promise.all([
        bucket().upload(out, { destination: `${base}play.mp4`, contentType: 'video/mp4', resumable: false }),
        bucket().upload(jpg, { destination: `${base}poster.jpg`, contentType: 'image/jpeg', resumable: false }),
      ]);
      await ref.update({ status: 'ready', playPath: `${base}play.mp4`, posterPath: `${base}poster.jpg`, playSize, readyAt: Date.now(), error: null, converted: asIs ? 'repackaged' : 'converted' });
    });
    // The playback copy is what everyone watches; the phone's original (larger, with the phone's location data) goes.
    await bucket().file(d.path).delete({ ignoreNotFound: true }).then(() => ref.update({ originalDeleted: true })).catch(() => {});
  } catch (e) {
    await ref.update({ status: 'failed', error: String((e as Error)?.message || e).slice(0, 300) });
    throw fail('internal', 'Couldn\'t convert the video. The original is kept.');
  }
  return { started: true };
});

/* ---------- 11. Phone notifications ---------- */
// Two ways, one users/{uid}/push/{id} record per phone or browser where the person turned them on:
// - the web app through the browser's push service (web push; on iPhones only when it's on the home screen,
//   iOS 16.4 or later), signed with the WEBPUSH_KEYS pair;
// - the App Store and Google Play app through Expo's push service, which passes them to Apple and to Firebase
//   Cloud Messaging with the keys kept on expo.dev.
// Expo Go can't receive them. Only real push services are used; the emulator tests receive them on this computer.
const PUSH_SERVICES = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const LOCAL = /^http:\/\/127\.0\.0\.1:\d+\//;
const pushAllowed = (endpoint: string) => PUSH_SERVICES.test(endpoint)
  || (process.env.FUNCTIONS_EMULATOR === 'true' && LOCAL.test(endpoint));
const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

type Note = { title: string; body: string; url: string; tag?: string };
type PushDoc = FirebaseFirestore.QueryDocumentSnapshot;

/** Sends a notification to every phone this person turned notifications on for, in their language (see langOf). Returns how many took it. */
async function notify(uid: string, make: Note | ((lang: string) => Note)): Promise<number> {
  const subs = await db().collection(`users/${uid}/push`).limit(10).get();
  if (!subs.size) return 0;
  const msg = typeof make === 'function' ? make(await langOf(uid)) : make;
  const sent = await Promise.all(subs.docs.map((d) => (typeof d.data().expo === 'string' ? sendApp(d, msg) : sendWeb(d, msg))));
  return sent.reduce((n: number, x) => n + x, 0);
}

/** To the web app on one phone or browser (web push). */
async function sendWeb(d: PushDoc, msg: Note): Promise<number> {
  let keys: { publicKey?: string; privateKey?: string } = {};
  try { keys = JSON.parse(WEBPUSH_KEYS.value() || '{}'); } catch { return 0; }
  if (!keys.publicKey || !keys.privateKey) return 0;
  const s = d.data() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth || !pushAllowed(s.endpoint)) return 0;
  const project = process.env.GCLOUD_PROJECT || 'fleet-check';
  try {
    const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, JSON.stringify(msg), {
      vapidDetails: { subject: `https://${project}.web.app`, publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 12 * 3600, urgency: 'high',
    });
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.headers || {})) if (k.toLowerCase() !== 'content-length') headers[k] = String(v);
    const res = await fetch(r.endpoint, { method: r.method, headers, body: new Uint8Array(r.body as Buffer), signal: AbortSignal.timeout(8000) });
    // The phone turned notifications off or the browser dropped the subscription: forget it.
    if (res.status === 404 || res.status === 410) { await d.ref.delete().catch(() => {}); return 0; }
    return res.ok ? 1 : 0;
  } catch { return 0; }
}

/** To the store app on one phone, through Expo's push service. */
async function sendApp(d: PushDoc, msg: Note): Promise<number> {
  const s = d.data() as { expo?: string; expoUrl?: string };
  if (!s.expo || !EXPO_TOKEN.test(s.expo)) return 0;
  // On the emulators the tests stand in for Expo's service on this computer (the rules keep expoUrl out of the app).
  const url = process.env.FUNCTIONS_EMULATOR === 'true' && typeof s.expoUrl === 'string' && LOCAL.test(s.expoUrl) ? s.expoUrl : EXPO_PUSH;
  try {
    const res = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ to: s.expo, title: msg.title, body: msg.body, data: { url: msg.url }, sound: 'default', priority: 'high', channelId: 'default', ttl: 12 * 3600 }),
    });
    if (!res.ok) return 0;
    const j = await res.json() as { data?: { status?: string; details?: { error?: string } } | { status?: string; details?: { error?: string } }[] };
    const ticket = Array.isArray(j.data) ? j.data[0] : j.data;
    // The app was removed from the phone or its notifications were turned off: forget it.
    if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') { await d.ref.delete().catch(() => {}); return 0; }
    return ticket?.status === 'ok' ? 1 : 0;
  } catch { return 0; }
}

/* ---------- 12. Driver records: licence checks ---------- */
// The record itself (licence, employment, briefings, emergency contact) is kept by owners and the driver's station
// managers in the app (the rules check it). A licence check is proof, so it is added here and never changed: who
// looked at the licence, on which day, and whether it was fine.
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const recordLicenceCheck = onCallOnce('recordLicenceCheck', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const uid = String(req.data?.uid || '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw fail('invalid-argument', 'Unknown person.');
  if (uid === who.uid) throw fail('failed-precondition', 'Someone else has to check your own licence.');
  const day = String(req.data?.day || '');
  const t = DAY_RE.test(day) ? Date.parse(`${day}T12:00:00Z`) : NaN;
  if (!Number.isFinite(t) || t > Date.now() + 36 * 3600_000 || t < Date.now() - 366 * 86400_000) {
    throw fail('invalid-argument', 'Enter the day of the check: today or a day in the last 12 months.');
  }
  const ok = req.data?.ok !== false;
  const note = clean(req.data?.note, 300);
  if (!ok && !note) throw fail('invalid-argument', 'Say what the problem with the licence is.');
  const org = db().doc(`orgs/${who.orgId}`);
  const m = (await org.collection('members').doc(uid).get()).data() as { stationIds?: string[] } | undefined;
  if (!m) throw fail('not-found', 'This person isn\'t in the company any more.');
  const stations = m.stationIds || [];
  if (who.role !== 'owner' && !stations.some((st) => who.stationIds.includes(st))) throw fail('permission-denied', 'This person works at another station.');
  const ref = org.collection('driverRecords').doc(uid);
  const entry = { day, at: Date.now(), by: who.uid, byName: who.name, ok, note };
  await db().runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists) tx.update(ref, { checks: FieldValue.arrayUnion(entry), updatedAt: Date.now(), updatedByName: who.name });
    else tx.set(ref, { stationId: stations[0] || null, createdAt: Date.now(), updatedAt: Date.now(), updatedByName: who.name, checks: [entry] });
  });
  return { ok: true };
});

/* ---------- 13. Dashboard photos and tours ---------- */
// Where the owner turns it on, the driver takes a photo of the dashboard at the start and at the end of each tour.
// The AI reads the odometer, the fuel or battery level and the warning lights (readDashboard); the driver checks
// and corrects the numbers and saves them (saveReading). The server then starts or ends the tour, works out the
// kilometres and, when it can, the fuel or energy used, and keeps the van's odometer up to date.

interface VanDoc {
  name: string; plate?: string; stationId?: string; retired?: boolean; make?: string | null; model?: string | null; cls?: string;
  fuel?: Fuel; tankL?: number | null; batteryKwh?: number | null;
  assignedTo?: { assignmentId: string; driverId: string; kmStart?: number | null; kmEnd?: number | null } | null;
  dash?: VanDash | null;
}
const READ_MAX_AGE = 2 * 3600_000;
/**
 * The van's km now: the higher of its record's odometer and its last dashboard photo. It never goes down (product
 * owner, 2026-11-26; blind test, cause 2b), except by an owner's or the station's fleet manager's correction with a
 * reason (correctKm), which lowers both.
 */
function vanKmOf(van: { dash?: VanDash | null } | undefined, det: { odometerKm?: unknown } | undefined): number | null {
  const a = typeof det?.odometerKm === 'number' && det.odometerKm > 0 ? det.odometerKm : 0;
  const b = typeof van?.dash?.km === 'number' && van.dash.km > 0 ? van.dash.km : 0;
  return Math.max(a, b) || null;
}
const KM_LOW = N_('The dashboard shows less than the van\'s {km} km. Type the km you see on the dashboard.');
const KM_ZERO = N_('The km must be more than 0.');
const staffAt = (w: Who, stationId: string | null | undefined) => w.role === 'owner' || (w.role === 'manager' && !!stationId && w.stationIds.includes(stationId));

async function dashOn(orgId: string) {
  if ((await db().doc(`orgs/${orgId}`).get()).data()?.dashScans !== true) {
    throw fail('failed-precondition', 'Dashboard photos are off for this company. The owner turns them on in the Account tab.');
  }
}

type Q = FirebaseFirestore.Query;
type R = FirebaseFirestore.DocumentReference;
/** The van, its open tours, what saving a photo would do, and its last reading. Reads only (for transactions too). */
async function readingContext(org: R, who: Who, vehicleId: string, getQ: (q: Q) => Promise<FirebaseFirestore.QuerySnapshot>, getR: (r: R) => Promise<FirebaseFirestore.DocumentSnapshot>) {
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const van = (await getR(org.collection('vehicles').doc(vehicleId))).data() as VanDoc | undefined;
  if (!van) throw fail('not-found', 'Unknown van.');
  needStation(who, van.stationId);
  const openSnap = await getQ(org.collection('tours').where('vehicleId', '==', vehicleId).where('open', '==', true).limit(5));
  const open = openSnap.docs.map((d) => ({ id: d.id, ref: d.ref, data: d.data() as TourDoc }));
  const hasVan = van.assignedTo?.driverId === who.uid && !van.retired;
  const plan = planReading({ id: who.uid, name: who.name }, staffAt(who, van.stationId), hasVan,
    open.map((o) => ({ id: o.id, driverId: o.data.driverId, driverName: o.data.driverName, vehicleId, startAt: o.data.startAt })), Date.now());
  if (!plan) throw fail('permission-denied', 'You don\'t have this van. The driver who has it, or the station\'s fleet manager, takes its dashboard photo.');
  // Starting a tour ends any tour of this person still open on another van (without an end photo).
  const elsewhere = plan.startFor
    ? (await getQ(org.collection('tours').where('driverId', '==', who.uid).where('open', '==', true).limit(10))).docs.filter((d) => d.data().vehicleId !== vehicleId)
    : [];
  const l = (await getQ(org.collection('readings').where('vehicleId', '==', vehicleId).orderBy('at', 'desc').limit(1))).docs[0]?.data();
  // Who took it: owners and the station's managers only (drivers don't see other drivers' names, names.ts).
  // mine: the reader took it, so the app says "(you)" rather than their own name (blind test, cause 5.4).
  const last = l ? { km: Number(l.odometerKm), at: Number(l.at), byName: staffAt(who, van.stationId) || l.by === who.uid ? String(l.byName || '') : '', mine: l.by === who.uid } : null;
  return { van, open, plan, elsewhere, last };
}

const numIn = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const warnList = (v: unknown) => Array.from(new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!x.trim())
  .map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 40)))).slice(0, 8);
/** The AI's answer, cleaned: whole kilometres (miles converted), levels 0 to 100 with one decimal. */
function dashValues(o: Record<string, unknown>) {
  let odo = numIn(o.odometerKm, 0, 3_000_000);
  if (odo != null && o.unit === 'mi') odo = odo * 1.609344;
  const pct = (v: unknown) => { const n = numIn(v, 0, 100); return n == null ? null : Math.round(n * 10) / 10; };
  const range = numIn(o.rangeKm, 0, 2000);
  return {
    odometerKm: odo == null ? null : Math.round(odo), fuelPct: pct(o.fuelPct), batteryPct: pct(o.batteryPct),
    rangeKm: range == null ? null : Math.round(range), warnings: warnList(o.warnings),
  };
}

export const readDashboard = onCallOnce('readDashboard', opts(120), async (req) => {
  const who = await guard(req);
  await dashOn(who.orgId);
  const vehicleId = String(req.data?.vehicleId || '');
  const path = checkPath(req.data?.path, `orgs/${who.orgId}/dash/${who.uid}/`);
  const chosen = req.data?.chosen === true;
  if (chosen) await needTestPhotos(who.orgId);
  const org = db().doc(`orgs/${who.orgId}`);
  const ctx = await readingContext(org, who, vehicleId, (q) => q.get(), (r) => r.get());
  const img = await fit(await download(path));
  const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier, [{ image: img }], dashPrompt(ctx.van), dashSchema, 700);
  const values = dashValues(a.obj);
  const confidence = numIn(a.obj.confidence, 0, 1);
  const readable = a.obj.readable !== false && values.odometerKm != null;
  const issue = str(a.obj.issue, 200);
  const ref = org.collection('dashReads').doc();
  await ref.set({
    by: who.uid, byName: who.name, vehicleId, stationId: ctx.van.stationId || null, path, at: Date.now(), createdAt: Date.now(),
    ai: values, confidence, readable, issue, model: a.model, tier: who.tier, usage: a.usage, used: false, ...(chosen ? { chosen: true } : {}),
  });
  return {
    readId: ref.id, values, confidence, readable, issue, will: ctx.plan.will, tourDriver: staffAt(who, ctx.van.stationId) ? ctx.plan.tourDriver : null, last: ctx.last,
    // The van's km: a photo read lower is typed by the driver instead (the app asks).
    vanKm: vanKmOf(ctx.van, (await org.collection('vehicleDetails').doc(vehicleId).get()).data()),
    endsMine: ctx.plan.ends.some((e) => e.tour.driverId === who.uid && e.how === 'photo'),
    // It ends another driver's tour: what drivers are told instead of the name (names.ts).
    endsOther: ctx.plan.ends.some((e) => e.tour.driverId !== who.uid),
    ...(who.creator ? { usage: a.usage } : {}),
  };
});

export const saveReading = onCallOnce('saveReading', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  await dashOn(who.orgId);
  const readId = String(req.data?.readId || '');
  if (!ID.test(readId)) throw fail('invalid-argument', 'Take the dashboard photo again.');
  const v = (req.data?.values || {}) as Record<string, unknown>;
  const odometerKm = Math.round(Number(v.odometerKm));
  if (v.odometerKm == null || v.odometerKm === '' || !Number.isFinite(odometerKm) || odometerKm > 3_000_000) {
    throw fail('invalid-argument', 'Enter the odometer reading in km.');
  }
  if (odometerKm <= 0) throw fail('invalid-argument', KM_ZERO);
  // The driver typed the km (the photo was read lower than the van's, or they changed it): a lower number is then
  // saved as they typed it, the van keeps its km and the managers are told.
  const typed = req.data?.typed === true;
  const pct = (x: unknown, what: string) => {
    if (x == null || x === '') return null;
    const n = Number(x);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw fail('invalid-argument', what === 'fuel level' ? 'The fuel level is a percentage from 0 to 100.' : 'The battery level is a percentage from 0 to 100.');
    return Math.round(n * 10) / 10;
  };
  const fuelPct = pct(v.fuelPct, 'fuel level'), batteryPct = pct(v.batteryPct, 'battery level');
  const rangeKm = v.rangeKm == null || v.rangeKm === '' ? null : Math.round(Math.max(0, Math.min(2000, Number(v.rangeKm) || 0)));
  const warnings = warnList(v.warnings);
  const values = { odometerKm, fuelPct, batteryPct, rangeKm, warnings };
  const rf = req.data?.refuel as Record<string, unknown> | null | undefined;
  const amount = (x: unknown) => { const n = Number(x); return x == null || x === '' || !Number.isFinite(n) || n <= 0 ? null : Math.min(400, Math.round(n * 10) / 10); };
  const refuel: Refuel | null = rf ? { litres: amount(rf.litres), kwh: amount(rf.kwh), unknown: rf.unknown === true } : null;
  const sure = req.data?.sure === true;
  const org = db().doc(`orgs/${who.orgId}`);
  const rref = org.collection('dashReads').doc(readId);

  const out = await db().runTransaction(async (tx) => {
    const rd = (await tx.get(rref)).data() as { by: string; vehicleId: string; path: string; at: number; used?: boolean; ai: Record<string, unknown>; confidence: number | null; chosen?: boolean } | undefined;
    if (!rd || rd.by !== who.uid) throw fail('not-found', 'Take the dashboard photo again.');
    if (rd.used) throw fail('failed-precondition', 'This photo is already saved.');
    if (Date.now() - rd.at > READ_MAX_AGE) throw fail('failed-precondition', 'This photo is more than two hours old. Take a new one.');
    const { van, open, plan, elsewhere, last } = await readingContext(org, who, rd.vehicleId, (q) => tx.get(q), (r) => tx.get(r));
    const detRef = org.collection('vehicleDetails').doc(rd.vehicleId);
    const det = await tx.get(detRef);
    // The km never go down (blind test, 26 Nov 2026, cause 2b): lower than the van's is asked again, then kept apart.
    const vanKm = vanKmOf(van, det.data());
    const lower = vanKm != null && odometerKm < vanKm;
    if (lower && !typed) throw fail('failed-precondition', KM_LOW, { km: vanKm });
    const km = lower ? vanKm! : odometerKm;
    const days = last ? Math.max(1, (Date.now() - last.at) / 86400_000) : 1;
    // A jump far up is checked against the van's km (a reading kept apart lower doesn't count), else the last reading.
    const from = vanKm ?? last?.km ?? null;
    if (!lower && last && from != null && odometerKm - from > Math.max(1500, 1200 * days) && !sure) {
      throw fail('out-of-range', 'That\'s {more} km more than the last reading ({km} km). Check the number, or confirm it\'s right.', { more: Math.round(odometerKm - from), km: Math.round(from) });
    }

    const now = Date.now();
    const reading = org.collection('readings').doc();
    // Who took the photo by account id only: it may end another driver's tour, which that driver reads (names.ts).
    const point: TourEnd = { readingId: reading.id, at: now, km, fuelPct, batteryPct, by: who.uid, ...(rd.chosen ? { chosen: true } : {}) };
    const facts = { fuel: van.fuel || null, tankL: van.tankL ?? null, batteryKwh: van.batteryKwh ?? null };
    let ended: (TourDoc & { id: string }) | null = null;
    for (const e of plan.ends) {
      const t = open.find((o) => o.id === e.tour.id)!;
      const n = tourNumbers(t.data.start, point, e.how, e.how === 'photo' ? refuel : null, facts);
      const patch = { end: point, endedHow: e.how, refuel: e.how === 'photo' ? refuel : null, ...n, warnings: warnList([...(t.data.warnings || []), ...warnings]), open: false };
      tx.update(t.ref, patch);
      if (!ended) ended = { ...t.data, ...patch, id: t.id };
    }
    for (const d of elsewhere) tx.update(d.ref, { endedHow: 'none', open: false });
    let started: (TourDoc & { id: string }) | null = null;
    if (plan.startFor) {
      const tref = org.collection('tours').doc();
      const t: TourDoc = {
        driverId: plan.startFor.id, driverName: plan.startFor.name, vehicleId: rd.vehicleId, vehicleName: vanName(van), plate: van.plate || '',
        stationId: van.stationId || null, model: modelOf(van), cls: van.cls || null, fuel: van.fuel || null,
        assignmentId: van.assignedTo?.driverId === plan.startFor.id ? van.assignedTo.assignmentId : null,
        start: point, end: null, endedHow: null, refuel: null, km: null, hours: null, used: null, unit: null, per100: null,
        warnings, startAt: now, createdAt: now,
      };
      tx.set(tref, { ...t, open: true });
      started = { ...t, id: tref.id };
    }
    const ai = { ...(rd.ai as object), confidence: rd.confidence } as Record<string, unknown>;
    const corrected: string[] = (['odometerKm', 'fuelPct', 'batteryPct', 'rangeKm'] as const).filter((k) => (ai[k] ?? null) !== values[k]);
    if (JSON.stringify(warnList(ai.warnings).sort()) !== JSON.stringify(warnings.slice().sort())) corrected.push('warnings');
    const role = started ? 'start' : ended ? 'end' : 'none';
    tx.set(reading, {
      vehicleId: rd.vehicleId, vehicleName: vanName(van), stationId: van.stationId || null, by: who.uid, byName: who.name,
      driverId: started?.driverId || ended?.driverId || van.assignedTo?.driverId || null, at: now, createdAt: now, path: rd.path,
      ...values, ai, corrected, refuel: ended ? refuel : null, tourId: started?.id || ended?.id || null, endedTourId: ended?.id || null, role,
      ...(rd.chosen ? { chosen: true } : {}),
      ...(lower ? { kmLower: { typed: odometerKm, kept: km } } : {}),
    });
    tx.update(rref, { used: true, readingId: reading.id, values, corrected });
    // The van's odometer in its record, for the mileage against the contract and the service by distance.
    const today = new Date(now).toISOString().slice(0, 10);
    if (!det.exists) tx.set(detRef, { stationId: van.stationId || null, createdAt: now, odometerKm: km, odometerAt: today, updatedAt: now, updatedByName: who.name });
    else if (!lower && Number(det.data()?.odometerKm ?? -1) <= km) tx.update(detRef, { odometerKm: km, odometerAt: today });
    // On the van for everyone at the station (km, levels, warning lights), and the km of whoever has it.
    noteDash(tx, org.collection('vehicles').doc(rd.vehicleId), van, { km, fuelPct, batteryPct, rangeKm, warnings, at: now, by: who.uid, from: 'tour', ...(rd.chosen ? { chosen: true } : {}) });
    // The managers' flag (Review), with both numbers, by account id only (drivers read the van, names.ts).
    if (lower) tx.update(org.collection('vehicles').doc(rd.vehicleId), { kmLower: { typed: odometerKm, kept: km, at: now, by: who.uid } });
    return { readingId: reading.id, tourId: started?.id || ended?.id || null, role, tour: ended || started, kmKept: lower ? km : null,
      lowVan: lower ? { name: vanName(van), stationId: van.stationId || null } : null };
  });
  const { lowVan, ...answer } = out;
  if (lowVan) await tellKmLower(who, lowVan, odometerKm, out.kmKept!).catch((e) => logger.warn('Lower km not announced', e as Error));
  return answer;
});

/** The station's fleet managers (or the owners) hear about km typed lower than the van's, with both numbers. */
async function tellKmLower(who: Who, van: { name: string; stationId: string | null }, typed: number, kept: number) {
  const bosses = await bossesOf(who.orgId, van.stationId, 'fuel', who.uid);
  return tell(bosses, (lang) => ({
    title: tr(lang, 'Odometer lower than before: {van}', { van: van.name }),
    body: tr(lang, '{name} typed {km} km; the van had {kept} km and keeps them. Check the odometer, or correct the van\'s km on its page.', { name: who.name, km: typed, kept }),
    url: '/', tag: `km-${van.name}`,
  }));
}

/* ---------- 14. Damage log: new damage and who had the van, for the driver numbers ---------- */
// Written from each reviewed check (see fleetlog.ts). The app asks for it right after a review is finished; the
// Data tab fills in any that are missing or out of date for the period it shows.

export const logReview = onCallOnce('logReview', { timeoutSeconds: 40 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const checkId = String(req.data?.checkId || '');
  if (!ID.test(checkId)) throw fail('invalid-argument', 'Unknown check.');
  const k = (await db().doc(`orgs/${who.orgId}/checks/${checkId}`).get()).data() as { stationId?: string } | undefined;
  if (!k) throw fail('not-found', 'Unknown check.');
  needStation(who, k.stationId);
  await damageLogFor(who.orgId, checkId);
  return { ok: true };
});

export const syncDamageLog = onCall({ timeoutSeconds: 120 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const since = Math.max(0, Number(req.data?.since) || 0);
  const org = db().doc(`orgs/${who.orgId}`);
  const snap = await org.collection('checks').where('createdAt', '>=', since - 86400_000).orderBy('createdAt', 'desc').limit(2000).get();
  const reviewed = snap.docs.filter((d) => {
    const x = d.data() as { stationId?: string; status?: string };
    return x.status === 'reviewed' && (who.role === 'owner' || (!!x.stationId && who.stationIds.includes(x.stationId)));
  });
  const stale: string[] = [];
  for (let i = 0; i < reviewed.length; i += 300) {
    const part = reviewed.slice(i, i + 300);
    const logs = await db().getAll(...part.map((d) => org.collection('damageLog').doc(d.id)));
    part.forEach((d, j) => {
      const at = (d.data() as { review?: { at?: number | null } }).review?.at ?? null;
      if (!logs[j].exists || (logs[j].data()?.reviewAt ?? null) !== at) stale.push(d.id);
    });
  }
  const todo = stale.slice(0, 300);
  await pool(todo, 6, (id) => damageLogFor(who.orgId, id));
  return { updated: todo.length };
});

/* ---------- 15. Records from a photo of a document ---------- */
// Owners and the station's managers photograph a van's papers (registration certificate, lease or insurance
// contract, inspection report, service invoice...) or a driver's (driving licence, employment contract, briefing
// record). The AI says what the document is and reads the details the app keeps, sorted into the record's sections
// on the phone; the person checks them before anything is saved. The photos are deleted straight after reading,
// so no copy of a licence or contract is kept. Costs are only read for owners.

// Not onCallOnce: its answer (licence fields, contract costs) must not be kept anywhere (no copy is kept).
export const readDocument = onCall(opts(180), async (req) => {
  const who = await guard(req);
  needStaff(who);
  const target = req.data?.target === 'driver' ? 'driver' : req.data?.target === 'van' ? 'van' : null;
  const id = String(req.data?.id || '');
  if (!target || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw fail('invalid-argument', 'Unknown van or person.');
  const raw = Array.isArray(req.data?.paths) ? req.data.paths : [];
  if (!raw.length || raw.length > 6) throw fail('invalid-argument', 'Send 1 to 6 photos of the document.');
  const paths: string[] = raw.map((p: unknown) => checkPath(p, `orgs/${who.orgId}/docs/${who.uid}/`));
  const org = db().doc(`orgs/${who.orgId}`);
  try {
    // Inside the try: a refused reading still deletes the photos.
    await useAi(who, 'reads');
    let about: string;
    if (target === 'van') {
      const van = (await org.collection('vehicles').doc(id).get()).data() as { name?: string; plate?: string; make?: string; model?: string; stationId?: string } | undefined;
      if (!van) throw fail('not-found', 'Unknown van.');
      needStation(who, van.stationId);
      about = `the van ${van.name || ''}${van.plate ? `, number plate ${van.plate}` : ''}${van.make || van.model ? `, a ${[van.make, van.model].filter(Boolean).join(' ')}` : ''}`;
    } else {
      const m = (await org.collection('members').doc(id).get()).data() as { name?: string; stationIds?: string[] } | undefined;
      if (!m) throw fail('not-found', 'This person isn\'t in the company any more.');
      if (who.role !== 'owner' && !(m.stationIds || []).some((st) => who.stationIds.includes(st))) throw fail('permission-denied', 'This person works at another station.');
      about = `the driver ${m.name || ''}`;
    }
    // Managers don't see costs: they aren't even asked for.
    const fields = (target === 'van' ? VAN_FIELDS : DRIVER_FIELDS).filter((f) => !f.owner || who.role === 'owner');
    const imgs = await pool(paths, 3, async (p) => fit(await download(p)));
    const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier, imgs.map((image, i) => ({ label: imgs.length > 1 ? `Page ${i + 1}` : undefined, image })),
      docPrompt(target, about, fields, imgs.length), docSchema(target, fields), 3000);
    const found = cleanFields(a.obj.fields, fields);
    const out = {
      kind: String(a.obj.documentType || 'other'), title: str(a.obj.title, 80), readable: a.obj.readable !== false,
      sameName: target === 'driver' ? String(a.obj.sameName || 'not shown') : null, notes: str(a.obj.notes, 200), fields: found,
    };
    // What it cost, for the app creator (no values: a lease contract's costs aren't for everyone who reads this).
    await org.collection('docReads').add({ by: who.uid, byName: who.name, target, kind: out.kind, pages: imgs.length, found: found.length,
      model: a.model, tier: who.tier, usage: a.usage, createdAt: Date.now() });
    return { ...out, ...(who.creator ? { usage: a.usage } : {}) };
  } finally {
    // No copy of the document is kept.
    await Promise.all(paths.map((p) => bucket().file(p).delete().catch(() => {})));
  }
});

/* ---------- 15b. The whole fleet from a file ---------- */
// Owners and fleet managers add every van of their fleet list at once (product owner, 2026-11-20): Excel, CSV, a
// PDF or photos of a printed list. readFleetFile reads it (fleetfile.ts) and answers with the vans for the person to
// check; the file is deleted straight after reading. What was read is kept on the server for a day
// (orgs/{org}/imports, server only), so addVans saves exactly that: the phone only sends which vans to add, their type
// and station, and a plate or name the person corrected. Product owner's decisions: a van already in the fleet (same
// plate) only gets the details it doesn't have yet, nothing is overwritten; vans aren't given to drivers from a file;
// a station the file names that doesn't exist yet is created by an owner; more vans than the plan has room for are
// shown before saving, and the person unticks some or takes a bigger plan. Money only for owners, as everywhere.

const IMPORT_TTL = 86_400_000;
const IMPORT_CHUNK = 200;
const MAX_IMPORT = 2000;
const importFiles = (w: Who) => `orgs/${w.orgId}/imports/${w.uid}/`;
interface KeptRow { plate: string; name: string | null; station: string | null; desc: string | null; make: string | null; model: string | null; cls: string | null; roof: string; values: Record<string, unknown> }

/** A reading of a fleet file and its rows (in parts of 200, so a list of 2,000 vans fits Firestore's size limit). */
async function dropImport(ref: R) {
  const d = (await ref.get()).data() as { chunks?: number } | undefined;
  if (!d) return;
  const b = db().batch();
  for (let i = 0; i < (d.chunks || 0); i++) b.delete(ref.collection('rows').doc(String(i)));
  b.delete(ref);
  await b.commit();
}
/** The daily clean-up: readings nobody saved. */
async function cleanImports(now = Date.now()) {
  const old = await db().collectionGroup('imports').where('until', '<', now).limit(200).get();
  await pool(old.docs, 5, (d) => dropImport(d.ref));
  return old.size;
}
const FILE_PROBLEM: Record<Problem, string> = {
  xls: N_('This is an old Excel file (.xls). Open it in Excel, save it as .xlsx or CSV, and upload that.'),
  ods: N_('Save the list as an Excel file (.xlsx) or CSV, and upload that.'),
  docx: N_('This is a Word file. Save it as a PDF and upload that.'),
  unknown: N_('This file can\'t be read. Upload an Excel file (.xlsx), a CSV, a PDF or photos of the list.'),
  empty: N_('There\'s nothing in this file.'),
  broken: N_('The file seems to be damaged. Save it again and upload it.'),
  'too-big': N_('The file is too big. Upload the list on its own, as .xlsx or CSV.'),
};
/** Stations by their name or code, as a file writes them ("Berlin Spandau", "dbe3"). */
const stationKey = (t: string | null | undefined) => (t || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '');

export const readFleetFile = onCall(opts(300), async (req) => {
  const who = await guard(req);
  needStaff(who);
  const raw = Array.isArray(req.data?.paths) ? req.data.paths : [];
  if (!raw.length || raw.length > 6) throw fail('invalid-argument', 'Send the fleet list as one file, or 1 to 6 photos of it.');
  const paths: string[] = raw.map((p: unknown) => checkPath(p, importFiles(who)));
  const fileName = str(req.data?.name, 120);
  const org = db().doc(`orgs/${who.orgId}`);
  const owner = who.role === 'owner';
  try {
    const bufs = await pool(paths, 3, download);
    const kinds = bufs.map(sniff);
    const kind = kinds.length > 1 ? (kinds.every((k) => k === 'image') ? 'image' : 'unknown') : kinds[0];
    if (!['xlsx', 'csv', 'pdf', 'image'].includes(kind)) throw fail('invalid-argument', FILE_PROBLEM[(kind in FILE_PROBLEM ? kind : 'unknown') as Problem]);
    // Inside the try: a refused reading still deletes the file.
    await useAi(who, 'reads');
    let usage = noUsage();
    let model = MODELS[who.tier].id;
    let tables: Table[];
    let more = false;
    const notes: string[] = [];
    if (kind === 'xlsx' || kind === 'csv') {
      try { tables = readTables(bufs[0], kind, fileName || 'CSV'); } catch (e) {
        if (e instanceof FileProblem) throw fail('invalid-argument', FILE_PROBLEM[e.problem]);
        throw e;
      }
    } else {
      // A PDF or photos: the AI copies the list into a table first.
      const parts: Part[] = kind === 'pdf' ? [{ pdf: bufs[0] }]
        : await pool(bufs, 3, async (b, i) => ({ label: bufs.length > 1 ? `Page ${i + 1}` : undefined, image: await fit(b) }));
      const a = await ask<{ readable?: boolean; rows?: unknown; more?: boolean; notes?: unknown }>(ANTHROPIC_API_KEY.value(), who.tier, parts,
        transcribePrompt(bufs.length, kind === 'pdf'), transcribeSchema, 32000);
      usage = addUsage(usage, a.usage); model = a.model;
      const rows = (Array.isArray(a.obj.rows) ? a.obj.rows : []).slice(0, 400)
        .map((r) => (Array.isArray(r) ? r.slice(0, 60).map((c) => String(c ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)) : []));
      if (a.obj.readable === false || rows.length < 2) throw fail('failed-precondition', 'No list of vans could be read from this. Upload the list as an Excel file or CSV, or a sharper photo.');
      tables = [{ name: fileName || (kind === 'pdf' ? 'PDF' : 'Photos'), rows }];
      more = a.obj.more === true;
      const n = str(a.obj.notes, 200);
      if (n) notes.push(n);
    }
    if (!tables.length) throw fail('invalid-argument', FILE_PROBLEM.empty);
    // Managers don't see costs: they aren't even asked for.
    const fields = fieldsFor(owner);
    const m = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier, [], mapPrompt(tables, fields), mapSchema(fields, Math.min(tables.length, 8)), 6000);
    usage = addUsage(usage, m.usage);
    const map = cleanMapping(m.obj, fields, Math.min(tables.length, 8));
    if (map.notes) notes.push(map.notes);
    const built = buildRows(tables, map, fields);
    if (!built.rows.length) throw fail('failed-precondition', 'No number plates were found in this file. Check that it lists the vans with their plates, one van per line.');
    if (built.rows.length > MAX_IMPORT) throw fail('invalid-argument', 'The file lists {n} vans. Upload at most {max} at a time.', { n: built.rows.length, max: MAX_IMPORT });

    // The van type of each model in the list: one question per model, not per van.
    const descs = [...new Map(built.rows.filter((r) => r.desc).map((r) => [descKey(r.desc), r.desc!])).entries()].slice(0, 150);
    const types = new Map<string, { make: string | null; model: string | null; cls: string | null; roof: string }>();
    if (descs.length) {
      const c = await ask<{ types?: unknown }>(ANTHROPIC_API_KEY.value(), who.tier, [], classPrompt(descs.map((d) => d[1]), CLASSES), classSchema(CLASS_IDS), 8000);
      usage = addUsage(usage, c.usage);
      for (const x of (Array.isArray(c.obj.types) ? c.obj.types : []) as { n?: unknown; make?: unknown; model?: unknown; cls?: unknown; roof?: unknown }[]) {
        const d = descs[Number(x?.n) - 1];
        if (!d) continue;
        types.set(d[0], { make: str(x.make, 40), model: str(x.model, 40), cls: CLASS_IDS.includes(String(x.cls)) ? String(x.cls) : null, roof: x.roof === 'high' || x.roof === 'low' ? x.roof : 'unknown' });
      }
    }

    // What's already in the company, and its stations.
    const [vanSnap, stSnap] = await Promise.all([org.collection('vehicles').select('plate', 'stationId', 'retired').get(), org.collection('stations').get()]);
    const have = new Map<string, { id: string; stationId: string | null; retired: boolean }>();
    for (const d of vanSnap.docs) {
      const k = plateKey(d.get('plate'));
      if (k && !have.has(k)) have.set(k, { id: d.id, stationId: d.get('stationId') || null, retired: d.get('retired') === true });
    }
    const stations = new Map<string, string>();
    for (const d of stSnap.docs) for (const t of [d.get('name'), d.get('code')]) if (stationKey(t) && !stations.has(stationKey(t))) stations.set(stationKey(t), d.id);

    const kept: KeptRow[] = built.rows.map((r) => {
      const ty = types.get(descKey(r.desc));
      return { plate: r.plate, name: r.name, station: r.station, desc: r.desc, make: ty?.make || r.make, model: ty?.model || r.model, cls: ty?.cls || null, roof: ty?.roof || 'unknown', values: r.values };
    });
    // Earlier readings by this person go: only the newest can be saved.
    const mine = await org.collection('imports').where('by', '==', who.uid).get();
    await Promise.all(mine.docs.map((d) => dropImport(d.ref)));
    const ref = org.collection('imports').doc();
    const chunks = Math.ceil(kept.length / IMPORT_CHUNK);
    const b = db().batch();
    for (let i = 0; i < chunks; i++) b.set(ref.collection('rows').doc(String(i)), { rows: kept.slice(i * IMPORT_CHUNK, (i + 1) * IMPORT_CHUNK) });
    b.set(ref, { by: who.uid, owner, fileName, kind, count: kept.length, chunks, createdAt: Date.now(), until: Date.now() + IMPORT_TTL });
    await b.commit();
    // What it cost, for the app creator (no values).
    await org.collection('docReads').add({ by: who.uid, byName: who.name, target: 'fleet', kind: `fleet list (${kind})`, pages: bufs.length, found: kept.length,
      model, tier: who.tier, usage, createdAt: Date.now() });

    return {
      importId: ref.id, kind, more, notes, noPlate: built.noPlate, twice: built.twice, drivers: built.drivers, columns: built.columns,
      rows: kept.map((r, i) => {
        const h = have.get(plateKey(r.plate));
        // A van at a station this person doesn't run: only that it's there, nothing about it.
        const elsewhere = !!h && who.role !== 'owner' && !(h.stationId && who.stationIds.includes(h.stationId));
        return { i, at: built.rows[i].at, plate: r.plate, name: r.name, station: r.station, stationId: stations.get(stationKey(r.station)) || null, desc: r.desc, make: r.make, model: r.model,
          cls: r.cls, values: r.values, have: h && !elsewhere ? h.id : null, retired: !!h && !elsewhere && h.retired, elsewhere };
      }),
      ...(who.creator ? { usage } : {}),
    };
  } finally {
    // No copy of the file is kept.
    await Promise.all(paths.map((p) => bucket().file(p).delete().catch(() => {})));
  }
});

const filled = (x: unknown) => x != null && x !== '' && !(Array.isArray(x) && !x.length);

export const addVans = onCallOnce('addVans', { timeoutSeconds: 300, memory: '1GiB' }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const org = db().doc(`orgs/${who.orgId}`);
  const importId = String(req.data?.importId || '');
  const ref = ID.test(importId) ? org.collection('imports').doc(importId) : null;
  const meta = ref ? (await ref.get()).data() as { by?: string; until?: number; chunks?: number } | undefined : undefined;
  if (!ref || !meta || meta.by !== who.uid || (meta.until || 0) < Date.now()) throw fail('not-found', 'This reading of the file has run out. Upload the file again.');
  const rows: KeptRow[] = [];
  for (let i = 0; i < (meta.chunks || 0); i++) rows.push(...(((await ref.collection('rows').doc(String(i)).get()).data()?.rows || []) as KeptRow[]));
  const picks = (Array.isArray(req.data?.vans) ? req.data.vans : []) as { i?: unknown; cls?: unknown; stationId?: unknown; newStation?: unknown; plate?: unknown; name?: unknown }[];
  if (!picks.length || picks.length > MAX_IMPORT) throw fail('invalid-argument', 'Tick the vans to add first.');
  const owner = who.role === 'owner';

  const [vanSnap, stSnap, orgDoc] = await Promise.all([org.collection('vehicles').get(), org.collection('stations').get(), org.get()]);
  const stationIds = new Set(stSnap.docs.map((d) => d.id));
  const byName = new Map<string, string>();
  for (const d of stSnap.docs) for (const t of [d.get('name'), d.get('code')]) if (stationKey(t) && !byName.has(stationKey(t))) byName.set(stationKey(t), d.id);
  const vans = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (const d of vanSnap.docs) { const k = plateKey(d.get('plate')); if (k && !vans.has(k)) vans.set(k, d); }

  // Each van checked before anything is written: one wrong van stops them all, with its plate.
  const newStations = new Map<string, string>();
  const seen = new Set<string>();
  const todo = picks.map((p) => {
    const row = rows[Number(p?.i)];
    if (!Number.isInteger(Number(p?.i)) || !row) throw fail('invalid-argument', 'This reading of the file has run out. Upload the file again.');
    const plate = tidyPlate(typeof p.plate === 'string' && p.plate.trim() ? p.plate : row.plate);
    if (!plate) throw fail('invalid-argument', 'This number plate isn\'t right: {plate}.', { plate: String(p.plate || row.plate).slice(0, 20) });
    const k = plateKey(plate);
    if (seen.has(k)) throw fail('invalid-argument', '{plate} is in the list twice.', { plate });
    seen.add(k);
    const name = typeof p.name === 'string' ? p.name.trim().slice(0, 60) || null : row.name;
    const there = vans.get(k);
    if (there) return { row, plate, name, there, cls: null as string | null, stationId: null as string | null, station: null as string | null };
    const cls = String(p.cls || '');
    if (!CLASS_IDS.includes(cls)) throw fail('invalid-argument', 'Pick the type of {plate}.', { plate });
    // A station there is, or one the file names (by name or code); a station that doesn't exist yet only by an owner.
    let stationId = typeof p.stationId === 'string' && stationIds.has(p.stationId) ? p.stationId : null;
    const nm = stationId ? null : str(p.newStation, 40);
    if (!stationId && !nm) throw fail('invalid-argument', 'Pick the station of {plate}.', { plate });
    if (nm) stationId = byName.get(stationKey(nm)) || null;
    if (stationId) needStation(who, stationId, N_('You can only add vans to your own station.'));
    else if (!owner) throw fail('permission-denied', 'Only the fleet owner adds stations.');
    else if (!newStations.has(stationKey(nm))) newStations.set(stationKey(nm), nm!);
    return { row, plate, name, there: null, cls, stationId, station: stationId ? null : nm };
  });

  // Room on the plan for the new vans (the app shows it before saving; firestore.rules hold the same limit).
  const fresh = todo.filter((x) => !x.there);
  const max = (orgDoc.data()?.billing as { vans?: number | null } | undefined)?.vans;
  if (max != null && !who.creator && fresh.length) {
    const room = Math.max(0, max - (await countFleet(who.orgId)));
    if (fresh.length > room) throw fail('resource-exhausted', 'The plan has room for {n} more vans. Untick some, or choose a bigger plan.', { n: room });
  }

  const now = Date.now();
  const writes: { ref: R; data: Record<string, unknown>; update?: boolean }[] = [];
  // New stations first (owners only, checked above).
  const madeStations: string[] = [];
  for (const [k, nm] of newStations) {
    const st = org.collection('stations').doc();
    byName.set(k, st.id);
    madeStations.push(nm);
    writes.push({ ref: st, data: { name: nm, code: '', createdAt: now } });
  }
  let added = 0, filledVans = 0, unchanged = 0, elsewhere = 0;
  const detailsOf = new Map<string, Record<string, unknown>>(), costsOf = new Map<string, Record<string, unknown>>();
  const theirs = todo.filter((x) => x.there).map((x) => x.there!.id);
  for (let i = 0; i < theirs.length; i += 300) {
    const part = theirs.slice(i, i + 300);
    const [ds, cs] = await Promise.all([
      db().getAll(...part.map((id) => org.collection('vehicleDetails').doc(id))),
      owner ? db().getAll(...part.map((id) => org.collection('vehicleCosts').doc(id))) : Promise.resolve([]),
    ]);
    ds.forEach((d) => { if (d.exists) detailsOf.set(d.id, d.data()!); });
    cs.forEach((d) => { if (d.exists) costsOf.set(d.id, d.data()!); });
  }
  for (const x of todo) {
    const { facts, details, costs } = splitValues(x.row.values, owner);
    const due = Object.fromEntries(Object.entries(details).filter(([k]) => k.startsWith('due.')).map(([k, v]) => [k.slice(4), v]));
    const top = Object.fromEntries(Object.entries(details).filter(([k]) => !k.startsWith('due.')));
    if (x.there) {
      const van = x.there.data();
      if (!owner && !(van.stationId && who.stationIds.includes(van.stationId))) { elsewhere++; continue; }
      // Only what the van doesn't have yet: nothing is overwritten (product owner, 2026-11-20).
      const vPatch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(facts)) if (!filled(van[k])) vPatch[k] = v;
      if (!filled(van.name) && x.name) vPatch.name = x.name;
      if (!filled(van.make) && x.row.make) vPatch.make = x.row.make;
      if (!filled(van.model) && x.row.model) vPatch.model = x.row.model;
      const cur = detailsOf.get(x.there.id);
      const dPatch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(top)) if (!filled(cur?.[k])) dPatch[k] = v;
      for (const [k, v] of Object.entries(due)) if (!filled((cur?.due as Record<string, unknown> | undefined)?.[k])) dPatch[`due.${k}`] = v;
      const curC = costsOf.get(x.there.id);
      const cPatch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(costs)) if (!filled(curC?.[k])) cPatch[k] = v;
      if (!Object.keys(vPatch).length && !Object.keys(dPatch).length && !Object.keys(cPatch).length) { unchanged++; continue; }
      filledVans++;
      const vid = x.there.id;
      if (Object.keys(vPatch).length) writes.push({ ref: x.there.ref, data: vPatch, update: true });
      if (Object.keys(dPatch).length) {
        if (cur) writes.push({ ref: org.collection('vehicleDetails').doc(vid), data: { ...dPatch, updatedAt: now, updatedByName: who.name }, update: true });
        else writes.push({ ref: org.collection('vehicleDetails').doc(vid), data: { ...top, due, stationId: van.stationId ?? null, createdAt: now, updatedAt: now, updatedByName: who.name } });
      }
      if (Object.keys(cPatch).length) {
        if (curC) writes.push({ ref: org.collection('vehicleCosts').doc(vid), data: { ...cPatch, updatedAt: now, updatedByName: who.name }, update: true });
        else writes.push({ ref: org.collection('vehicleCosts').doc(vid), data: { ...costs, createdAt: now, updatedAt: now, updatedByName: who.name } });
      }
      continue;
    }
    const stationId = x.stationId || byName.get(stationKey(x.station))!;
    const van = org.collection('vehicles').doc();
    added++;
    writes.push({ ref: van, data: {
      name: x.name || '', plate: x.plate, cls: x.cls, roof: x.row.roof === 'high' || x.row.roof === 'low' ? x.row.roof : 'unknown', slideL: 'unknown', slideR: 'unknown', rear: 'unknown',
      make: x.row.make || null, model: x.row.model || null, scanId: null, stationId, createdAt: now, createdBy: who.uid, ...facts,
    } });
    if (Object.keys(top).length || Object.keys(due).length) {
      writes.push({ ref: org.collection('vehicleDetails').doc(van.id), data: { ...top, due, stationId, createdAt: now, updatedAt: now, updatedByName: who.name } });
    }
    if (Object.keys(costs).length) writes.push({ ref: org.collection('vehicleCosts').doc(van.id), data: { ...costs, createdAt: now, updatedAt: now, updatedByName: who.name } });
  }
  for (let i = 0; i < writes.length; i += 400) {
    const b = db().batch();
    for (const w of writes.slice(i, i + 400)) { if (w.update) b.update(w.ref, w.data); else b.set(w.ref, w.data); }
    await b.commit();
  }
  if (added) await countFleet(who.orgId);
  await dropImport(ref).catch(() => {});
  logger.info('Vans added from a file', { orgId: who.orgId, by: who.uid, added, filled: filledVans, unchanged, elsewhere, stations: madeStations.length });
  return { added, filled: filledVans, unchanged, elsewhere, stations: madeStations };
});

/* ---------- 16. Refuel, wash and parts ---------- */
// Refuelling and washing (anyone who works at the van's station) and buying parts (owners and the station's
// managers). Each attempt is a record in orgs/{org}/purchases, written only here and never deleted, whether it
// finished, was refused or was given up. It starts with a photo of the dashboard. For refuelling and washing, the
// van's fuel card is then checked from a photo: the quick model reads the last 4 digits, and anything but a clear
// match is read again by a stronger model before the driver is stopped. The card photo is deleted straight away
// (it could be someone's own bank card); only the last 4 digits are kept. A card that isn't the van's, or no card,
// stops the driver: the station's managers get a notification and allow or refuse it. Then the receipt: the AI
// reads it, the driver confirms the numbers, and the managers get a notification with the details and anything
// that looks wrong (flags; they never block).

type BuyStatus = 'open' | 'waiting' | 'refused' | 'done' | 'cancelled';
interface BuyDoc {
  kind: BuyKind; status: BuyStatus; vehicleId: string; vehicleName: string; plate: string | null; stationId: string | null;
  vanFuel: string | null; tankL: number | null; by: string; byName: string; role: Role; notTheirVan: boolean;
  dash: { path: string; at: number; ai: ReturnType<typeof dashValues> | null; confidence: number | null; readable: boolean; issue: string | null; done: boolean; chosen?: boolean };
  lastKm: number | null;
  card: { needed: boolean; expected: string | null; result: 'match' | 'mismatch' | 'unclear' | 'missing' | null; read: Omit<CardRead, 'confidence' | 'issue' | 'isCard'> | null; tries: number; why: string | null; expired: boolean | null; at: number | null;
    whyT?: string; whyV?: Record<string, string | number>; /** The last card photo checked (deleted; its name answers a repeat). */ photo?: string };
  decision: { allow: boolean; by: string; byName: string; at: number; note: string } | null;
  receipt: { path: string; at: number; ai: Receipt } | null;
  parts: string[]; note: string | null; createdAt: number;
  /** The photo of the card, the receipt or the parts was chosen, not taken (test photos); the dashboard's has its own. */
  chosen?: boolean;
}
const OPEN_BUY: BuyStatus[] = ['open', 'waiting', 'refused'];
/** After this an open one counts as left behind (the app's STALE_BUY in components/buy.tsx). */
const BUY_STALE_MS = 6 * 3600_000;
const buyPath = (w: Who) => `orgs/${w.orgId}/buys/${w.uid}/`;

/** Who hears about it: the station's fleet managers, or the owners where the station has none (parts: the owners). */
async function bossesOf(orgId: string, stationId: string | null, kind: BuyKind, except: string) {
  const org = db().doc(`orgs/${orgId}`);
  type P = { uid: string; name: string; phone: string | null };
  const toP = (d: FirebaseFirestore.QueryDocumentSnapshot): P => {
    const x = d.data() as { name?: string; phone?: string };
    return { uid: d.id, name: x.name || 'Fleet manager', phone: typeof x.phone === 'string' && x.phone.trim() ? x.phone.trim() : null };
  };
  if (kind !== 'parts' && stationId) {
    const ms = (await org.collection('members').where('stationIds', 'array-contains', stationId).get()).docs
      .filter((d) => d.data().role === 'manager' && d.id !== except);
    if (ms.length) return ms.map(toP);
  }
  return (await org.collection('members').where('role', 'in', ['owner', 'admin']).get()).docs.filter((d) => d.id !== except).map(toP);
}
async function tell(people: { uid: string }[], msg: Note | ((lang: string) => Note)) {
  const n = await Promise.all(people.map((x) => notify(x.uid, msg).catch(() => 0)));
  return n.reduce((a, b) => a + b, 0);
}

async function loadBuy(org: R, id: unknown) {
  const sid = String(id || '');
  if (!ID.test(sid)) throw fail('invalid-argument', 'Unknown refuel.');
  const ref = org.collection('purchases').doc(sid);
  const snap = await ref.get();
  if (!snap.exists) throw fail('not-found', 'Unknown refuel.');
  return { ref, p: snap.data() as BuyDoc };
}
/** Only the person who started it takes its photos. */
async function myBuy(org: R, who: Who, id: unknown) {
  const x = await loadBuy(org, id);
  if (x.p.by !== who.uid) throw fail('permission-denied', 'Only the person who started it can carry on with it.');
  return x;
}
async function logBuyRead(org: R, who: Who, purchaseId: string, step: string, model: string, usage: Usage, extra: object = {}) {
  await org.collection('buyReads').add({ purchaseId, step, by: who.uid, byName: who.name, model, tier: who.tier, usage, createdAt: Date.now(), ...extra }).catch(() => {});
}

async function buyStart(who: Who, org: R, d: Record<string, unknown>) {
  const kind = BUY_KINDS.includes(d.kind as BuyKind) ? (d.kind as BuyKind) : null;
  if (!kind) throw fail('invalid-argument', 'Refuel, wash or parts?');
  if (kind === 'parts') needStaff(who);
  const vehicleId = String(d.vehicleId || '');
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const path = checkPath(d.path, buyPath(who));
  const chosen = d.chosen === true;
  if (chosen) await needTestPhotos(who.orgId);
  const van = (await org.collection('vehicles').doc(vehicleId).get()).data() as VanDoc | undefined;
  if (!van) throw fail('not-found', 'Unknown van.');
  needStation(who, van.stationId);
  if (van.retired) throw fail('failed-precondition', 'This van is retired.');
  if (kind === 'fuel' && van.fuel === 'electric') throw fail('failed-precondition', 'Electric vans are charged, not refuelled.');
  // Drivers refuel and wash only while they have a van (blind test, 26 Nov 2026, cause 2; ROLES.md). Fleet managers
  // and owners refuel any van of their station.
  if (who.role === 'driver' && van.assignedTo?.driverId !== who.uid
    && (await org.collection('vehicles').where('assignedTo.driverId', '==', who.uid).limit(1).get()).empty) {
    throw fail('permission-denied', 'You don\'t have a van. Refuelling and washing are for drivers with a van: ask your fleet manager.');
  }
  const det = (await org.collection('vehicleDetails').doc(vehicleId).get()).data() as { fuelCard?: string; odometerKm?: number } | undefined;
  const expected = kind === 'parts' ? null : cardDigits(det?.fuelCard);
  // Named after its dashboard photo, so the same photo sent again (the phone didn't get the answer, maybe while the
  // first call was still running) finds the same purchase instead of starting a second one.
  const ref = org.collection('purchases').doc(`${(path.split('/').pop() || '').replace(/\.jpg$/i, '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30)}-${who.uid}`.slice(0, 64));
  const answer = (x: BuyDoc) => ({ id: ref.id, needsCard: !!x.card.needed, lastKm: x.lastKm ?? null });
  const before = await ref.get();
  if (before.exists && (before.data() as BuyDoc).by === who.uid) return answer(before.data() as BuyDoc);
  // One at a time: anything this person left half done is closed (and stays in the history). One that waits for a
  // fleet manager's answer isn't: no second one until it's answered or cancelled (blind test, 26 Nov 2026, cause 2).
  const now = Date.now();
  const left = (await org.collection('purchases').where('by', '==', who.uid).orderBy('createdAt', 'desc').limit(10).get()).docs
    .filter((x) => OPEN_BUY.includes(x.data().status) && x.id !== ref.id);
  const waits = left.find((x) => x.data().status === 'waiting' && now - Number(x.data().createdAt || 0) < BUY_STALE_MS);
  if (waits) throw fail('failed-precondition', 'Your fleet manager hasn\'t answered about {van} yet. Wait for the answer, or cancel that one first.', { van: String(waits.data().vehicleName || '') });
  await Promise.all(left.map((x) => x.ref.update({ status: 'cancelled', cancel: { by: who.uid, byName: who.name, at: now, reason: N_('Started another one') }, updatedAt: now })));

  // The photo must be there; the AI reads it in a second call (dash) while the driver already takes the card photo.
  try { await bucket().file(path).getMetadata(); } catch { throw fail('not-found', 'The dashboard photo is missing. Take it again.'); }
  const dash: BuyDoc['dash'] = { path, at: now, ai: null, confidence: null, readable: false, issue: null, done: false, ...(chosen ? { chosen: true } : {}) };
  const doc: BuyDoc & Record<string, unknown> = {
    kind, status: 'open', vehicleId, vehicleName: vanName(van), plate: van.plate || null, stationId: van.stationId || null, model: modelOf(van),
    vanFuel: van.fuel || null, tankL: van.tankL ?? null, by: who.uid, byName: who.name, role: who.role,
    // Who has the van by account id only: the buyer reads this record (names.ts).
    vanDriverId: van.assignedTo?.driverId || null,
    notTheirVan: who.role === 'driver' && !!van.assignedTo && van.assignedTo.driverId !== who.uid,
    dash, lastKm: vanKmOf(van, det),
    card: { needed: !!expected, expected, result: null, read: null, tries: 0, why: null, expired: null, at: null },
    decision: null, receipt: null, parts: [], note: null, flags: [], corrected: [],
    odometerKm: null, fuelPct: null, litres: null, total: null, currency: null, merchant: null, cancel: null,
    createdAt: now, updatedAt: now, doneAt: null,
  };
  try {
    await ref.create(doc);
  } catch (e) {
    // Created by the same call meanwhile (an overlapping repeat): that one.
    const now2 = (await ref.get()).data() as BuyDoc | undefined;
    if (now2 && now2.by === who.uid) return answer(now2);
    throw e;
  }
  return answer(doc);
}

/** The AI reads the dashboard photo (odometer, fuel gauge). If it can't, the driver types the numbers at the end. */
async function buyDash(who: Who, org: R, d: Record<string, unknown>) {
  const { ref, p } = await myBuy(org, who, d.id);
  const out = (x: BuyDoc['dash']) => ({ values: x.ai, readable: x.readable, confidence: x.confidence, issue: x.issue });
  if (p.dash.done) return out(p.dash);
  const img = await fit(await download(p.dash.path));
  let dash: BuyDoc['dash'] = { ...p.dash, done: true, issue: 'The AI couldn\'t read it.' };
  try {
    const van = { name: p.vehicleName, make: null, model: (p as unknown as { model?: string | null }).model || null, fuel: p.vanFuel as VanDoc['fuel'] };
    const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier, [{ image: img }], dashPrompt(van), dashSchema, 700);
    const values = dashValues(a.obj);
    dash = { ...p.dash, done: true, ai: values, confidence: numIn(a.obj.confidence, 0, 1), readable: a.obj.readable !== false && values.odometerKm != null, issue: str(a.obj.issue, 200) };
    await logBuyRead(org, who, ref.id, 'dash', a.model, a.usage);
  } catch (e) {
    // At the pump the driver carries on: the odometer is typed in at the end instead.
    logger.warn('Dashboard not read for a refuel', { message: String((e as Error)?.message || e) });
  }
  await ref.update({ dash, updatedAt: Date.now() });
  return out(dash);
}

/** The answer a card photo got, for a repeat of the same photo. */
async function cardRepeat(who: Who, p: BuyDoc): Promise<Record<string, unknown>> {
  const why = { why: p.card.why, whyT: p.card.whyT, whyV: p.card.whyV };
  if (p.card.result === 'match') return { result: 'match', ...why };
  if (p.card.result && p.card.result !== 'missing') {
    const bosses = await bossesOf(who.orgId, p.stationId, p.kind, who.uid);
    return { result: p.card.result, ...why, people: bosses.map(({ name, phone }) => ({ name, phone })) };
  }
  return { result: 'retake', ...why };
}

async function buyCard(who: Who, org: R, d: Record<string, unknown>) {
  const { ref, p } = await myBuy(org, who, d.id);
  // The same card photo again (the phone lost the answer and tried again, maybe while the first was still being
  // read): the answer it got the first time, never a second reading over it.
  const photo = d.missing !== true && d.path ? String(d.path) : null;
  const again = async () => {
    if (!photo) return null;
    const cur = (await ref.get()).data() as BuyDoc;
    return cur.card.photo === photo ? cardRepeat(who, cur) : null;
  };
  return orDone(again, () => buyCardRun(who, org, d, ref, p));
}
async function buyCardRun(who: Who, org: R, d: Record<string, unknown>, ref: FirebaseFirestore.DocumentReference, p: BuyDoc): Promise<Record<string, unknown>> {
  if (p.status !== 'open' || !p.card.needed || p.card.result === 'match' || p.decision) throw fail('failed-precondition', 'The card was already checked.');
  const expected = p.card.expected!;
  const chosen = d.chosen === true && d.missing !== true;
  const mark = chosen ? { chosen: true } : {};
  // Writes a photo's outcome, unless that photo's outcome was written meanwhile (an overlapping repeat): then that one.
  const settle = (photo: string | null, patch: Record<string, unknown>) => db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as BuyDoc;
    if (photo && cur.card.photo === photo) return cur;
    tx.update(ref, patch);
    return null;
  });
  const stop = async (result: 'mismatch' | 'unclear' | 'missing', why: Said, read: CardRead | null, tries: number, photo: string | null = null) => {
    const now = Date.now();
    const keep = read ? { kind: read.kind, issuer: read.issuer, last4: read.last4, plate: read.plate, expiry: read.expiry } : null;
    const was = await settle(photo, { status: 'waiting', card: { ...p.card, result, read: keep, tries, why: why.text, whyT: why.t, whyV: why.v, expired: read ? expired(read.expiry, now) : null, at: now, ...(photo ? { photo } : {}) }, ...mark, updatedAt: now });
    if (was) return cardRepeat(who, was);
    const bosses = await bossesOf(who.orgId, p.stationId, p.kind, who.uid);
    const van = vanName({ plate: p.plate, name: p.vehicleName });
    await tell(bosses, (lang) => ({
      title: result === 'missing' ? tr(lang, 'Stop: {van}, no fuel card', { van }) : result === 'unclear' ? tr(lang, 'Stop: {van}, card not checked', { van })
        : tr(lang, 'Stop: {van}, not the van\'s card', { van }),
      body: p.kind === 'wash' ? tr(lang, '{name} is at the car wash. {why} Allow or refuse the wash.', { name: p.byName, why: tr(lang, why.t, why.v) })
        : tr(lang, '{name} is at the pump. {why} Allow or refuse the refuel.', { name: p.byName, why: tr(lang, why.t, why.v) }),
      url: `/buy/${ref.id}`, tag: `buy-${ref.id}`,
    }));
    return { result, why: why.text, whyT: why.t, whyV: why.v, people: bosses.map(({ name, phone }) => ({ name, phone })) };
  };
  if (d.missing === true) return stop('missing', said('{name} has no fuel card for the van.', { name: p.byName }), null, p.card.tries);
  const path = checkPath(d.path, buyPath(who));
  try {
    // Inside the try: a refused photo of a card is deleted too.
    if (chosen) await needTestPhotos(who.orgId);
    const img = await fit(await download(path), 1600, 1600);
    const t0 = Date.now();
    const prompt = cardPrompt({ name: p.vehicleName, plate: p.plate });
    const a1 = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), 'quick', [{ image: img }], prompt, cardSchema, 300);
    let read = cleanCard(a1.obj);
    let v = cardVerdict(expected, read);
    const models = [a1.model];
    let usage = a1.usage;
    if (v.result !== 'match') {
      // Never stop a driver on one quick reading: a stronger model reads it again.
      const a2 = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier === 'complex' ? 'complex' : 'default', [{ image: img }], prompt, cardSchema, 300);
      const read2 = cleanCard(a2.obj);
      const v2 = cardVerdict(expected, read2);
      if (v2.result !== 'unclear' || v.result === 'unclear') { read = read2; v = v2; }
      models.push(a2.model);
      usage = addUsage(usage, a2.usage);
    }
    const ms = Date.now() - t0;
    await logBuyRead(org, who, ref.id, 'card', models.join(' + '), usage, { result: v.result, ms });
    const tries = p.card.tries + 1;
    if (v.result === 'unclear' && tries < 3) {
      const was = await settle(path, { 'card.tries': tries, 'card.why': v.why.text, 'card.whyT': v.why.t, 'card.whyV': v.why.v, 'card.photo': path, ...mark, updatedAt: Date.now() });
      if (was) return cardRepeat(who, was);
      return { result: 'retake', why: v.why.text, whyT: v.why.t, whyV: v.why.v, ...(who.creator ? { ms, usage } : {}) };
    }
    if (v.result === 'match') {
      const now = Date.now();
      const was = await settle(path, { card: { ...p.card, result: 'match', read: { kind: read.kind, issuer: read.issuer, last4: read.last4, plate: read.plate, expiry: read.expiry },
        tries, why: v.why.text, whyT: v.why.t, whyV: v.why.v, expired: expired(read.expiry, now), at: now, photo: path }, ...mark, updatedAt: now });
      if (was) return cardRepeat(who, was);
      return { result: 'match', why: v.why.text, whyT: v.why.t, whyV: v.why.v, ...(who.creator ? { ms, usage } : {}) };
    }
    return { ...(await stop(v.result, v.result === 'unclear' ? said('The card couldn\'t be read after {n} photos.', { n: tries }) : v.why, read, tries, path)), ...(who.creator ? { ms, usage } : {}) };
  } finally {
    // No copy of the card is kept.
    await bucket().file(path).delete().catch(() => {});
  }
}

async function buyDecide(who: Who, org: R, d: Record<string, unknown>) {
  const { ref } = await loadBuy(org, d.id);
  const allow = d.allow === true;
  const note = clean(d.note, 300);
  const p = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as BuyDoc;
    if (!staffAt(who, cur.stationId)) throw fail('permission-denied', 'Only the station\'s fleet managers and owners decide this.');
    // Nobody allows their own, except owners, and the app creator trying both sides from one sign-in (Who.claim).
    if (cur.by === who.uid && who.role !== 'owner' && !who.claim) throw fail('failed-precondition', 'Someone else has to allow your own.');
    if (cur.status !== 'waiting') throw fail('failed-precondition', cur.status === 'cancelled' ? 'It was cancelled.' : 'It was already decided.');
    tx.update(ref, { status: allow ? 'open' : 'refused', decision: { allow, by: who.uid, byName: who.name, at: Date.now(), note }, updatedAt: Date.now() });
    return cur;
  });
  const wash = p.kind === 'wash', van = vanName({ plate: p.plate, name: p.vehicleName }), name = who.name, quote = note ? ` "${note}"` : '';
  const notified = await tell([{ uid: p.by }], (lang) => ({
    title: allow ? (wash ? tr(lang, 'Wash allowed: {van}', { van }) : tr(lang, 'Refuel allowed: {van}', { van }))
      : wash ? tr(lang, 'Wash refused: {van}', { van }) : tr(lang, 'Refuel refused: {van}', { van }),
    body: (allow ? (wash ? tr(lang, '{name} allowed it. Wash the van, then take the photo of the receipt.', { name }) : tr(lang, '{name} allowed it. Fill up, then take the photo of the receipt.', { name }))
      : wash ? tr(lang, '{name} refused it. Don\'t wash the van: cancel it in the app.', { name }) : tr(lang, '{name} refused it. Don\'t fill up: cancel it in the app.', { name })) + quote,
    url: `/buy/${ref.id}`, tag: `buy-${ref.id}`,
  }));
  return { ok: true, notified };
}

async function buyReceipt(who: Who, org: R, d: Record<string, unknown>) {
  const { ref, p } = await myBuy(org, who, d.id);
  // The same receipt photo again (the phone lost the answer and tried again): what was read the first time.
  if (p.receipt && d.path && p.receipt.path === String(d.path)) {
    return { receipt: p.receipt.ai, litres: p.kind === 'fuel' ? fuelLitres(p.receipt.ai, p.vanFuel) : null };
  }
  if (p.status !== 'open') throw fail('failed-precondition', p.status === 'waiting' ? 'Wait for your fleet manager first.' : 'This one is closed.');
  if (p.card.needed && p.card.result !== 'match' && !p.decision?.allow) throw fail('failed-precondition', 'Check the fuel card first.');
  const path = checkPath(d.path, buyPath(who));
  const chosen = d.chosen === true;
  if (chosen) await needTestPhotos(who.orgId);
  let parts: string[] = [], note: string | null = null;
  if (p.kind === 'parts') {
    const raw = Array.isArray(d.parts) ? d.parts : [];
    if (!raw.length || raw.length > 6) throw fail('invalid-argument', 'Take 1 to 6 photos of the parts.');
    parts = raw.map((x: unknown) => checkPath(x, buyPath(who)));
    note = clean(d.note, 1000);
    if (note.length < 5) throw fail('invalid-argument', 'Say why the parts were needed.');
  }
  const img = await fit(await download(path));
  const a = await ask<Record<string, unknown>>(ANTHROPIC_API_KEY.value(), who.tier, [{ image: img }],
    receiptPrompt(p.kind, { name: p.vehicleName, plate: p.plate, fuel: p.vanFuel }), receiptSchema, 2000);
  const r = cleanReceipt(a.obj);
  await ref.update({ receipt: { path, at: Date.now(), ai: r }, parts, note, ...(chosen ? { chosen: true } : {}), updatedAt: Date.now() });
  await logBuyRead(org, who, ref.id, 'receipt', a.model, a.usage);
  return { receipt: r, litres: p.kind === 'fuel' ? fuelLitres(r, p.vanFuel) : null, ...(who.creator ? { usage: a.usage } : {}) };
}

async function buyFinish(who: Who, org: R, d: Record<string, unknown>) {
  const { ref, p } = await myBuy(org, who, d.id);
  if (p.status !== 'open') throw fail('failed-precondition', 'This one is closed.');
  if (!p.receipt) throw fail('failed-precondition', 'Take the photo of the receipt first.');
  const v = (d.values || {}) as Record<string, unknown>;
  const n = (x: unknown) => (x == null || x === '' ? null : Number(x));
  const odometerKm = n(v.odometerKm);
  if (odometerKm == null || !Number.isFinite(odometerKm) || odometerKm > 3_000_000) throw fail('invalid-argument', 'Enter the odometer reading in km.');
  if (odometerKm <= 0) throw fail('invalid-argument', KM_ZERO);
  // The km never go down: lower than the van's is asked again; typed lower, it's saved with a flag for the manager
  // and the van keeps its km (noteDash).
  const vanKm = vanKmOf((await org.collection('vehicles').doc(p.vehicleId).get()).data() as VanDoc | undefined,
    (await org.collection('vehicleDetails').doc(p.vehicleId).get()).data());
  if (vanKm != null && odometerKm < vanKm && d.typed !== true) throw fail('failed-precondition', KM_LOW, { km: vanKm });
  const fuelPct = p.kind === 'fuel' ? n(v.fuelPct) : null;
  if (fuelPct != null && (!Number.isFinite(fuelPct) || fuelPct < 0 || fuelPct > 100)) throw fail('invalid-argument', 'The fuel level is a percentage from 0 to 100.');
  const litres = p.kind === 'fuel' ? n(v.litres) : null;
  if (p.kind === 'fuel' && (litres == null || !Number.isFinite(litres) || litres <= 0 || litres > 1000)) throw fail('invalid-argument', 'Enter the litres from the receipt.');
  const total = n(v.total);
  if (total == null || !Number.isFinite(total) || total < 0 || total >= 100_000) throw fail('invalid-argument', 'Enter the total from the receipt.');
  const r2 = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100);
  const vals = { odometerKm: Math.round(odometerKm), fuelPct: fuelPct == null ? null : Math.round(fuelPct * 10) / 10, litres: r2(litres), total: r2(total)! };
  const ai = { odometerKm: p.dash.ai?.odometerKm ?? null, fuelPct: p.dash.ai?.fuelPct ?? null, litres: p.kind === 'fuel' ? fuelLitres(p.receipt.ai, p.vanFuel) : null, total: p.receipt.ai.total };
  const corrected = (Object.keys(vals) as (keyof typeof vals)[]).filter((k) => (k !== 'fuelPct' || p.kind === 'fuel') && (k !== 'litres' || p.kind === 'fuel') && (ai[k] ?? null) !== vals[k]);
  const flags: Flag[] = purchaseFlags({
    kind: p.kind, byName: p.byName, vanFuel: p.vanFuel, tankL: p.tankL, fuelPct: vals.fuelPct, odometerKm: vals.odometerKm, lastKm: vanKm ?? p.lastKm,
    litres: vals.litres, total: vals.total, createdAt: p.createdAt, notTheirVan: p.notTheirVan,
    card: p.card.needed ? { needed: true, expected: p.card.expected, result: p.card.result, expired: p.card.expired, plate: p.card.read?.plate || null } : null,
    vanPlate: p.plate, decision: p.decision ? { allow: p.decision.allow, byName: p.decision.byName } : null, receipt: p.receipt.ai,
  });
  const now = Date.now();
  const currency = p.receipt.ai.currency || 'EUR';
  await ref.update({ status: 'done', doneAt: now, updatedAt: now, ...vals, currency, merchant: p.receipt.ai.merchant, flags, corrected });
  // The van's odometer in its record (only ever up); its latest dashboard and the km of whoever has it.
  const detRef = org.collection('vehicleDetails').doc(p.vehicleId);
  const vref = org.collection('vehicles').doc(p.vehicleId);
  await db().runTransaction(async (tx) => {
    const det = await tx.get(detRef);
    const van = (await tx.get(vref)).data() as VanDoc | undefined;
    const today = new Date(now).toISOString().slice(0, 10);
    // Lower than the van's km, from a photo or from its record (a service, typed in): the van keeps them (blind test,
    // 23 Dec 2026: only the last photo's counted, so the van went down to what was typed).
    const has = vanKmOf(van, det.data());
    const lower = has != null && vals.odometerKm < has;
    const km = lower ? has : vals.odometerKm;
    if (!det.exists) tx.set(detRef, { stationId: p.stationId, createdAt: now, odometerKm: km, odometerAt: today, updatedAt: now, updatedByName: who.name });
    else if (Number(det.data()?.odometerKm ?? -1) <= vals.odometerKm) tx.update(detRef, { odometerKm: vals.odometerKm, odometerAt: today });
    const read = p.dash.ai;
    if (van && lower) tx.update(vref, { kmLower: { typed: vals.odometerKm, kept: has, at: now, by: p.by } });
    if (van) noteDash(tx, vref, van, {
      km, fuelPct: p.kind === 'fuel' ? afterRefuel(vals.fuelPct, vals.litres, p.tankL) : read?.fuelPct ?? null,
      batteryPct: read?.batteryPct ?? null, rangeKm: p.kind === 'fuel' ? null : read?.rangeKm ?? null, warnings: read?.warnings || [],
      at: p.dash.at, by: p.by, from: p.kind, ...(p.dash.chosen ? { chosen: true } : {}),
    });
  });
  const bosses = await bossesOf(who.orgId, p.stationId, p.kind, who.uid);
  const notified = await tell(bosses, (lang) => ({ ...doneMessage(lang, { kind: p.kind, vehicleName: p.vehicleName, plate: p.plate, byName: p.byName, odometerKm: vals.odometerKm, litres: vals.litres,
    total: vals.total, currency, merchant: p.receipt!.ai.merchant, note: p.note, flags }), url: `/buy/${ref.id}`, tag: `buy-${ref.id}` }));
  return { flags, notified };
}

async function buyCancel(who: Who, org: R, d: Record<string, unknown>) {
  const { ref, p } = await loadBuy(org, d.id);
  if (p.by !== who.uid && !staffAt(who, p.stationId)) throw fail('permission-denied', 'Only the person who started it, or the station\'s fleet manager, can cancel it.');
  if (!OPEN_BUY.includes(p.status)) throw fail('failed-precondition', p.status === 'done' ? 'It\'s already finished.' : 'It\'s already cancelled.');
  const now = Date.now();
  await ref.update({ status: 'cancelled', cancel: { by: who.uid, byName: who.name, at: now, reason: clean(d.reason, 200) || null }, updatedAt: now });
  return { ok: true };
}

/** The people to call about it (the station's fleet managers, or the owners): names and phone numbers. */
async function buyContacts(who: Who, org: R, d: Record<string, unknown>) {
  const { p } = await loadBuy(org, d.id);
  if (p.by !== who.uid && !staffAt(who, p.stationId)) throw fail('permission-denied', 'Not yours.');
  return { people: (await bossesOf(who.orgId, p.stationId, p.kind, p.by)).map(({ name, phone }) => ({ name, phone })) };
}

export const purchase = onCallOnce('purchase', { ...opts(120), secrets: [ANTHROPIC_API_KEY, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  const org = db().doc(`orgs/${who.orgId}`);
  const d = (req.data || {}) as Record<string, unknown>;
  switch (d.action) {
    case 'start': return buyStart(who, org, d);
    case 'dash': return buyDash(who, org, d);
    case 'card': return buyCard(who, org, d);
    case 'decide': return buyDecide(who, org, d);
    case 'receipt': return buyReceipt(who, org, d);
    case 'finish': return buyFinish(who, org, d);
    case 'cancel': return buyCancel(who, org, d);
    case 'contacts': return buyContacts(who, org, d);
    default: throw fail('invalid-argument', 'Unknown step.');
  }
});

/* ---------- 17. Checks for drivers ---------- */
// Owners and fleet managers ask drivers to check things on their van (the oil level, the cargo area…), how often and
// on which vans (routine). The driver who has the van does it (routineDone): fine, or a problem with a note, with a
// photo where the check asks for one. What's due is kept on each van (routines.ts); drivers are reminded and the
// fleet managers told when it's still not done (routineSweep, every half hour).

const routineName = (lang: string, r: { key: string | null; name: string }) => (r.key ? tr(lang, r.key) : r.name);
const vanLabel = (v: { name: string; plate?: string | null }) => vanName(v);

export const routine = onCallOnce('routine', { timeoutSeconds: 60 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const d = (req.data || {}) as Record<string, unknown>;
  const org = db().doc(`orgs/${who.orgId}`);
  const col = org.collection('routines');
  const id = d.id == null ? null : String(d.id);
  if (id != null && !ID.test(id)) throw fail('invalid-argument', 'Unknown check.');
  const old = id ? (await col.doc(id).get()).data() as Omit<Routine, 'id'> | undefined : undefined;
  if (id && !old) throw fail('not-found', 'This check was removed.');
  // Managers change their station's checks; checks for every station are the owners'.
  const mayChange = (stationId: string | null) => who.role === 'owner' || (!!stationId && who.stationIds.includes(stationId));
  if (old && !mayChange(old.stationId)) throw fail('permission-denied', 'Only the fleet owner changes checks for every station.');
  if (d.action === 'delete') {
    if (!id) throw fail('invalid-argument', 'Unknown check.');
    await col.doc(id).delete();
    await refreshTodo(org, null);
    return { ok: true };
  }
  if (d.action !== 'save') throw fail('invalid-argument', 'Unknown step.');
  const key = typeof d.key === 'string' && (SUGGESTIONS as readonly string[]).includes(d.key) ? d.key : null;
  const name = key || clean(d.name, 60);
  if (name.length < 2) throw fail('invalid-argument', 'Give the check a name.');
  const how = d.how as How;
  if (!HOWS.includes(how)) throw fail('invalid-argument', 'Choose how often.');
  const days = how === 'days' ? Math.round(Number(d.days)) : null;
  if (how === 'days' && !(days! >= 2 && days! <= 6)) throw fail('invalid-argument', 'Every 2 to 6 days.');
  const stationId = d.stationId == null ? null : String(d.stationId);
  if (stationId == null ? who.role !== 'owner' : !mayChange(stationId)) throw fail('permission-denied', 'Choose your station.');
  let vans: Routine['vans'];
  if (d.vans === 'all' || d.vans === 'electric') vans = d.vans;
  else if (Array.isArray(d.vans) && d.vans.length && d.vans.length <= 300 && d.vans.every((x) => typeof x === 'string' && ID.test(x))) {
    const ids = Array.from(new Set(d.vans as string[]));
    const docs = await Promise.all(ids.map((x) => org.collection('vehicles').doc(x).get()));
    for (const v of docs) {
      if (!v.exists) throw fail('not-found', 'One of the vans was removed.');
      if (stationId && v.data()?.stationId !== stationId) throw fail('invalid-argument', 'Choose vans of that station.');
      needStation(who, v.data()?.stationId);
    }
    vans = ids;
  } else throw fail('invalid-argument', 'Choose the vans.');
  if (!id && (await col.count().get()).data().count >= 60) throw fail('resource-exhausted', 'That\'s a lot of checks already. Remove one first.');
  const now = Date.now();
  const doc = { key, name, how, days, vans, stationId, photo: d.photo === true, updatedAt: now, updatedBy: who.uid, updatedByName: who.name };
  const ref = id ? col.doc(id) : col.doc();
  if (id) await ref.update(doc);
  else await ref.set({ ...doc, createdAt: now, createdBy: who.uid, createdByName: who.name });
  await refreshTodo(org, null);
  return { id: ref.id };
});

export const routineDone = onCallOnce('routineDone', { timeoutSeconds: 60, secrets: [WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req);
  const d = (req.data || {}) as Record<string, unknown>;
  const vehicleId = String(d.vehicleId || ''), routineId = String(d.routineId || '');
  if (!ID.test(vehicleId) || !ID.test(routineId)) throw fail('invalid-argument', 'Unknown check.');
  // The phone names the record, so a repeat (it lost the answer and tried again) isn't recorded twice.
  const doneId = d.id == null || d.id === '' ? null : String(d.id);
  if (doneId && !ID.test(doneId)) throw fail('invalid-argument', 'Unknown check.');
  const org = db().doc(`orgs/${who.orgId}`);
  const ok = d.ok !== false;
  const note = clean(d.note, 500);
  if (!ok && note.length < 3) throw fail('invalid-argument', 'Say what\'s wrong.');
  const path = d.path == null || d.path === '' ? null : checkPath(d.path, `orgs/${who.orgId}/routines/${who.uid}/`);
  const chosen = !!path && d.chosen === true;
  if (chosen) await needTestPhotos(who.orgId);
  if (path && !(await bucket().file(path).exists())[0]) throw fail('not-found', 'The photo didn\'t upload. Take it again.');
  const rules = await loadRoutines(org);
  const r = rules.find((x) => x.id === routineId);
  if (!r) throw fail('not-found', 'This check was removed.');
  if (r.photo && !path) throw fail('invalid-argument', 'This check needs a photo.');
  const vref = org.collection('vehicles').doc(vehicleId);
  const now = Date.now();
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(vref);
    const ref = doneId ? org.collection('routineDone').doc(doneId) : org.collection('routineDone').doc();
    const before = doneId ? await tx.get(ref) : null;
    if (!snap.exists) throw fail('not-found', 'This van was removed.');
    const van = snap.data() as VanForRoutines & { name: string; plate?: string };
    needStation(who, van.stationId);
    if (van.assignedTo?.driverId !== who.uid && !staffAt(who, van.stationId)) {
      throw fail('permission-denied', 'The driver who has this van does its checks (or the station\'s fleet manager).');
    }
    // Recorded already (a repeat): the same person, check and van, or it isn't theirs to name.
    if (before?.exists) {
      const b = before.data() as { by?: string; routineId?: string; vehicleId?: string };
      if (b.by !== who.uid || b.routineId !== routineId || b.vehicleId !== vehicleId) throw fail('invalid-argument', 'Unknown check.');
      return { id: ref.id, todo: van.todo || [], van: { name: vanName(van), plate: van.plate || null, stationId: van.stationId || null }, again: true };
    }
    if (!applies(r, vehicleId, van)) throw fail('failed-precondition', 'This check isn\'t for this van.');
    const last: Last = { at: now, by: who.uid, ok, note: note || null, ...(chosen ? { chosen: true } : {}) };
    const routines = { ...(van.routines || {}), [routineId]: last };
    const todo = vanTodo(rules, vehicleId, { ...van, routines }, now);
    tx.set(ref, {
      routineId, key: r.key, name: r.name, vehicleId, vehicleName: vanName(van), plate: van.plate || '', stationId: van.stationId || null,
      by: who.uid, byName: who.name, driverId: van.assignedTo?.driverId || null, assignmentId: van.assignedTo?.assignmentId || null,
      ok, note: note || null, path, ...(chosen ? { chosen: true } : {}), at: now, createdAt: now,
    });
    tx.update(vref, { [`routines.${routineId}`]: last, todo });
    return { id: ref.id, todo, van: { name: vanName(van), plate: van.plate || null, stationId: van.stationId || null }, again: false };
  });
  // A problem goes to the station's fleet managers (or the owners) at once.
  let notified = 0;
  if (!ok && !out.again) {
    const bosses = await bossesOf(who.orgId, out.van.stationId, 'wash', who.uid);
    notified = await tell(bosses, (lang) => ({
      title: tr(lang, 'Problem: {check}, {van}', { check: routineName(lang, r), van: vanLabel(out.van) }),
      body: tr(lang, '{name}: {note}', { name: who.name, note }),
      url: `/vehicle/${vehicleId}`, tag: `routine-${vehicleId}-${routineId}`,
    }));
  }
  return { id: out.id, todo: out.todo, notified };
});

/**
 * What's due on every van again (a new day), and the reminders: the driver an hour after a check fell due, the
 * station's fleet managers after three, once each, between 06:00 and 20:00 German time.
 */
export async function sweepRoutines(now = Date.now()) {
  let reminded = 0, told = 0;
  for (const o of (await db().collection('orgs').get()).docs) {
    if ((await o.ref.collection('routines').limit(1).get()).empty) continue;
    const vans = await refreshTodo(o.ref, null, now);
    for (const v of vans) {
      const a = v.van.assignedTo;
      if (!a) continue;
      for (const t of v.todo) {
        const due = nagsDue(t, now);
        if (!due.driver && !due.staff) continue;
        const nref = o.ref.collection('routineNags').doc(`${t.id}_${v.id}_${t.period}`.replace(/[^A-Za-z0-9_:.-]/g, '-').slice(0, 300));
        const nag = (await nref.get()).data() as { driverAt?: number; staffAt?: number } | undefined;
        const patch: Record<string, number> = {};
        if (due.driver && !nag?.driverAt) {
          await notify(a.driverId, (lang) => ({
            title: tr(lang, '{check}: {van}', { check: routineName(lang, t), van: vanLabel(v) }),
            body: tr(lang, 'Not done yet. Open the van in the app and do it now.'),
            url: `/vehicle/${v.id}`, tag: `routine-${v.id}-${t.id}`,
          })).catch(() => 0);
          patch.driverAt = now; reminded++;
        }
        if (due.staff && !nag?.staffAt) {
          // The van keeps who has it by account id only (names.ts): the name for the managers comes from the names.
          const driverName = (await nameOf(o.ref, a.driverId)) || (a as { driverName?: string }).driverName || '';
          await tell(await bossesOf(o.id, v.stationId, 'wash', a.driverId), (lang) => ({
            title: tr(lang, '{check} not done: {van}', { check: routineName(lang, t), van: vanLabel(v) }),
            body: tr(lang, '{name} has the van and hasn\'t done it yet.', { name: driverName }),
            url: `/vehicle/${v.id}`, tag: `routine-${v.id}-${t.id}`,
          }));
          patch.staffAt = now; told++;
        }
        if (Object.keys(patch).length) await nref.set({ ...patch, vehicleId: v.id, routineId: t.id, period: t.period, ...(nag ? {} : { createdAt: now }) }, { merge: true });
      }
    }
  }
  return { reminded, told };
}

export const routineSweep = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Europe/Berlin', secrets: [WEBPUSH_KEYS], timeoutSeconds: 300 }, async () => {
  const r = await sweepRoutines();
  logger.info('Checks for drivers', r);
});

/** The same, now (the app creator; the emulator tests pass a time). */
export const routineSweepNow = onCall({ timeoutSeconds: 300, secrets: [WEBPUSH_KEYS] }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const at = process.env.FUNCTIONS_EMULATOR === 'true' && typeof req.data?.now === 'number' ? req.data.now : Date.now();
  return sweepRoutines(at);
});

/* ---------- 17a. Service history and the TÜV (service.ts) ---------- */
// Owners and the station's fleet managers record each service, tyre change, brake job, repair or TÜV of a van with
// its km and cost (product owner, 2026-11-20). Kept for good: never deleted, a correction keeps what was there before.
// The van's record follows: odometer, last service, the next TÜV, service and tyre dates. A month before the TÜV
// runs out the station's fleet managers (or the owners) get a notification, once per date (serviceSweep).

type ServiceDoc = ServiceInput & {
  vehicleId: string; vehicleName: string; plate: string; stationId: string | null; by: string; byName: string; createdAt: number;
  updatedAt?: number; edits?: { at: number; by: string; byName: string; was: Record<string, unknown> }[];
};
const MAX_EDITS = 30;
/** How far below the van's last known odometer a new entry may be (the garage read it before the last photo). */
const LOW_KM = 1000;

export const service = onCallOnce('service', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const d = (req.data || {}) as Record<string, unknown>;
  const org = db().doc(`orgs/${who.orgId}`);
  const id = String(d.id || '');
  if (!ID.test(id)) throw fail('invalid-argument', 'Unknown service.');
  const today = dayOf(Date.now());
  const read = (x: Record<string, unknown>, fix: boolean) => {
    try { return readService(x, today, { fix }); } catch (e) { if (e instanceof Bad) throw fail('invalid-argument', e.t, e.v); throw e; }
  };
  const ref = org.collection('services').doc(id);
  const now = Date.now();

  if (d.action === 'fix') {
    return db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw fail('not-found', 'This service isn\'t there any more.');
      const old = snap.data() as ServiceDoc;
      needStation(who, old.stationId);
      const x = read({ ...d, kind: old.kind }, true);
      const was: Record<string, unknown> = {}, set: Record<string, unknown> = {};
      for (const k of FIXABLE) {
        if (JSON.stringify(old[k] ?? null) !== JSON.stringify(x[k] ?? null)) { was[k] = old[k] ?? null; set[k] = x[k] ?? null; }
      }
      if (!Object.keys(set).length) return { id, unchanged: true };
      if ((old.edits || []).length >= MAX_EDITS) throw fail('resource-exhausted', 'This service was corrected many times already. Add a new one instead.');
      tx.update(ref, { ...set, updatedAt: now, updatedBy: who.uid, updatedByName: who.name, edits: FieldValue.arrayUnion({ at: now, by: who.uid, byName: who.name, was }) });
      return { id, changed: Object.keys(set) };
    });
  }
  if (d.action !== 'add') throw fail('invalid-argument', 'Unknown step.');
  const vehicleId = String(d.vehicleId || '');
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const x = read(d, false);
  const vref = org.collection('vehicles').doc(vehicleId);
  const dref = org.collection('vehicleDetails').doc(vehicleId);
  // Filled in from an appointment: it's marked done with this service (when it's still booked for this van).
  const apptId = d.appointmentId == null ? null : String(d.appointmentId);
  if (apptId != null && !ID.test(apptId)) throw fail('invalid-argument', 'Unknown appointment.');
  const aref = apptId ? org.collection('serviceAppointments').doc(apptId) : null;
  const out = await db().runTransaction(async (tx) => {
    const [v, before, det, appt] = await Promise.all([tx.get(vref), tx.get(ref), tx.get(dref), aref ? tx.get(aref) : Promise.resolve(null)]);
    if (!v.exists) throw fail('not-found', 'This van was removed.');
    const van = v.data() as { name: string; plate?: string; stationId?: string | null };
    needStation(who, van.stationId);
    // Recorded already (the phone sent it again): the same answer. Someone else's id: not theirs to use.
    if (before.exists) {
      const b = before.data() as ServiceDoc;
      if (b.by !== who.uid || b.vehicleId !== vehicleId) throw fail('invalid-argument', 'Unknown service.');
      return { id, again: true, applied: [] as string[] };
    }
    // Far fewer km than the van already had on or before that day is a typo (an older entry may have fewer).
    const odo = det.data()?.odometerKm, odoAt = det.data()?.odometerAt;
    if (typeof odo === 'number' && typeof odoAt === 'string' && x.day >= odoAt && x.km < odo - LOW_KM) {
      throw fail('invalid-argument', 'The van already had {km} km on {date}. Check the km, or correct the odometer under Details.', { km: odo, date: odoAt.split('-').reverse().join('.') });
    }
    const doc: ServiceDoc = {
      ...x, vehicleId, vehicleName: vanName(van), plate: van.plate || '', stationId: van.stationId || null,
      by: who.uid, byName: who.name, createdAt: now, edits: [],
    };
    const a = appt?.exists ? (appt.data() as ApptDoc) : null;
    const fromAppt = a && a.status === 'booked' && a.vehicleId === vehicleId;
    tx.set(ref, fromAppt ? { ...doc, appointmentId: apptId } : doc);
    // Done: the appointment says so and links to the service. One that was cancelled or done meanwhile stays as it is.
    if (fromAppt) tx.update(aref!, { status: 'done', serviceId: id, doneAt: now, doneBy: who.uid, doneByName: who.name, remindAt: null });
    const patch = detailsPatch(det.exists ? det.data() : undefined, x, id);
    const meta = { updatedAt: now, updatedByName: who.name };
    if (det.exists) {
      if (Object.keys(patch).length) tx.update(dref, { ...patch, ...meta });
    } else {
      // A van without a record yet gets one, with its station (like the app makes it). "due.hu" becomes due: { hu }.
      const nested: Record<string, Record<string, unknown>> = { due: {} }, top: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(patch)) {
        const [a, b] = k.split('.');
        if (b) (nested[a] ||= {})[b] = val; else top[k] = val;
      }
      tx.set(dref, { ...top, ...nested, stationId: van.stationId || null, createdAt: now, ...meta });
    }
    return { id, again: false, appointmentDone: !!fromAppt, applied: Object.keys(patch).filter((k) => k.startsWith('due.') && patch[k] != null).map((k) => k.slice(4)) };
  });
  // Done: the van no longer shows it to drivers.
  if (apptId && 'appointmentDone' in out && out.appointmentDone) await syncGarageVisit(org, vehicleId);
  return out;
});

/* ---------- 17b. Service appointments (service.ts) ---------- */
// Not every service is done on the spot (product owner, 2026-11-23): owners and the station's fleet managers book an
// appointment at the garage, move it or cancel it, and get a reminder the time they chose before (a day by default).
// When it's done, filling in the service from it (service, with appointmentId) marks it done. Never deleted: a move
// keeps what it was before and who moved it; a cancelled one stays, as cancelled.

type ApptDoc = ApptInput & {
  vehicleId: string; vehicleName: string; plate: string; stationId: string | null;
  status: 'booked' | 'done' | 'cancelled'; remindAt: number | null; remindedAt?: number | null;
  by: string; byName: string; createdAt: number;
  changes?: { at: number; by: string; byName: string; was: Record<string, unknown> }[];
  serviceId?: string; doneAt?: number; doneBy?: string; doneByName?: string;
  cancelledAt?: number; cancelledBy?: string; cancelledByName?: string; reason?: string | null;
};
const MAX_MOVES = 30;

/**
 * The van's next garage visit that drivers may see (vehicles/{id}.garageVisit), from its booked appointments: kept
 * by the server after every booking, move, cancel and done. Drivers read the van, not the appointments.
 */
async function syncGarageVisit(org: R, vehicleId: string) {
  const rows = await org.collection('serviceAppointments').where('vehicleId', '==', vehicleId).where('status', '==', 'booked').get();
  const next = nextVisit(rows.docs.map((d) => ({ ...(d.data() as ApptDoc), id: d.id })), Date.now());
  const vref = org.collection('vehicles').doc(vehicleId);
  const now = (await vref.get()).data()?.garageVisit ?? null;
  if (JSON.stringify(now) !== JSON.stringify(next)) await vref.update({ garageVisit: next }).catch(() => {});
}

export const appointment = onCallOnce('appointment', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const d = (req.data || {}) as Record<string, unknown>;
  const org = db().doc(`orgs/${who.orgId}`);
  const id = String(d.id || '');
  if (!ID.test(id)) throw fail('invalid-argument', 'Unknown appointment.');
  const ref = org.collection('serviceAppointments').doc(id);
  const now = Date.now();
  const read = () => {
    try { return readAppointment(d, now); } catch (e) { if (e instanceof Bad) throw fail('invalid-argument', e.t, e.v); throw e; }
  };

  if (d.action === 'book') {
    const vehicleId = String(d.vehicleId || '');
    if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
    const x = read();
    const vref = org.collection('vehicles').doc(vehicleId);
    return db().runTransaction(async (tx) => {
      const [v, before] = await Promise.all([tx.get(vref), tx.get(ref)]);
      if (!v.exists) throw fail('not-found', 'This van was removed.');
      const van = v.data() as { name: string; plate?: string; stationId?: string | null; retired?: boolean };
      needStation(who, van.stationId);
      // Booked already (the phone sent it again): the same answer. Someone else's id: not theirs to use.
      if (before.exists) {
        const b = before.data() as ApptDoc;
        if (b.by !== who.uid || b.vehicleId !== vehicleId) throw fail('invalid-argument', 'Unknown appointment.');
        return { id, again: true, remindAt: b.remindAt };
      }
      if (van.retired) throw fail('failed-precondition', 'This van is retired.');
      const remindAt = remindAtFor(x.at, x.remind, now);
      const doc: ApptDoc = {
        ...x, vehicleId, vehicleName: vanName(van), plate: van.plate || '', stationId: van.stationId || null,
        status: 'booked', remindAt, remindedAt: null, by: who.uid, byName: who.name, createdAt: now, changes: [],
      };
      tx.set(ref, doc);
      return { id, again: false, remindAt };
    }).then(async (r) => { await syncGarageVisit(org, vehicleId); return r; });
  }

  if (d.action !== 'move' && d.action !== 'cancel') throw fail('invalid-argument', 'Unknown step.');
  let vanId = '';
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw fail('not-found', 'This appointment isn\'t there any more.');
    const old = snap.data() as ApptDoc;
    needStation(who, old.stationId);
    vanId = old.vehicleId;
    if (old.status === 'done') throw fail('failed-precondition', 'This appointment is done already: the service was filled in.');
    if (old.status === 'cancelled') {
      if (d.action === 'cancel') return { id, unchanged: true };
      throw fail('failed-precondition', 'This appointment was cancelled. Book a new one.');
    }
    if ((old.changes || []).length >= MAX_MOVES) throw fail('resource-exhausted', 'This appointment was changed many times already. Cancel it and book a new one.');
    if (d.action === 'cancel') {
      const reason = typeof d.reason === 'string' && d.reason.trim() ? d.reason.trim().slice(0, 300) : null;
      tx.update(ref, { status: 'cancelled', remindAt: null, cancelledAt: now, cancelledBy: who.uid, cancelledByName: who.name, reason });
      return { id, cancelled: true };
    }
    // Moved (or its details changed): what it was before is kept with who changed it; the reminder follows the new time.
    const x = read();
    const was: Record<string, unknown> = {}, set: Record<string, unknown> = {};
    for (const k of APPT_FIELDS) {
      if (JSON.stringify(old[k] ?? null) !== JSON.stringify(x[k] ?? null)) { was[k] = old[k] ?? null; set[k] = x[k] ?? null; }
    }
    if (!Object.keys(set).length) return { id, unchanged: true, remindAt: old.remindAt };
    const timeChanged = 'day' in set || 'time' in set || 'remind' in set;
    const remindAt = timeChanged ? remindAtFor(x.at, x.remind, now) : old.remindAt;
    tx.update(ref, {
      ...set, at: x.at, remindAt, ...(timeChanged ? { remindedAt: null } : {}),
      updatedAt: now, changes: FieldValue.arrayUnion({ at: now, by: who.uid, byName: who.name, was }),
    });
    return { id, changed: Object.keys(set), remindAt };
  });
  if (vanId) await syncGarageVisit(org, vanId);
  return out;
});

/** "Tue, 25.11., 09:30": an appointment's time in the reader's language, in German time. */
function apptWhen(lang: string, at: number) {
  const o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' };
  try { return new Intl.DateTimeFormat(lang, o).format(at); } catch { return new Intl.DateTimeFormat('en', o).format(at); }
}

/**
 * The appointment reminders due now: the station's fleet managers (the owners where it has none) and whoever booked
 * it, if they're still in the company. Claimed in a transaction first (the reminder is cleared), so two runs never
 * send it twice; a move sets a new one. Demo companies are left out.
 */
export async function sweepAppointments(now = Date.now()) {
  let appointments = 0, told = 0;
  for (const o of (await db().collection('orgs').get()).docs) {
    if (o.data().demo === true) continue;
    const due = await o.ref.collection('serviceAppointments').where('remindAt', '<=', now).get();
    for (const ad of due.docs) {
      const a = await db().runTransaction(async (tx) => {
        const x = (await tx.get(ad.ref)).data() as ApptDoc | undefined;
        if (!x || x.status !== 'booked' || x.remindAt == null || x.remindAt > now) return null;
        tx.update(ad.ref, { remindAt: null, remindedAt: now });
        return x;
      });
      if (!a) continue;
      const people = await bossesOf(o.id, a.stationId || null, 'wash', a.by);
      const booker = await o.ref.collection('members').doc(a.by).get();
      const role = booker.data()?.role as string | undefined;
      const stations = (booker.data()?.stationIds || []) as string[];
      if (booker.exists && (role === 'owner' || role === 'admin' || (role === 'manager' && (!a.stationId || stations.includes(a.stationId))))) {
        people.push({ uid: a.by, name: a.byName, phone: null });
      }
      const name = vanName({ name: a.vehicleName, plate: a.plate });
      const n = await tell(people, (lang) => {
        const what = a.kind === 'other' && a.name ? a.name : tr(lang, SERVICE_NAME[a.kind as Exclude<ApptInput['kind'], 'other'>] || 'Service and oil change');
        const when = apptWhen(lang, a.at);
        return {
          title: tr(lang, 'Service appointment: {van}', { van: name }),
          body: a.garage ? tr(lang, '{what} at {garage}, {when}.', { what, garage: a.garage, when }) : tr(lang, '{what}, {when}.', { what, when }),
          url: `/vehicle/${a.vehicleId}?tab=service`, tag: `appt-${ad.id}`,
        };
      });
      await ad.ref.update({ remindedTo: people.length, told: n });
      appointments++; told += n;
    }
  }
  return { appointments, told };
}

export const appointmentSweep = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Europe/Berlin', secrets: [WEBPUSH_KEYS], timeoutSeconds: 300, retryCount: 1 }, async () => {
  const r = await sweepAppointments();
  if (r.appointments) logger.info('Appointment reminders', r);
});

/** The same, now (the app creator; the emulator tests pass a time). */
export const appointmentSweepNow = onCall({ timeoutSeconds: 300, secrets: [WEBPUSH_KEYS] }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const at = process.env.FUNCTIONS_EMULATOR === 'true' && typeof req.data?.now === 'number' ? req.data.now : Date.now();
  return sweepAppointments(at);
});

/** "März 2027": the sticker's month in the reader's language. */
function monthName(lang: string, day: string) {
  const [y, m] = day.split('-').map(Number);
  const at = Date.UTC(y, m - 1, 15);
  try { return new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at); }
  catch { return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at); }
}

/**
 * The TÜV reminders: every van whose TÜV runs out within a month (or already has) and wasn't reminded about for
 * that date. Its station's fleet managers get it (the owners where the station has none). Retired vans and demo
 * companies are left out. Claimed in a transaction first, so two runs never send it twice.
 */
export async function sweepService(now = Date.now()) {
  const today = dayOf(now);
  const upTo = huQueryUpTo(today);
  let vans = 0, told = 0;
  for (const o of (await db().collection('orgs').get()).docs) {
    if (o.data().demo === true) continue;
    const due = await o.ref.collection('vehicleDetails').where('due.hu', '<=', upTo).get();
    for (const dd of due.docs) {
      const hu = String((dd.data().due as { hu?: unknown } | undefined)?.hu || '');
      if (!huRemindNow(hu, today)) continue;
      const van = (await o.ref.collection('vehicles').doc(dd.id).get()).data() as { name?: string; plate?: string; stationId?: string | null; retired?: boolean } | undefined;
      if (!van || van.retired) continue;
      const nref = o.ref.collection('serviceNags').doc(`hu_${dd.id}_${hu}`);
      const mine = await db().runTransaction(async (tx) => {
        if ((await tx.get(nref)).exists) return false;
        tx.create(nref, { kind: 'hu', vehicleId: dd.id, hu, at: now });
        return true;
      });
      if (!mine) continue;
      const name = vanName({ name: van.name || '', plate: van.plate });
      const over = monthEnd(hu) < today;
      const bosses = await bossesOf(o.id, van.stationId || null, 'wash', '');
      const n = await tell(bosses, (lang) => ({
        title: over ? tr(lang, 'TÜV overdue: {van}', { van: name }) : tr(lang, 'TÜV due: {van}', { van: name }),
        body: over
          ? tr(lang, 'The TÜV of {van} ran out at the end of {month}. Book the inspection now.', { van: name, month: monthName(lang, hu) })
          : tr(lang, 'The TÜV of {van} runs out at the end of {month}. Book the inspection now.', { van: name, month: monthName(lang, hu) }),
        url: `/vehicle/${dd.id}?tab=service`, tag: `hu-${dd.id}`,
      }));
      await nref.update({ people: bosses.length, told: n });
      vans++; told += n;
    }
  }
  return { vans, told };
}

export const serviceSweep = onSchedule({ schedule: '7 8 * * *', timeZone: 'Europe/Berlin', secrets: [WEBPUSH_KEYS], timeoutSeconds: 300, retryCount: 1 }, async () => {
  const r = await sweepService();
  logger.info('TÜV reminders', r);
});

/** The same, now (the app creator; the emulator tests pass a time). */
export const serviceSweepNow = onCall({ timeoutSeconds: 300, secrets: [WEBPUSH_KEYS] }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const at = process.env.FUNCTIONS_EMULATOR === 'true' && typeof req.data?.now === 'number' ? req.data.now : Date.now();
  return sweepService(at);
});

/* ---------- Website: the request form on fratius.com ---------- */
// Reached through Firebase Hosting (/api/signup on the website), so it's the same origin as the page. Stores the
// request where only the server and the Firebase console read it (siteRequests; the rules let no app user in),
// emails it to info@fratius.com and a welcome to the person (in the website's language) when SMTP_URL is set, and
// tells the app creator with a notification.
// Spam: a hidden field, a minimum time on the page, and a daily limit per connection (a one-way code of the IP
// address that changes every day; the address itself isn't kept) and for everyone together.
export const websiteSignup = onRequest({ timeoutSeconds: 30, memory: '256MiB', maxInstances: 3, concurrency: 20, secrets: [SMTP_URL, WEBPUSH_KEYS] }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'Send the form from the website.' }); return; }
  const body: unknown = req.body;
  if (looksAutomated(body)) { res.json({ ok: true }); return; }
  const r = readSignup(body);
  if (!r.ok) { res.status(400).json({ error: r.error }); return; }

  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || 'unknown';
  const limits = db().collection('siteLimits');
  const mine = limits.doc(connectionKey(ip, day)), all = limits.doc(`day-${day}`);
  const allowed = await db().runTransaction(async (tx) => {
    const [a, b] = await Promise.all([tx.get(mine), tx.get(all)]);
    if ((a.data()?.n || 0) >= PER_CONNECTION || (b.data()?.n || 0) >= PER_DAY) return false;
    tx.set(mine, { n: FieldValue.increment(1), day, at: now }, { merge: true });
    tx.set(all, { n: FieldValue.increment(1), day, at: now }, { merge: true });
    return true;
  });
  // Yesterday's counters aren't needed any more.
  limits.where('day', '<', day).limit(100).get().then((q) => Promise.all(q.docs.map((d) => d.ref.delete()))).catch(() => {});
  if (!allowed) { res.status(429).json({ error: `Too many requests today. Write to ${SIGNUP_TO} instead.` }); return; }

  const ref = db().collection('siteRequests').doc();
  await ref.set({ ...r.req, status: 'new', source: 'website', createdAt: now, mailed: false, welcomed: false });

  // Two emails: the request to the team (reply goes to the person), and a welcome to the person (reply goes to us).
  let mailed = false, welcomed = false;
  const smtp = (SMTP_URL.value() || '').trim();
  if (smtp && smtp !== 'none') {
    const from = decodeURIComponent((smtp.match(/^smtps?:\/\/([^:@/]+)/) || [])[1] || '') || SIGNUP_TO;
    const transport = nodemailer.createTransport(smtp);
    const mail = signupMail(r.req, ref.id);
    const welcome = welcomeMail(r.req);
    const [toUs, toThem] = await Promise.allSettled([
      transport.sendMail({ from: `Fratius website <${from}>`, to: SIGNUP_TO, replyTo: r.req.email, subject: mail.subject, text: mail.text }),
      transport.sendMail({ from: `Fratius <${from}>`, to: r.req.email, replyTo: SIGNUP_TO, subject: welcome.subject, text: welcome.text, html: welcome.html }),
    ]);
    const why = (x: PromiseSettledResult<unknown>) => (x.status === 'rejected' ? String((x.reason as Error)?.message || x.reason) : '');
    mailed = toUs.status === 'fulfilled';
    welcomed = toThem.status === 'fulfilled';
    if (!mailed) logger.error('Website request not emailed', { id: ref.id, message: why(toUs) });
    if (!welcomed) logger.error('Welcome email not sent', { id: ref.id, message: why(toThem) });
    await ref.update({ mailed, welcomed });
  }
  const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
  await Promise.all(creators.map((uid) => notify(uid, {
    title: `Website request: ${r.req.company}`,
    body: `${PLANS[r.req.plan]} · ${r.req.vans} vans · ${r.req.firstName} ${r.req.lastName}, ${r.req.email}`,
    url: '/', tag: `site-${ref.id}`,
  }).catch(() => 0)));
  logger.info('Website request', { id: ref.id, plan: r.req.plan, vans: r.req.vans, mailed, welcomed });
  res.json({ ok: true });
});


/* ---------- 17. Deleting your own account (App Store and Google Play require it in the app) ---------- */
// Decided by the product owner: the login, the profile (name, phone, Transporter ID on the membership) and the
// phone notifications are deleted; the companies keep their records with the person's name (assignments,
// walk-arounds, checks, refuels, the driver record), because they are the van history the company relies on.
// An owner hands the company over first (makes someone else owner). An owner who is the only member closes the
// company with the account; a demo company they made goes with it.

type AccountOutcome = 'leave' | 'close' | 'blocked';
interface AccountCompany { id: string; name: string; role: Role; outcome: AccountOutcome; demo: boolean }

/** What deleting this person's account does in each company they belong to. */
async function accountPlan(uid: string): Promise<AccountCompany[]> {
  const u = (await db().doc(`users/${uid}`).get()).data() || {};
  const ids = [...new Set([...(Array.isArray(u.orgIds) ? u.orgIds : []), ...(typeof u.orgId === 'string' ? [u.orgId] : [])])]
    .filter((x): x is string => typeof x === 'string' && ID.test(x));
  const out: AccountCompany[] = [];
  for (const id of ids) {
    const org = db().doc(`orgs/${id}`);
    const [o, m] = await Promise.all([org.get(), org.collection('members').doc(uid).get()]);
    if (!o.exists || !m.exists) continue;
    const role: Role = ['owner', 'admin'].includes(m.data()?.role) ? 'owner' : m.data()?.role === 'manager' ? 'manager' : 'driver';
    const demo = o.data()?.demo === true;
    const name = String(o.data()?.name || '');
    let outcome: AccountOutcome = 'leave';
    if (demo && o.data()?.createdBy === uid) outcome = 'close';
    else if (role === 'owner' && !demo) {
      const others = (await org.collection('members').limit(500).get()).docs.filter((d) => d.id !== uid);
      if (others.some((d) => ['owner', 'admin'].includes(d.data().role))) outcome = 'leave';
      else outcome = others.length ? 'blocked' : 'close';
    }
    out.push({ id, name, role, outcome, demo });
  }
  return out;
}

export const deleteAccount = onCall({ timeoutSeconds: 300, memory: '512MiB', secrets: [STRIPE_SECRET_KEY] }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw fail('unauthenticated', 'Sign in again, then try again.');
  if (req.auth?.token?.creator === true) throw fail('failed-precondition', 'The app creator\'s account can\'t be deleted in the app.');
  const plan = await accountPlan(uid);
  // First the question "what would happen?", for the confirmation screen.
  if (req.data?.check === true) return { companies: plan };
  // The password was entered again just now (the app signs in again before asking), so a phone left unlocked
  // can't delete someone's account.
  const authAt = Number(req.auth?.token?.auth_time || 0) * 1000;
  if (!authAt || Date.now() - authAt > 10 * 60_000) throw fail('unauthenticated', 'Enter your password again to delete your account.');
  const blocked = plan.filter((c) => c.outcome === 'blocked');
  if (blocked.length) {
    throw fail('failed-precondition', 'You own {companies}. Make another person fleet owner there first (People, the person, Role), then delete your account.', { companies: blocked.map((c) => c.name).join(', ') });
  }
  for (const c of plan) {
    // A demo company they made goes; a real company whose only member they are is closed, with its records kept
    // (product owner, 2026-11-26; blind test, cause 2b): its plan stops now, and only the app creator sees it.
    if (c.outcome === 'close') {
      await endPlan(c.id);
      if (c.demo) { await deleteCompany(c.id); continue; }
      await closeCompany(c.id, uid);
    }
    const org = db().doc(`orgs/${c.id}`);
    const mref = org.collection('members').doc(uid);
    await db().runTransaction(async (tx) => {
      const m = await tx.get(mref);
      if (!m.exists) return;
      const d = m.data() as { name?: string; stationIds?: string[] };
      const who: Who = { uid, name: d.name || 'Deleted account', orgId: c.id, tier: 'quick', role: c.role, stationIds: d.stationIds || [], creator: false };
      const open = (await tx.get(org.collection('assignments').where('driverId', '==', uid).where('end', '==', null))).docs;
      for (const a of open) {
        tx.update(a.ref, closeWith(who, 'account deleted'));
        tx.update(org.collection('vehicles').doc((a.data() as Assignment).vehicleId), { assignedTo: null });
      }
      tx.delete(mref);
    });
    // A demo login made by someone else's demo: take it off that demo's list of logins.
    if (c.demo) {
      const o = (await org.get()).data();
      const logins = (o?.demoLogins || []) as { uid?: string }[];
      if (logins.some((l) => l.uid === uid)) await org.update({ demoLogins: logins.filter((l) => l.uid !== uid) }).catch(() => {});
    }
  }
  // A driver sign-up still waiting for approval goes with the account (it isn't part of any history).
  const waiting = (await db().doc(`users/${uid}`).get()).data()?.pendingJoin?.orgId;
  if (typeof waiting === 'string' && ID.test(waiting)) {
    const jr = db().doc(`orgs/${waiting}/joinRequests/${uid}`);
    const j = await jr.get();
    if (j.exists && j.data()?.status === 'pending') await jr.delete();
  }
  await db().recursiveDelete(db().doc(`users/${uid}`));
  await getAuth().deleteUser(uid).catch((e) => { if ((e as { code?: string })?.code !== 'auth/user-not-found') throw e; });
  logger.info('Account deleted', { companies: plan.map((c) => `${c.id}:${c.outcome}`) });
  return { ok: true, closed: plan.filter((c) => c.outcome === 'close').map((c) => c.name) };
});

/**
 * Closes a company whose only member deletes their account: marked closed (who, when), read-only for everyone (guard,
 * firestore.rules notClosed), its driver link and open invites stop. Records stay; photos and videos follow the usual
 * deletion (media.ts, without the newest walk-around kept). The app creator reopens it (reopenCompany) and makes a
 * one-time owner link (ownerLink) for its next owner.
 */
async function closeCompany(orgId: string, uid: string) {
  const org = db().doc(`orgs/${orgId}`);
  const now = Date.now();
  const [m, link, invites] = await Promise.all([org.collection('members').doc(uid).get(), org.collection('links').doc('drivers').get(),
    db().collection('invites').where('orgId', '==', orgId).get()]);
  const b = db().batch();
  b.update(org, { closed: { at: now, by: uid, byName: String(m.data()?.name || '') } });
  const token = (link.data() as { token?: string } | undefined)?.token;
  if (token) b.set(db().doc(`companyLinks/${token}`), { active: false, replacedAt: now, replacedBy: uid }, { merge: true });
  invites.docs.filter((d) => !d.data().usedBy).forEach((d) => b.delete(d.ref));
  await b.commit();
  logger.info('Company closed', { orgId });
}

/** The app creator reopens a closed company (it has no members: its next owner joins with an owner link). */
export const reopenCompany = onCallOnce('reopenCompany', { timeoutSeconds: 30 }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const ref = db().doc(`orgs/${orgId}`);
  await db().runTransaction(async (tx) => {
    const o = await tx.get(ref);
    if (!o.exists) throw fail('not-found', 'Unknown company.');
    const closed = o.data()?.closed as { at: number } | undefined;
    if (!closed) throw fail('failed-precondition', 'This company isn\'t closed.');
    tx.update(ref, { closed: FieldValue.delete(), reopens: FieldValue.arrayUnion({ at: Date.now(), by: req.auth!.uid, closedAt: closed.at }) });
  });
  return { ok: true };
});

/** The app creator's one-time owner link (24 hours, one person) for a company, to give it a (new) fleet owner. */
export const ownerLink = onCallOnce('ownerLink', { timeoutSeconds: 30 }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const o = await db().doc(`orgs/${orgId}`).get();
  if (!o.exists) throw fail('not-found', 'Unknown company.');
  if (o.data()?.closed) throw fail('failed-precondition', 'Reopen the company first.');
  const now = Date.now();
  const token = inviteToken();
  const invite = {
    token, orgId, orgName: String(o.data()?.name || ''), role: 'owner', stationId: null, stationName: '',
    createdBy: req.auth!.uid, createdByName: String(req.auth?.token?.name || 'App creator'), createdAt: now, expiresAt: now + INVITE_HOURS * 3600_000,
    usedBy: null, usedByName: null, usedAt: null,
  };
  await db().doc(`invites/${token}`).create(invite);
  return { invite };
});

/**
 * An owner or the station's fleet manager corrects a van's km that are too high (a misread or a typo), with a reason
 * (product owner, 2026-11-26; blind test, cause 2b). Recorded for good in kmCorrections: old km, new km, who, why.
 */
export const correctKm = onCallOnce('correctKm', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const vehicleId = String(req.data?.vehicleId || '');
  if (!ID.test(vehicleId)) throw fail('invalid-argument', 'Unknown van.');
  const org = db().doc(`orgs/${who.orgId}`);
  const vref = org.collection('vehicles').doc(vehicleId), dref = org.collection('vehicleDetails').doc(vehicleId);
  return db().runTransaction(async (tx) => {
    const [v, d] = await Promise.all([tx.get(vref), tx.get(dref)]);
    if (!v.exists) throw fail('not-found', 'Unknown van.');
    const van = v.data() as VanDoc;
    needStation(who, van.stationId);
    const km = Math.round(Number(req.data?.km));
    if (!Number.isFinite(km) || km > 3_000_000) throw fail('invalid-argument', 'Enter the odometer reading in km.');
    if (km <= 0) throw fail('invalid-argument', KM_ZERO);
    const reason = clean(req.data?.reason, 300);
    if (reason.length < 3) throw fail('invalid-argument', 'Say why the km were wrong.');
    const from = vanKmOf(van, d.data());
    if (from == null || km >= from) throw fail('failed-precondition', 'A correction is for km that are too high. Higher km are saved as usual.');
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    if (d.exists) tx.update(dref, { odometerKm: km, odometerAt: today, updatedAt: now, updatedByName: who.name });
    else tx.set(dref, { stationId: van.stationId || null, createdAt: now, odometerKm: km, odometerAt: today, updatedAt: now, updatedByName: who.name });
    tx.update(vref, { ...(van.dash ? { 'dash.km': km } : {}), kmLower: FieldValue.delete() });
    const ref = org.collection('kmCorrections').doc();
    tx.set(ref, { vehicleId, vehicleName: vanName(van), stationId: van.stationId || null, from, to: km, reason, by: who.uid, byName: who.name, at: now });
    return { id: ref.id, from, to: km };
  });
});

/* ---------- 18. Photos and videos: deleted on the 15th for the month before, never while the van is held (media.ts) ---------- */
// The records stay for good; the files go. Once a month, on the 15th, the files of the month before are deleted,
// except everything of a van while it's still with the driver who had it, and damage (kept 90 days): owners and
// the station's managers mark walk-around photos or a video as damage, and damage approved in a review does the
// same for its photos (damageLogFor).

export const markDamage = onCallOnce('markDamage', { timeoutSeconds: 30 }, async (req) => {
  const who = await guard(req);
  needStaff(who);
  const col = req.data?.kind === 'video' ? 'videos' : req.data?.kind === 'walk' ? 'walkarounds' : null;
  const id = String(req.data?.id || '');
  if (!col || !ID.test(id)) throw fail('invalid-argument', 'Unknown photos or video.');
  const on = req.data?.on !== false;
  const ref = db().doc(`orgs/${who.orgId}/${col}/${id}`);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists) throw fail('not-found', 'Unknown photos or video.');
    const x = d.data() as { stationId?: string | null; createdAt: number; keepDamage?: string[]; keepUntil?: number | null; mediaDeletedAt?: number | null };
    needStation(who, x.stationId, N_('These photos belong to another station.'));
    if (on && x.mediaDeletedAt) throw fail('failed-precondition', 'These photos or this video were deleted already.');
    const keepMark = on ? { by: who.uid, byName: who.name, at: now } : null;
    const until = keepUntil(x.createdAt, !!keepMark || (x.keepDamage || []).length > 0);
    tx.update(ref, { keepMark, keepUntil: until });
    return { keepUntil: until };
  });
});

const runClean = (now: number, onlyOrg?: string) => cleanMedia(now, (orgId, checkId) => damageLogFor(orgId, checkId), onlyOrg);

// Runs every night; photos and videos are deleted only on the 15th (or the next night, if that run failed), and
// the kept answers of repeated calls are cleaned every night.
export const cleanMediaDaily = onSchedule({ schedule: '30 3 * * *', timeZone: 'Europe/Berlin', timeoutSeconds: 540, memory: '512MiB', retryCount: 1 }, async () => {
  const now = Date.now();
  const run = thisMonthsRun(now);
  const last = Number((await db().doc('platform/media').get()).data()?.lastRun || 0);
  if (now >= FIRST_RUN && now >= run && last < run) logger.info('Photos and videos cleaned up', await runClean(now));
  // Driver sign-ups nobody decided in 14 days.
  logger.info('Old join requests expired', { n: await expireJoinRequests(now).catch((e) => { logger.warn('Join requests not expired', e as Error); return -1; }) });
  // Kept answers of calls that may be sent twice (once.ts), after a week.
  logger.info('Old call answers deleted', { n: await cleanRequests().catch((e) => { logger.warn('Call answers not cleaned', e as Error); return -1; }) });
  // Fleet files read but never saved (addVans), after a day.
  logger.info('Old fleet file readings deleted', { n: await cleanImports(now).catch((e) => { logger.warn('Fleet file readings not cleaned', e as Error); return -1; }) });
  // Stripe events are kept 30 days, so one sent twice is handled once.
  const events = await db().collection('stripeEvents').where('until', '<', now).limit(400).get().catch(() => null);
  if (events?.size) { const b = db().batch(); events.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
});

/** The app creator runs the clean-up for one company now. On the emulators the tests pass a day in the future. */
/** The nightly expiry of driver sign-ups, now (app creator; the emulator tests give the time). Tests fix plan 6.7. */
export const joinSweepNow = onCall({ timeoutSeconds: 120 }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const at = process.env.FUNCTIONS_EMULATOR === 'true' && typeof req.data?.now === 'number' ? req.data.now : Date.now();
  return { expired: await expireJoinRequests(at) };
});

export const cleanMediaNow = onCall({ timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const orgId = String(req.data?.orgId || '');
  if (!ID.test(orgId)) throw fail('invalid-argument', 'Unknown company.');
  const now = process.env.FUNCTIONS_EMULATOR === 'true' && Number(req.data?.now) > 0 ? Number(req.data.now) : Date.now();
  return runClean(now, orgId);
});

/* ---------- 19. Payments: plans, cards and invoices through Stripe (payments.ts), on the web only ---------- */
// The store apps sell nothing and show no prices (store/README.md); everything here is called from the web app.

const DAY_MS = 86400_000;
const PAYMENTS_OFF = N_('Payments aren\'t set up yet. Write to info@fratius.com.');
async function payOrFail() {
  const cfg = await payConfig();
  const pay = payWith(STRIPE_SECRET_KEY.value(), cfg.mode);
  if (!pay || !cfg.mode) throw fail('failed-precondition', PAYMENTS_OFF);
  return { pay, cfg };
}
/** Stripe's price for a lookup key (the fake Stripe of the tests uses the key itself). */
function priceId(cfg: Awaited<ReturnType<typeof payConfig>>, key: string): string {
  if (cfg.mode === 'fake') return key;
  const id = cfg.prices?.[key];
  if (!id) throw fail('failed-precondition', PAYMENTS_OFF);
  return id;
}
async function appUrl(): Promise<string> {
  const u = (await db().doc('config/web').get()).data()?.url;
  return typeof u === 'string' && /^https:\/\//.test(u) ? u : 'https://app.fratius.com';
}
/** payments/{org}, server only: the company's Stripe customer and subscription, in one mode (test or live). */
interface PayDoc {
  customerId?: string; subscriptionId?: string; attempt?: number; offer?: string | null; mode?: string | null;
  /** Net amount of the first invoice after discounts, for the confirmation email. */
  firstNet?: number;
  /** A card was added (or the first payment made): no second free trial. */
  confirmedAt?: number | null;
  /** A billingStart running now (another tab waits), and when Stripe was last read for billing. */
  starting?: number | null;
  syncedAt?: number;
  /** Free days without a card (billingTrial): when they started, and the reminders sent (sweepCardLater). */
  trialAt?: number;
  cardNotes?: Partial<Record<CardNote, number>>;
}
type CardNote = 'd7' | 'd1' | 'ended';
const payDoc = (orgId: string) => db().doc(`payments/${orgId}`);
/**
 * The company's Stripe ids in the mode payments run in now. After switching from test keys to live ones the test
 * customer and subscription don't exist in live mode: the company starts again (attempt keeps counting).
 */
async function payState(orgId: string, mode: string | null): Promise<PayDoc> {
  const p = ((await payDoc(orgId).get()).data() || {}) as PayDoc;
  return (p.mode || null) === mode || !p.customerId ? p : { attempt: p.attempt };
}
const keyOf = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const planName = (p: string | null | undefined) => PLANS[p || ''] || p || '';
function needOwner(w: Who) {
  if (w.role !== 'owner') throw fail('permission-denied', 'Only the fleet owner can change the plan and the card.');
}

/** Vans in use (not retired); kept on the company as fleetSize for the plan's limit (firestore.rules). */
async function countFleet(orgId: string): Promise<number> {
  const col = db().collection(`orgs/${orgId}/vehicles`);
  const [all, retired] = await Promise.all([col.count().get(), col.where('retired', '==', true).count().get()]);
  const n = Math.max(0, all.data().count - retired.data().count);
  await db().doc(`orgs/${orgId}`).update({ fleetSize: n }).catch(() => {});
  return n;
}
export const countVans = onDocumentWritten({ document: 'orgs/{orgId}/vehicles/{vanId}', timeoutSeconds: 30, memory: '256MiB', secrets: [WEBPUSH_KEYS] }, async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  const was = !!before && before.retired !== true, is = !!after && after.retired !== true;
  if (was !== is) await countFleet(e.params.orgId);
  if (after && is && typeOf(after)?.key !== typeOf(before)?.key) await newType(e.params.orgId, after);
});

/** A vehicle's type as the app creator is told of it, when it has no 3D model of its own (looks.ts); null: it has one, or nobody said what it is. */
function typeOf(v: FirebaseFirestore.DocumentData | undefined): { key: string; name: string } | null {
  if (!v || typeof v.make !== 'string' || typeof v.model !== 'string' || !v.model.trim()) return null;
  const { own, years } = whichModel(String(v.cls || ''), v.make, v.model, yearOf(v));
  if (own) return null;
  const model = `${v.make} ${v.model}`.replace(/\s+/g, ' ').trim().slice(0, 60);
  const name = years ? `${model} (${yearOf(v)})` : model;
  // One type, however it's written; of another generation: that one, whatever the exact year.
  const key = `${v.cls} ${model} ${years ? `not ${years}` : ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return { key, name };
}
/**
 * The first vehicle anywhere of a type without a 3D model of its own (product owner, 2026-12-27): the app creator gets
 * a notification, once per type, so its model can be made. Until then the app shows the most similar one.
 */
async function newType(orgId: string, v: FirebaseFirestore.DocumentData) {
  const type = typeOf(v), org = (await db().doc(`orgs/${orgId}`).get()).data();
  if (!type || !org || org.demo === true) return;
  const ref = db().doc('platform/looks');
  const first = await db().runTransaction(async (tx) => {
    const told = ((await tx.get(ref)).data()?.told || {}) as Record<string, unknown>;
    if (told[type.key] || Object.keys(told).length >= 500) return false;
    tx.set(ref, { told: { [type.key]: { name: type.name, cls: String(v.cls), at: Date.now() } } }, { merge: true });
    return true;
  });
  if (!first) return;
  const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
  await Promise.all(creators.map((c) => notify(c, {
    title: `No 3D model yet: ${type.name}`, body: `First one, at ${org.name}. Until it has its own, it shows a similar model.`, url: '/', tag: `look-${type.key.replace(/ /g, '-')}`,
  }).catch(() => 0)));
}

/**
 * The names owners and fleet managers see on the history (orgs/{org}/names, names.ts), in step with the people: a
 * new member or a changed name is written there. Never deleted, so people who left keep their name on the history.
 */
export const keepNames = onDocumentWritten({ document: 'orgs/{orgId}/members/{uid}', timeoutSeconds: 30, memory: '256MiB' }, async (e) => {
  const name = e.data?.after?.data()?.name;
  if (typeof name !== 'string' || !name.trim()) return;
  const ref = db().doc(`orgs/${e.params.orgId}/${NAMES}/${e.params.uid}`);
  if ((await ref.get()).data()?.name === name.trim()) return;
  await ref.set({ name: name.trim(), at: Date.now() }, { merge: true });
});
function roomFor(plan: PlanId, addon: boolean, fleet: number) {
  const max = allowedVans(plan, addon);
  if (max != null && fleet > max) {
    throw fail('failed-precondition', 'This company has {n} vans; {plan} is for up to {max}. Choose a bigger plan or retire vans first.', { n: fleet, plan: planName(plan), max });
  }
}

/**
 * Writes the company's billing from Stripe's subscription, if it's still the company's subscription and nothing read
 * from Stripe later was written already (readAt: when it was read; a slower handler doesn't write an older state).
 */
async function saveBilling(orgId: string, sub: Sub, readAt: number): Promise<Billing | null> {
  const ref = db().doc(`orgs/${orgId}`);
  return db().runTransaction(async (tx) => {
    const [d, p] = await Promise.all([tx.get(ref), tx.get(payDoc(orgId))]);
    const pd = p.data() as PayDoc | undefined;
    if (!d.exists || pd?.subscriptionId !== sub.id) return null;
    if ((pd.syncedAt || 0) > readAt) return (d.data()?.billing as Billing | undefined) || null;
    const b = billingOf(sub, d.data()?.billing as Partial<Billing> | undefined);
    tx.update(ref, { billing: b });
    tx.update(payDoc(orgId), { syncedAt: readAt });
    return b;
  });
}

/**
 * Once the card is on file (or the first payment made): the app creator hears of it, and the
 * owner gets the email with what was ordered, the terms and how to cancel. Once per company, whoever sees it first
 * (billingConfirm or the webhook).
 */
async function confirmedOnce(orgId: string, b: Billing) {
  // A trial without a card (cardLater) isn't confirmed yet: that is the card.
  if ((b.status !== 'trialing' && b.status !== 'active') || !b.card) return;
  const pd = payDoc(orgId);
  const first = await db().runTransaction(async (tx) => {
    const p = (await tx.get(pd)).data() as PayDoc | undefined;
    if (!p || p.confirmedAt) return null;
    tx.update(pd, { confirmedAt: Date.now() });
    if (p.offer) tx.set(db().doc(`offers/${p.offer}/uses/${orgId}`), { confirmedAt: Date.now() }, { merge: true });
    return p;
  });
  if (!first) return;
  const org = (await db().doc(`orgs/${orgId}`).get()).data() || {};
  const owners = (await db().collection(`orgs/${orgId}/members`).where('role', 'in', ['owner', 'admin']).get()).docs;
  const owner = owners.find((d) => d.id === org.createdBy) || owners[0];
  const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
  const what = `${planName(b.plan)}${b.addon ? ' + 15' : ''} ${b.interval === 'year' ? 'yearly' : 'monthly'}${b.offer ? ` · link ${b.offer}` : ''}${b.testMode ? ' · TEST' : ''}`;
  await Promise.all(creators.map((c) => notify(c, {
    title: b.status === 'active' ? `Paid: ${org.name}` : `Card added: ${org.name}`, body: what, url: '/', tag: `pay-${orgId}`,
  }).catch(() => 0)));
  const smtp = (SMTP_URL.value() || '').trim();
  const email = String(owner?.data()?.email || '');
  if (!owner || !email || !smtp || smtp === 'none') return;
  const lang = await langOf(owner.id);
  const net = b.plan && ALL_PLANS.includes(b.plan as PlanId) ? netCents(b.plan as PlanId, b.interval || 'month', !!b.addon, !!b.early) : 0;
  const mail = orderMail({
    lang, name: String(owner.data().name || '').split(' ')[0] || email.split('@')[0], company: String(org.name || ''), b,
    netCents: net, firstCents: first.firstNet ?? net, appUrl: await appUrl(), termsVersion: TERMS_VERSION,
  });
  const from = decodeURIComponent((smtp.match(/^smtps?:\/\/([^:@/]+)/) || [])[1] || '') || SIGNUP_TO;
  await nodemailer.createTransport(smtp).sendMail({ from: `Fratius <${from}>`, to: email, replyTo: SIGNUP_TO, bcc: SIGNUP_TO, subject: mail.subject, text: mail.text, html: mail.html })
    .then(() => pd.update({ mailedAt: Date.now() }), (e) => logger.error('Order email not sent', { orgId, message: String((e as Error)?.message || e) }));
}

/** For the website: whether payments are on, whether yearly plans are offered, and the yearly launch offer. */
export const billingInfo = onRequest({ timeoutSeconds: 10, memory: '256MiB', maxInstances: 3, concurrency: 50 }, async (_req, res) => {
  const cfg = await payConfig();
  res.set('Cache-Control', 'public, max-age=60');
  const sw = await paySwitches();
  const early = earlyBird(Date.now());
  // No yearly launch offer on top of the early-bird price (billing.ts).
  res.json({
    payments: cfg.mode === 'live' && cfg.publishableKey ? 'live' : cfg.mode ? 'test' : 'off', launchOffer: sw.launchOffer && !early, yearly: sw.yearly, yearlyOff: YEARLY_LAUNCH_OFF, trialDays: TRIAL_DAYS,
    earlyBird: early, earlyBirdEnd: EARLY_BIRD_END,
  });
});

/**
 * A sign-up link and whether this company may use it. A company that already took one of its uses (it started and
 * comes back, another card) keeps it.
 */
async function offerFor(code: string, orgId: string | null): Promise<{ offer: Offer | null; why: string | null }> {
  if (!code) return { offer: null, why: null };
  const o = OFFER_CODE.test(code) ? ((await db().doc(`offers/${code}`).get()).data() as Offer | undefined) : undefined;
  const held = !!o && !!orgId && ID.test(orgId) && (await db().doc(`offers/${code}/uses/${orgId}`).get()).exists;
  // Started its free days without a card with this link: its terms stay the company's, also after the link ended.
  const b = held ? ((await db().doc(`orgs/${orgId}`).get()).data()?.billing as Partial<Billing> | undefined) : undefined;
  const why = offerUsable(o, Date.now(), held, !!b?.cardLater && b.offer === code);
  return { offer: why ? null : o!, why };
}

/** For the sign-up page and the plan screen: Stripe's publishable key, the prices, and the offer of a sign-up link. */
export const billingConfig = onCall({ timeoutSeconds: 15 }, async (req) => {
  const cfg = await payConfig();
  const code = String(req.data?.offer || '').trim().toUpperCase();
  const orgId = req.auth?.uid && typeof req.data?.orgId === 'string' ? req.data.orgId : null;
  const { offer, why } = await offerFor(code, orgId);
  const on = cfg.mode === 'fake' || (!!cfg.mode && !!cfg.publishableKey);
  const sw = await paySwitches();
  const early = earlyBird(Date.now());
  return {
    mode: on ? cfg.mode : null, publishableKey: on ? cfg.publishableKey || null : null,
    prices: PRICE_CENTS, planVans: PLAN_VANS, addonVans: ADDON_VANS, trialDays: TRIAL_DAYS,
    // The early-bird price of a new subscription made now (billing.ts); no yearly launch offer on top of it.
    earlyBird: early, earlyBirdEnd: EARLY_BIRD_END, earlyBirdOff: EARLY_BIRD_OFF, earlyPrices: EARLY_CENTS,
    launchOffer: sw.launchOffer && !early, yearly: sw.yearly, yearlyOff: YEARLY_LAUNCH_OFF, taxIncluded: false,
    offer: offer ? offerPublic(offer) : null, offerError: why ? { t: why } : null,
  };
});

function readAddress(v: unknown): Address | null {
  const a = (v && typeof v === 'object' ? (v as { address?: unknown }).address : null) as Record<string, unknown> | null;
  if (!a) return null;
  const country = clean(a.country, 2).toUpperCase();
  const line1 = clean(a.line1, 200), city = clean(a.city, 100), postal = clean(a.postal_code, 20);
  if (!/^[A-Z]{2}$/.test(country) || !line1 || !city) return null;
  return { line1, city, postal_code: postal, country, ...(clean(a.line2, 200) ? { line2: clean(a.line2, 200) } : {}), ...(clean(a.state, 100) ? { state: clean(a.state, 100) } : {}) };
}

/**
 * The free days of a new subscription, as the sign-up page shows them (components/plansetup.tsx): what is left of free
 * days without a card; a sign-up link's;
 * for a monthly plan 30 from now when the company never had a card (in this mode), what is left of a trial from
 * before payments; yearly none.
 */
function trialFor(offer: Offer | null, interval: Interval, org: Record<string, unknown>, p: PayDoc, now: number): number | null {
  // In free days without a card: what is left of them (nothing once they are over), never new ones.
  const cl = org.billing as Partial<Billing> | undefined;
  if (cl?.cardLater) return Number(cl.trialEnd || 0) > now + 3600_000 ? Number(cl.trialEnd) : null;
  if (offer) return offer.trialDays > 0 ? now + offer.trialDays * DAY_MS : null;
  if (interval !== 'month' || p.confirmedAt) return null;
  const b = org.billing as Partial<Billing> | undefined;
  if (b?.via !== 'stripe') {
    const st = standing(org);
    if (st.standing === 'trial' || st.standing === 'trial_over') return (st.trialEnd || 0) > now + 3600_000 ? st.trialEnd : null;
  }
  return now + TRIAL_DAYS * DAY_MS;
}

/**
 * Step 1 of sign-up's payment, right after the company is made (or later, for a company without a plan): the Stripe
 * customer with the company's billing address and VAT ID, and the subscription. Returns what the browser confirms
 * with Stripe.js (the card for a trial, or the first payment), with the exact terms: the page checks them against
 * what it showed before the card is used.
 */
export const billingStart = onCallOnce('billingStart', { timeoutSeconds: 60, secrets: [STRIPE_SECRET_KEY, SMTP_URL, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needOwner(who);
  const { pay, cfg } = await payOrFail();
  const org = (await db().doc(`orgs/${who.orgId}`).get()).data() || {};
  const code = String(req.data?.offer || '').trim().toUpperCase();
  const { offer, why } = await offerFor(code, who.orgId);
  if (why) throw fail('failed-precondition', why);
  const plan = offer?.plan || PLAN_IDS.find((x) => x === req.data?.plan);
  if (!plan) throw fail('invalid-argument', 'Choose a plan.');
  const interval: Interval = offer?.interval || (req.data?.interval === 'year' ? 'year' : 'month');
  if (interval === 'year' && !offer?.interval && !(await yearlyOn())) throw fail('failed-precondition', YEARLY_CLOSED);
  const addon = addonOn(plan, req.data?.addon === true);
  roomFor(plan, addon, await countFleet(who.orgId));
  const address = readAddress(req.data?.address);
  if (!address) throw fail('invalid-argument', 'Enter the company\'s billing address.');

  // One start at a time per company (two tabs would make two subscriptions).
  const pd = payDoc(who.orgId);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const x = (await tx.get(pd)).data() as PayDoc | undefined;
    if (x?.starting && now - x.starting < 60_000) throw fail('aborted', 'Already working on it. Wait a moment, then try again.');
    tx.set(pd, { starting: now }, { merge: true });
  });
  try {
    const p = await payState(who.orgId, cfg.mode);
    const readAt = Date.now();
    const cur = p.subscriptionId ? await pay.getSubscription(p.subscriptionId) : null;
    if (cur && cur.card && ['trialing', 'active', 'past_due', 'unpaid'].includes(cur.status)) {
      throw fail('failed-precondition', 'This company already has a plan. Change it under Account, then Plan and billing.');
    }

    // The customer first (also when coming back): the company's billing address and VAT ID go on its invoices.
    const name = clean((req.data?.address as { name?: unknown } | undefined)?.name, 100) || String(org.name || '');
    const email = String(req.auth?.token?.email || '');
    const vat = String(req.data?.vatId || '').replace(/[\s.\-]/g, '').toUpperCase().slice(0, 20);
    const vatKind = vat ? vatType(/^[A-Z]{2}/.test(vat) && vat.slice(0, 2) !== 'EL' ? vat.slice(0, 2) : address.country) : null;
    // Without Stripe Tax: reverse charge for companies outside Germany (payments.ts); Stripe Tax decides by itself.
    const reverse = cfg.tax?.mode === 'automatic' ? undefined : reverseCharge(address.country, !!vatKind);
    const cust = { name, email, address, locales: localesFor(await langOf(who.uid), address.country), orgId: who.orgId, reverse };
    let customer = p.customerId;
    if (customer) await pay.updateCustomer(customer, cust);
    else {
      // Stripe keeps a key's first answer for a day, an error too: the key changes with what is sent.
      customer = await pay.createCustomer(cust, `cus-${who.orgId}-${cfg.mode}-${keyOf(cust)}`);
      await pd.set({ customerId: customer, subscriptionId: null, mode: cfg.mode, confirmedAt: null, createdAt: Date.now() }, { merge: true });
    }
    if (vatKind) {
      try { await pay.addTaxId(customer, vatKind, vat); } catch (e) {
        logger.warn('VAT ID refused', { orgId: who.orgId, message: String((e as Error)?.message || e) });
        throw fail('invalid-argument', 'Check the VAT ID {id}: it should start with the country code, like DE123456789.', { id: vat });
      }
    }

    // The price: the early-bird one for every subscription made before EARLY_BIRD_END (billing.ts). The discount: the
    // sign-up link's (off that price), or after the early bird the launch offer on a yearly plan (on the plan only,
    // not on the add-on).
    // Free days without a card first: the plan counts from that sign-up (startOf in payments.ts).
    const ob = org.billing as Partial<Billing> | undefined;
    const since = ob?.cardLater && Number(ob.trialStart) > 0 ? Number(ob.trialStart) : null;
    const early = earlyBird(since ?? now);
    let coupon: string | null = null;
    const net = netCents(plan, interval, addon, early);
    let discount = 0;
    if (offer && (offer.percentOff || offer.amountOff)) {
      const c = offerCoupon(offer);
      coupon = c.id;
      await pay.ensureCoupon(c.id, { percentOff: offer.percentOff, amountOff: offer.amountOff, months: c.months, name: `Fratius offer ${offer.code}` });
      discount = offer.percentOff ? Math.round((net * offer.percentOff) / 100) : Math.min(net, offer.amountOff || 0);
    } else if (!offer && !early && interval === 'year' && (await launchOfferOn())) {
      coupon = LAUNCH_COUPON;
      discount = Math.round((PRICE_CENTS[plan].year * YEARLY_LAUNCH_OFF) / 100);
    }
    const trial = trialFor(offer, interval, org, p, now);
    const trialEnd = trial && Math.floor(trial / 3600_000) * 3600_000;
    const firstNet = Math.max(0, net - discount);
    const terms = keyOf({ plan, interval, addon, early, offer: offer?.code || null, coupon, trialEnd, reverse: reverse ?? null, country: address.country, vat });

    // Asked again (another card, a reload): the same subscription while the terms are the same, else a new one.
    if (cur && cur.next && cur.metadata.terms === terms && !['canceled', 'incomplete_expired'].includes(cur.status)) {
      await saveBilling(who.orgId, cur, readAt);
      return { kind: cur.next.kind, clientSecret: cur.next.clientSecret, amount: cur.next.amount, trialEnd: cur.trialEnd, firstNet };
    }
    if (cur && !['canceled', 'incomplete_expired'].includes(cur.status)) await pay.cancelNow(cur.id);

    // The sign-up link's use is taken now, before anything can be paid with it.
    if (offer) {
      await db().runTransaction(async (tx) => {
        const oref = db().doc(`offers/${offer.code}`), uref = oref.collection('uses').doc(who.orgId);
        const [o, u] = await Promise.all([tx.get(oref), tx.get(uref)]);
        if (u.exists) return;
        const no = offerUsable(o.data() as Offer | undefined);
        if (no) throw fail('failed-precondition', no);
        tx.set(uref, { at: Date.now(), by: who.uid });
        tx.update(oref, { uses: FieldValue.increment(1) });
      });
    }

    // Counted before Stripe is asked, so a try that failed half-way never meets its cached answer again.
    const attempt = (p.attempt || 0) + 1;
    await pd.set({ attempt }, { merge: true });
    const input = {
      customer,
      prices: [priceId(cfg, priceKey(plan, interval, early)), ...(addon ? [priceId(cfg, priceKey('addon', interval))] : [])],
      trialEnd, coupon, tax: cfg.tax, reverse: !!reverse, metadata: { orgId: who.orgId, terms, ...(offer ? { offer: offer.code } : {}), ...(since ? { since: String(since) } : {}) },
    };
    const madeAt = Date.now();
    const sub = await pay.createSubscription(input, `sub-${who.orgId}-${attempt}-${keyOf(input)}`);
    await pd.set({ subscriptionId: sub.id, offer: offer?.code || null, firstNet, startedAt: now, startedBy: who.uid }, { merge: true });
    const b = await saveBilling(who.orgId, sub, madeAt);
    logger.info('Payment started', { orgId: who.orgId, plan, interval, addon, early, offer: offer?.code || null, kind: sub.next?.kind || 'none' });
    if (b && !sub.next) await confirmedOnce(who.orgId, b);
    return { kind: sub.next?.kind || 'none', clientSecret: sub.next?.clientSecret || null, amount: sub.next?.amount || 0, trialEnd: sub.trialEnd, firstNet };
  } finally {
    await pd.set({ starting: null }, { merge: true }).catch(() => {});
  }
});

/**
 * Step 2, after Stripe.js confirmed the card (or the payment) in the browser: the card becomes the subscription's,
 * and billing is written from Stripe. Called again while a payment is still on its way; the webhook gets there too.
 */
export const billingConfirm = onCall({ timeoutSeconds: 60, secrets: [STRIPE_SECRET_KEY, SMTP_URL, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needOwner(who);
  const { pay, cfg } = await payOrFail();
  const p = await payState(who.orgId, cfg.mode);
  if (!p.subscriptionId || !p.customerId) throw fail('failed-precondition', 'Choose a plan first.');
  const readAt = Date.now();
  let sub = await pay.getSubscription(p.subscriptionId);
  if (!sub) throw fail('failed-precondition', 'Choose a plan first.');
  const si = String(req.data?.setupIntent || '');
  if (!sub.card && /^seti_[A-Za-z0-9_]{6,120}$/.test(si)) {
    const card = await pay.setupCard(si, p.customerId);
    if (card) sub = await pay.useCard(sub.id, p.customerId, card);
  }
  const b = await saveBilling(who.orgId, sub, readAt);
  if (b) await confirmedOnce(who.orgId, b);
  return { billing: b, next: sub.next };
});

/**
 * Free days without a card (product owner, 2026-11-20): a sign-up link the app creator made with "Require a credit
 * card" off. Called right after createCompany (payments: true) instead of billingStart: the company works for the
 * link's free days with no card and nothing in Stripe (billing.cardLater, with the plan it will have). The owner is
 * reminded to add a card (sweepCardLater); billingStart adds it, for what is left of the free days and on the link's
 * terms. Without a card the company stops when the days end (standing: trial_over), with everything kept.
 * Only for a company that waits for its first card: never a second round of free days.
 */
export const billingTrial = onCallOnce('billingTrial', { timeoutSeconds: 30, secrets: [STRIPE_SECRET_KEY, SMTP_URL, WEBPUSH_KEYS] }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needOwner(who);
  const { pay, cfg } = await payOrFail();
  const orgRef = db().doc(`orgs/${who.orgId}`);
  const org = (await orgRef.get()).data() || {};
  const ob = org.billing as Partial<Billing> | undefined;
  const code = String(req.data?.offer || '').trim().toUpperCase();
  // Asked again (a reload, another tab): as it is.
  if (ob?.cardLater && ob.offer === code) return { billing: ob as Billing, trialEnd: Number(ob.trialEnd) };
  const { offer, why } = await offerFor(code, who.orgId);
  if (why) throw fail('failed-precondition', why);
  if (!offer) throw fail('invalid-argument', 'This sign-up link doesn\'t exist. Check the link, or write to info@fratius.com.');
  if (offer.requireCard !== false || !(offer.trialDays > 0)) throw fail('failed-precondition', NEEDS_CARD);
  const p = await payState(who.orgId, cfg.mode);
  if (ob?.via !== 'stripe' || ob.status !== 'incomplete' || p.confirmedAt) throw fail('failed-precondition', STARTED_ALREADY);
  const plan = offer.plan || PLAN_IDS.find((x) => x === req.data?.plan);
  if (!plan) throw fail('invalid-argument', 'Choose a plan.');
  const interval: Interval = offer.interval || (req.data?.interval === 'year' ? 'year' : 'month');
  if (interval === 'year' && !offer.interval && !(await yearlyOn())) throw fail('failed-precondition', YEARLY_CLOSED);
  roomFor(plan, false, await countFleet(who.orgId));

  const now = Date.now();
  const early = earlyBird(now);
  const billing: Billing = {
    status: 'trialing', trialStart: now, trialEnd: Math.floor((now + offer.trialDays * DAY_MS) / 3600_000) * 3600_000,
    source: ob.source === 'website' ? 'website' : 'app', plan, via: 'stripe', interval, addon: false, vans: allowedVans(plan, false),
    card: false, cardLater: true, periodEnd: null, cancelAt: null, offer: offer.code, early, net: netCents(plan, interval, false, early),
    testMode: cfg.mode !== 'live', updatedAt: now,
  };
  // The link's use is taken with the free days, in one step: two companies can't both get its last use.
  await db().runTransaction(async (tx) => {
    const oref = db().doc(`offers/${offer.code}`), uref = oref.collection('uses').doc(who.orgId);
    const [o, u, cur] = await Promise.all([tx.get(oref), tx.get(uref), tx.get(orgRef)]);
    if ((cur.data()?.billing as Partial<Billing> | undefined)?.status !== 'incomplete') throw fail('failed-precondition', STARTED_ALREADY);
    if (!u.exists) {
      const no = offerUsable(o.data() as Offer | undefined);
      if (no) throw fail('failed-precondition', no);
      tx.set(uref, { at: now, by: who.uid, noCard: true });
      tx.update(oref, { uses: FieldValue.increment(1) });
    }
    tx.update(orgRef, { billing });
    tx.set(payDoc(who.orgId), { offer: offer.code, trialAt: now, startedBy: who.uid }, { merge: true });
  });
  // A card form started before and left: its subscription goes, so Stripe doesn't remind or charge on it later.
  if (p.subscriptionId) {
    await pay.getSubscription(p.subscriptionId)
      .then((x) => (x && !['canceled', 'incomplete_expired'].includes(x.status) ? pay.cancelNow(x.id) : undefined))
      .catch((e) => logger.warn('Left card form not cancelled', { orgId: who.orgId, message: String((e as Error)?.message || e) }));
  }
  logger.info('Free days without a card', { orgId: who.orgId, offer: offer.code, plan, interval, trialEnd: billing.trialEnd });
  const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
  const until = new Date(billing.trialEnd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });
  await Promise.all(creators.filter((c) => c !== who.uid).map((c) => notify(c, {
    title: `No card yet: ${org.name}`, body: `${planName(plan)} ${interval === 'year' ? 'yearly' : 'monthly'} · link ${offer.code} · free until ${until}${billing.testMode ? ' · TEST' : ''}`,
    url: '/', tag: `pay-${who.orgId}`,
  }).catch(() => 0)));
  await trialMailTo(who.orgId, { ...org, billing }, 'start', true);
  return { billing, trialEnd: billing.trialEnd };
});
const NEEDS_CARD = N_('This sign-up link starts with a card. Add one below to start.');
const STARTED_ALREADY = N_('This company has started already. A sign-up link without a card is for a new company.');

/** Emails the owner who made the company (or the first owner) about its free days without a card (trialMail). */
async function trialMailTo(orgId: string, org: Record<string, unknown>, kind: 'start' | 'soon' | 'ended', bcc = false): Promise<boolean> {
  const smtp = (SMTP_URL.value() || '').trim();
  if (!smtp || smtp === 'none') return false;
  const owners = (await db().collection(`orgs/${orgId}/members`).where('role', 'in', ['owner', 'admin']).get()).docs;
  const owner = owners.find((d) => d.id === org.createdBy) || owners[0];
  const email = String(owner?.data()?.email || '');
  if (!owner || !email) return false;
  const b = org.billing as Billing;
  const lang = await langOf(owner.id);
  const net = b.plan && ALL_PLANS.includes(b.plan as PlanId) ? netCents(b.plan as PlanId, b.interval || 'month', false, !!b.early) : 0;
  const mail = trialMail({
    lang, name: String(owner.data().name || '').split(' ')[0] || email.split('@')[0], company: String(org.name || ''), b, kind,
    netCents: net, planUrl: `${await appUrl()}/plan`, termsVersion: TERMS_VERSION,
  });
  const from = decodeURIComponent((smtp.match(/^smtps?:\/\/([^:@/]+)/) || [])[1] || '') || SIGNUP_TO;
  return nodemailer.createTransport(smtp).sendMail({ from: `Fratius <${from}>`, to: email, replyTo: SIGNUP_TO, ...(bcc ? { bcc: SIGNUP_TO } : {}), subject: mail.subject, text: mail.text, html: mail.html })
    .then(() => true, (e) => { logger.error('Trial email not sent', { orgId, kind, message: String((e as Error)?.message || e) }); return false; });
}

/** The hour in Germany (0-23). */
const berlinHour = (now: number) => Number(new Date(now).toLocaleString('en-GB', { timeZone: 'Europe/Berlin', hour: 'numeric', hourCycle: 'h23' }));

/**
 * Free days without a card (billing.cardLater): the owners are reminded to add a card 7 days before the end (when
 * the free days are 10 or more) and the day before, and told when the days are over and the company stopped; the app
 * creator hears of the end too. On their phones and by email, each once (payments/{org}.cardNotes). `quiet`: only
 * between 8:00 and 20:00 German time (the schedule; a reminder due at night waits for the morning).
 */
async function sweepCardLater(now = Date.now(), quiet = true): Promise<{ soon: number; ended: number }> {
  const r = { soon: 0, ended: 0 };
  if (quiet && (berlinHour(now) < 8 || berlinHour(now) >= 20)) return r;
  const q = await db().collection('orgs').where('billing.cardLater', '==', true).get();
  for (const d of q.docs) {
    const org = d.data();
    const b = org.billing as Billing;
    if (b.status !== 'trialing' || b.card || now - b.trialEnd > 7 * DAY_MS) continue;
    const left = b.trialEnd - now;
    const note: CardNote | null = left <= 0 ? 'ended' : left <= 30 * 3600_000 ? 'd1'
      : left <= 7 * DAY_MS && b.trialEnd - b.trialStart >= 10 * DAY_MS ? 'd7' : null;
    if (!note) continue;
    // Claimed before anything is sent, so a second run (or a retry) never sends it twice.
    const claimed = await db().runTransaction(async (tx) => {
      const pd = (await tx.get(payDoc(d.id))).data() as PayDoc | undefined;
      const sent = pd?.cardNotes || {};
      if (sent[note] || (note === 'd7' && sent.d1)) return false;
      tx.set(payDoc(d.id), { cardNotes: { [note]: now } }, { merge: true });
      return true;
    });
    if (!claimed) continue;
    const owners = (await db().collection(`orgs/${d.id}/members`).where('role', 'in', ['owner', 'admin']).get()).docs.map((m) => m.id);
    const date = (lang: string) => new Date(b.trialEnd).toLocaleDateString(payLoc(lang), { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' });
    await Promise.all(owners.map((uid) => notify(uid, (lang) => (note === 'ended'
      ? { title: tr(lang, 'The free trial has ended'), body: tr(lang, 'Your vans, drivers and history are kept. Choose a plan to go on working with them.'), url: '/plan', tag: `pay-${d.id}` }
      : { title: tr(lang, 'Your free trial ends soon'), body: tr(lang, 'Add a card before {date} to keep working with Fratius.', { date: date(lang) }), url: '/plan', tag: `pay-${d.id}` })).catch(() => 0)));
    await trialMailTo(d.id, org, note === 'ended' ? 'ended' : 'soon');
    if (note === 'ended') {
      const creators: string[] = ((await db().doc('platform/creators').get()).data()?.uids || []) as string[];
      await Promise.all(creators.map((c) => notify(c, { title: `Trial over, no card: ${org.name}`, body: `${planName(b.plan)} · link ${b.offer || '-'}`, url: '/', tag: `pay-${d.id}` }).catch(() => 0)));
      r.ended++;
    } else r.soon++;
  }
  return r;
}

export const cardLaterSweep = onSchedule({ schedule: '5 * * * *', timeZone: 'Europe/Berlin', secrets: [WEBPUSH_KEYS, SMTP_URL], timeoutSeconds: 300, retryCount: 1 }, async () => {
  const r = await sweepCardLater();
  if (r.soon || r.ended) logger.info('Free days without a card: reminders', r);
});

/** The same, now and at any hour (the app creator; the emulator tests pass a time). */
export const cardLaterSweepNow = onCall({ timeoutSeconds: 300, secrets: [WEBPUSH_KEYS, SMTP_URL] }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const at = process.env.FUNCTIONS_EMULATOR === 'true' && typeof req.data?.now === 'number' ? req.data.now : Date.now();
  return sweepCardLater(at, false);
});

/** Stripe's page for the card, billing address, VAT ID, invoices and cancelling. */
export const billingPortal = onCall({ timeoutSeconds: 30, secrets: [STRIPE_SECRET_KEY] }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needOwner(who);
  const { pay, cfg } = await payOrFail();
  const p = await payState(who.orgId, cfg.mode);
  if (!p.customerId) throw fail('failed-precondition', 'Choose a plan first.');
  return { url: await pay.portalUrl(p.customerId, `${await appUrl()}/plan`, cfg.portalConfig || null) };
});

/**
 * Another plan, the add-on, or monthly to yearly. Upgrades are charged now for the rest of the period (nothing in the
 * trial); downgrades are credited on the next invoice. Not below the vans in use; yearly to monthly by email. Only
 * what changes is touched: an add-on alone leaves the plan on the price it has.
 */
export const changePlan = onCallOnce('changePlan', { timeoutSeconds: 60, secrets: [STRIPE_SECRET_KEY] }, async (req) => {
  const who = await guard(req, { unpaid: true });
  needOwner(who);
  const { pay, cfg } = await payOrFail();
  const p = await payState(who.orgId, cfg.mode);
  const readAt = Date.now();
  const sub = p.subscriptionId ? await pay.getSubscription(p.subscriptionId) : null;
  if (!sub || !sub.card || !['trialing', 'active', 'past_due'].includes(sub.status)) throw fail('failed-precondition', 'Choose a plan first.');
  const cur = planOf(sub);
  if (!cur.plan || !cur.interval) throw fail('failed-precondition', 'This plan can\'t be changed in the app. Write to info@fratius.com.');
  const plan = PLAN_IDS.find((x) => x === req.data?.plan) || cur.plan;
  const interval: Interval = req.data?.interval === 'year' || req.data?.interval === 'month' ? req.data.interval : cur.interval;
  if (cur.interval === 'year' && interval === 'month') throw fail('failed-precondition', 'A yearly plan can\'t switch to monthly in the app. Write to info@fratius.com.');
  if (cur.interval === 'month' && interval === 'year' && !(await yearlyOn())) throw fail('failed-precondition', YEARLY_CLOSED);
  const addon = addonOn(plan, req.data?.addon === undefined ? cur.addon : req.data.addon === true);
  if (plan === cur.plan && interval === cur.interval && addon === cur.addon) return { billing: await saveBilling(who.orgId, sub, readAt), next: null };
  // A subscription from before EARLY_BIRD_END keeps the early-bird price on every plan it moves to (billing.ts).
  const early = earlyBird(startOf(sub));
  roomFor(plan, addon, await countFleet(who.orgId));

  const main = sub.items.find((i) => { const r = readKey(i.key); return r && r.item !== 'addon'; });
  const extra = sub.items.find((i) => readKey(i.key)?.item === 'addon');
  if (!main) throw fail('failed-precondition', 'This plan can\'t be changed in the app. Write to info@fratius.com.');
  const changes: { id?: string; price?: string; deleted?: boolean }[] = [];
  if (plan !== cur.plan || interval !== cur.interval) changes.push({ id: main.id, price: priceId(cfg, priceKey(plan, interval, early)) });
  if (addon && extra) { if (interval !== cur.interval) changes.push({ id: extra.id, price: priceId(cfg, priceKey('addon', interval)) }); }
  else if (addon) changes.push({ price: priceId(cfg, priceKey('addon', interval)) });
  else if (extra) changes.push({ id: extra.id, deleted: true });
  const perMonth = (pl: PlanId, i: Interval, a: boolean) => netCents(pl, i, a, early) / (i === 'year' ? 12 : 1);
  const up = interval !== cur.interval || perMonth(plan, interval, addon) > perMonth(cur.plan, cur.interval, cur.addon);
  const charge = up && sub.status !== 'trialing';
  // The launch offer when switching to yearly, unless the plan already has a discount (a sign-up link's stays).
  const coupon = !early && interval === 'year' && cur.interval === 'month' && !sub.coupons.length && (await launchOfferOn()) ? LAUNCH_COUPON : null;
  const changedAt = Date.now();
  let next: Sub;
  try { next = await pay.changeItems(sub.id, changes, { charge, coupon }); } catch (e) {
    const code = String((e as { code?: string; type?: string })?.code || (e as { type?: string })?.type || '');
    logger.warn('Plan not changed', { orgId: who.orgId, code, message: String((e as Error)?.message || e) });
    if (/card|payment|authentication|declin/i.test(code + ' ' + String((e as Error)?.message || ''))) {
      throw fail('failed-precondition', 'The bank didn\'t accept the payment for the change. Check the card under payment details, then try again.');
    }
    throw e;
  }
  const b = await saveBilling(who.orgId, next, changedAt);
  logger.info('Plan changed', { orgId: who.orgId, from: cur, to: { plan, interval, addon }, early });
  // Only a charge made by this change can need the bank's confirmation (an older open invoice is the portal's).
  return { billing: b, next: charge && next.next?.kind === 'payment' ? next.next : null };
});

const YEARLY_CLOSED = N_('Yearly plans aren\'t offered yet. Choose monthly, or write to info@fratius.com.');

/**
 * The app creator's switches: the yearly launch offer (30 % off the first year), `on`, and yearly plans at all,
 * `yearly` (payments.ts yearlyOn). Each is changed only when sent.
 */
export const setLaunchOffer = onCall({ timeoutSeconds: 15 }, async (req) => {
  if (req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const set: Record<string, unknown> = {};
  if (typeof req.data?.on === 'boolean') Object.assign(set, { launchOffer: req.data.on, launchOfferBy: req.auth.uid, launchOfferAt: Date.now() });
  if (typeof req.data?.yearly === 'boolean') Object.assign(set, { yearly: req.data.yearly, yearlyBy: req.auth.uid, yearlyAt: Date.now() });
  if (Object.keys(set).length) await db().doc('platform/billing').set(set, { merge: true });
  logger.info('Billing switches', { launchOffer: set.launchOffer, yearly: set.yearly });
  return paySwitches();
});

/**
 * The app creator makes (or changes, or ends) a sign-up link for one DSP: its free days, a discount and a fixed plan.
 * The link is <web app>/start?offer=CODE; it works maxUses times. Offers are in offers/{code} (the creator reads them).
 */
export const saveOffer = onCallOnce('saveOffer', { timeoutSeconds: 15 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid || req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const d = (req.data || {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : null);
  let code = String(d.code || '').trim().toUpperCase();
  const ref = () => db().doc(`offers/${code}`);
  if (code) {
    if (!OFFER_CODE.test(code) || !(await ref().get()).exists) throw fail('not-found', 'This sign-up link doesn\'t exist. Check the link, or write to info@fratius.com.');
    if (d.ended === true) { await ref().update({ ended: true, endedAt: Date.now() }); return { code, url: `${await appUrl()}/start?offer=${code}` }; }
    // A link already used keeps its terms (Stripe's discount was made from them); a new link is the way to change them.
    const used = Number((await ref().get()).data()?.uses || 0) > 0;
    if (used) throw fail('failed-precondition', 'This link was used already, so its terms stay. Make a new link instead.');
  } else {
    for (let i = 0; i < 5 && (!code || (await ref().get()).exists); i++) code = newOfferCode();
  }
  const plan = ALL_PLANS.find((x) => x === d.plan) || null;
  const interval: Interval | null = d.interval === 'month' || d.interval === 'year' ? d.interval : null;
  const percentOff = num(d.percentOff, 1, 100);
  const amountOff = percentOff ? null : num(d.amountOff, 1, 1_000_000);
  const o: Offer = {
    code, note: clean(d.note, 120), plan, interval,
    trialDays: num(d.trialDays, 0, 365) ?? TRIAL_DAYS,
    percentOff, amountOff, months: percentOff || amountOff ? num(d.months, 1, 60) : null,
    validUntil: num(d.validUntil, Date.now(), Date.now() + 730 * DAY_MS), maxUses: num(d.maxUses, 1, 1000) ?? 1, uses: 0, ended: false,
    // A card at sign-up unless the app creator unticked it (product owner, 2026-11-20).
    requireCard: d.requireCard !== false,
    createdAt: Date.now(), createdBy: uid,
  };
  if (amountOff && !plan) throw fail('invalid-argument', 'A discount in euros needs a fixed plan.');
  if (!o.requireCard && o.trialDays < 1) throw fail('invalid-argument', 'A link without a card needs free days.');
  await ref().set(o);
  logger.info('Offer saved', { code, plan, interval, trialDays: o.trialDays, percentOff, amountOff, requireCard: o.requireCard });
  return { code, url: `${await appUrl()}/start?offer=${code}` };
});

/**
 * Stripe tells us about subscriptions and invoices. The signature is checked with the signing secret Deploy stored;
 * each event is handled once (stripeEvents/{id}); the subscription is then read back from Stripe, so events that come
 * late or out of order change nothing.
 */
export const stripeWebhook = onRequest({ timeoutSeconds: 60, memory: '256MiB', maxInstances: 5, concurrency: 20, secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SMTP_URL, WEBPUSH_KEYS] }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).send('POST only'); return; }
  const cfg = await payConfig(true);
  const pay = payWith(STRIPE_SECRET_KEY.value(), cfg.mode);
  const secret = (STRIPE_WEBHOOK_SECRET.value() || '').trim();
  if (!pay || !secret || secret === 'none') { res.status(503).send('Payments are off.'); return; }
  let ev: Awaited<ReturnType<Pay['event']>>;
  try { ev = await pay.event(req.rawBody, String(req.headers['stripe-signature'] || ''), secret); } catch {
    logger.warn('Stripe webhook with a wrong signature');
    res.status(400).send('Wrong signature'); return;
  }
  if (ev.live !== (cfg.mode === 'live')) { res.json({ received: true, ignored: 'other mode' }); return; }
  const seen = db().doc(`stripeEvents/${ev.id}`);
  try { await seen.create({ type: ev.type, at: Date.now(), until: Date.now() + 30 * DAY_MS }); } catch { res.json({ received: true, duplicate: true }); return; }
  try {
    if (ev.subscription) {
      const q = await db().collection('payments').where('subscriptionId', '==', ev.subscription).limit(1).get();
      const orgId = q.docs[0]?.id;
      const readAt = Date.now();
      const sub = orgId ? await pay.getSubscription(ev.subscription) : null;
      const b = orgId && sub ? await saveBilling(orgId, sub, readAt) : null;
      if (orgId && b) {
        await confirmedOnce(orgId, b);
        await tellOwners(orgId, ev.type, b);
      }
      logger.info('Stripe event', { type: ev.type, orgId: orgId || null, status: b?.status || null });
    } else if (ev.customer && /^customer\.(updated|tax_id\.)/.test(ev.type)) {
      // A new billing address or VAT ID on Stripe's page: reverse charge or German VAT again (without Stripe Tax).
      const q = await db().collection('payments').where('customerId', '==', ev.customer).limit(1).get();
      const pd = q.docs[0]?.data() as PayDoc | undefined;
      if (pd && cfg.tax?.mode === 'rate' && cfg.tax.rateId) {
        const info = await pay.taxInfo(ev.customer);
        if (info.country) await pay.setReverse(ev.customer, pd.subscriptionId || null, reverseCharge(info.country, info.vatIds > 0), cfg.tax.rateId);
      }
    }
    res.json({ received: true });
  } catch (e) {
    await seen.delete().catch(() => {});
    logger.error('Stripe event not handled', { type: ev.type, id: ev.id, message: String((e as Error)?.message || e) });
    res.status(500).send('Not handled, send it again.');
  }
});

/** A payment that didn't go through, and the end of a trial: the owners hear it on their phones (Stripe emails too). */
async function tellOwners(orgId: string, type: string, b: Billing) {
  const owners = (await db().collection(`orgs/${orgId}/members`).where('role', 'in', ['owner', 'admin']).get()).docs.map((d) => d.id);
  if (type === 'invoice.payment_failed') {
    await Promise.all(owners.map((uid) => notify(uid, (lang) => ({
      title: tr(lang, 'Payment didn\'t go through'),
      body: tr(lang, 'Stripe couldn\'t charge the card for Fratius. Check the card under Account, then Plan and billing.'),
      url: '/plan', tag: `pay-${orgId}`,
    })).catch(() => 0)));
  } else if (type === 'customer.subscription.trial_will_end' && b.status === 'trialing' && b.card) {
    await Promise.all(owners.map((uid) => notify(uid, (lang) => ({
      title: tr(lang, 'Your free trial ends soon'),
      body: tr(lang, 'Your plan starts on {date} and the card is charged then. Change or cancel it under Account, then Plan and billing.', { date: new Date(b.trialEnd).toLocaleDateString(payLoc(lang), { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' }) }),
      url: '/plan', tag: `pay-${orgId}`,
    })).catch(() => 0)));
  }
}

/** A company that is closed: its plan ends now, nothing more is charged (Stripe keeps its invoices). */
async function endPlan(orgId: string) {
  const p = (await payDoc(orgId).get()).data() as PayDoc | undefined;
  if (!p?.subscriptionId) return;
  const pay = payWith(STRIPE_SECRET_KEY.value(), (await payConfig()).mode);
  if (!pay) { logger.error('Plan of a closed company not cancelled: payments are off', { orgId, subscription: p.subscriptionId }); return; }
  await pay.cancelNow(p.subscriptionId);
  await payDoc(orgId).update({ closedAt: Date.now() });
}

/* ---------- 20. The AI test: AI agents on the app creator's own pairs of photos (aitest.ts, agents.ts) ---------- */
// Only the app creator, as themselves. Records (read by the app creator only, written here only):
//   lab/state                   which AI companies have a key, and the next numbers
//   labAgents/{id}              the agents: name, company, model, prices, on or off, and how its last try went
//   labTests/{id}               a pair of photos (lab/{id}/before.jpg and now.jpg in storage) and the new damage marked on it
//   labRuns/{id}                one test: its agents with their prices then, its pairs, how often each is asked
//     lanes/{agentId}           how far one agent is, and what it cost so far
//     turns/{agentId}-{n}       starts a worker for that agent (a long test takes several, one after another)
//     answers/{agent}_{pair}_{n} what the agent answered, how long it took and what it cost
// Every agent works through the pairs in its own worker, so all of them run at the same time.

// (The emulators' key says the AI isn't asked, and they have no other keys: agents.ts, fakeAnswer.)
const LAB_SECRETS = process.env.FUNCTIONS_EMULATOR === 'true' ? [ANTHROPIC_API_KEY] : [ANTHROPIC_API_KEY, AI_TEST_KEYS];
const labFake = () => process.env.FUNCTIONS_EMULATOR === 'true' && ANTHROPIC_API_KEY.value() === 'not-used-in-tests';
function labKeys(): Keys {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return { anthropic: ANTHROPIC_API_KEY.value(), openai: labFake() ? 'fake' : '', google: labFake() ? 'fake' : '' };
  let k: Record<string, unknown> = {};
  try { k = JSON.parse(AI_TEST_KEYS.value() || '{}') as Record<string, unknown>; } catch { /* no keys */ }
  const key = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim() !== 'none' ? v.trim() : '');
  return { anthropic: ANTHROPIC_API_KEY.value(), openai: key(k.openai), google: key(k.google) };
}
interface LabAgent extends Agent { on: boolean; createdAt: number; check?: LabCheck | null }
/** How the agent's last try went: null `trouble` means it answered. `said`: what the AI company answered, as it is. */
interface LabCheck { at: number; trouble: string | null; said: string; ms: number | null }
interface LabTest { n: number; before: string; now: string; marks: Mark[] | null; gone?: boolean }
interface LabRun { n: number; createdAt: number; status: 'running' | 'done' | 'stopped'; agents: (Agent & { id: string })[]; tests: string[]; times: number; endedAt: number | null }
interface LabLane { agentId: string; status: 'running' | 'done' | 'stopped' | 'failed'; turn: number; done: number; failed: number; cost: number; beat: number; trouble: string | null; said: string }
const LAB_PAIRS = 100, LAB_AGENTS = 40, LAB_QUESTIONS = 20_000;

/** One small question, to see that the key, the model's ID and photos work (two plain pictures, a few thousandths of a cent to a cent). */
async function tryAgent(a: Agent): Promise<LabCheck> {
  const at = Date.now();
  try {
    const grey = await fit(await plainPhoto());
    const r = await askAgent(a, labKeys(), [grey, grey], { fake: labFake(), again: false });
    return { at, trouble: null, said: '', ms: r.ms };
  } catch (e) {
    if (!(e instanceof AgentError)) logger.warn('Trying an AI agent failed', { model: a.model, message: String((e as Error)?.message || e) });
    return { at, trouble: e instanceof AgentError ? e.trouble : 'busy', said: e instanceof AgentError ? e.message : '', ms: null };
  }
}

export const aiTest = onCallOnce('aiTest', { secrets: LAB_SECRETS, timeoutSeconds: 180, memory: '1GiB', cpu: 1, concurrency: 8 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid || req.auth?.token?.creator !== true) throw fail('permission-denied', 'Only the app creator can do this.');
  const d = (req.data || {}) as Record<string, unknown>;
  const id = String(d.id || '');
  const needId = () => { if (!ID.test(id)) throw fail('invalid-argument', 'Unknown request.'); };
  const gone = () => fail('not-found', 'What this change was for isn\'t there any more.');
  const agents = db().collection('labAgents'), tests = db().collection('labTests'), runs = db().collection('labRuns'), state = db().doc('lab/state');

  switch (d.action) {
    // The page opens: the first agents are put there once, and the app learns which AI companies have a key.
    case 'open': {
      const k = labKeys();
      const keys = { anthropic: !!k.anthropic, openai: !!k.openai, google: !!k.google };
      await db().runTransaction(async (tx) => {
        const s = (await tx.get(state)).data();
        if (!s?.seeded) FIRST_AGENTS.forEach((a, i) => tx.set(agents.doc(), { ...a, on: true, createdAt: Date.now() + i, check: null }));
        tx.set(state, { seeded: true, keys }, { merge: true });
      });
      return { keys };
    }
    // A new agent, or changes to one. It's asked one small question at once, so a wrong model ID shows here.
    case 'saveAgent': {
      const a = readAgent(d);
      if (!a) throw fail('invalid-argument', 'Fill in the model ID and both prices.');
      if (id) needId();
      const ref = id ? agents.doc(id) : agents.doc();
      const was = (await ref.get()).data() as LabAgent | undefined;
      if (id && !was) throw gone();
      if (!id && (await agents.count().get()).data().count >= LAB_AGENTS) throw fail('resource-exhausted', 'There are {n} agents already. Remove one first.', { n: LAB_AGENTS });
      const check = await tryAgent(a);
      await ref.set({ ...a, on: was ? was.on : true, createdAt: was?.createdAt ?? Date.now(), check });
      return { id: ref.id, check };
    }
    case 'switchAgent': {
      needId();
      if (!(await agents.doc(id).get()).exists) throw gone();
      await agents.doc(id).update({ on: d.on === true });
      return { ok: true };
    }
    case 'tryAgent': {
      needId();
      const a = (await agents.doc(id).get()).data() as LabAgent | undefined;
      if (!a) throw gone();
      const check = await tryAgent(a);
      await agents.doc(id).update({ check });
      return { check };
    }
    // Earlier tests keep the agent's name, model and prices.
    case 'removeAgent': { needId(); await agents.doc(id).delete(); return { ok: true }; }

    // Pairs of photos already uploaded to lab/{id}/before.jpg and now.jpg.
    case 'addPairs': {
      const list = (Array.isArray(d.pairs) ? d.pairs : []) as Record<string, unknown>[];
      const size = (v: unknown) => (Number(v) > 0 && Number(v) < 20_000 ? Math.round(Number(v)) : null);
      if (!list.length || list.length > LAB_PAIRS || !list.every((p) => ID.test(String(p?.id || '')))) throw fail('invalid-argument', 'Unknown request.');
      await pool(list, 8, async (p) => {
        for (const f of ['before', 'now']) if (!(await bucket().file(`lab/${p.id}/${f}.jpg`).exists())[0]) throw fail('not-found', 'A photo is missing from storage. Upload it again.');
      });
      await db().runTransaction(async (tx) => {
        const s = (await tx.get(state)).data();
        const there = await Promise.all(list.map((p) => tx.get(tests.doc(String(p.id)))));
        let n = Number(s?.pairs) || 0;
        list.forEach((p, i) => {
          if (there[i].exists) return;
          tx.create(tests.doc(String(p.id)), { n: ++n, before: `lab/${p.id}/before.jpg`, now: `lab/${p.id}/now.jpg`, bw: size(p.bw), bh: size(p.bh), w: size(p.w), h: size(p.h), marks: null, createdAt: Date.now() + i, gone: false });
        });
        tx.set(state, { pairs: n }, { merge: true });
      });
      return { ok: true };
    }
    // The answer key: where the new damage is on the drop-off photo; an empty list says there is none; null: not marked yet.
    case 'mark': {
      needId();
      const marks = d.marks === null ? null : readMarks(d.marks);
      if (d.marks !== null && !marks) throw fail('invalid-argument', 'Unknown request.');
      const t = (await tests.doc(id).get()).data() as LabTest | undefined;
      if (!t || t.gone) throw gone();
      await tests.doc(id).update({ marks, markedAt: marks ? Date.now() : null });
      return { ok: true };
    }
    // The photos go for good. What was marked stays without them, so the numbers of earlier tests don't change.
    case 'removePairs': {
      if (d.all !== true) needId();
      const list = d.all !== true ? [await tests.doc(id).get()] : (await tests.where('gone', '==', false).get()).docs;
      if (d.all !== true && !list[0].exists) throw gone();
      if ((await runs.where('status', '==', 'running').limit(1).get()).size) throw fail('failed-precondition', 'A test is running. Wait until it\'s done, or stop it.');
      await pool(list, 8, async (t) => {
        await bucket().deleteFiles({ prefix: `lab/${t.id}/` });
        await t.ref.update({ gone: true });
      });
      // All of them: also what was uploaded for pairs that were never saved.
      if (d.all === true) await bucket().deleteFiles({ prefix: 'lab/' });
      return { ok: true };
    }

    case 'start': {
      if ((await runs.where('status', '==', 'running').limit(1).get()).size) throw fail('failed-precondition', 'A test is running. Wait until it\'s done, or stop it.');
      const k = labKeys();
      const on = (await agents.where('on', '==', true).get()).docs.map((x) => ({ ...(x.data() as LabAgent), id: x.id })).filter((a) => k[a.provider]).sort((a, b) => a.createdAt - b.createdAt);
      const pairs = (await tests.where('gone', '==', false).get()).docs.map((x) => ({ ...(x.data() as LabTest), id: x.id })).filter((t) => t.marks).sort((a, b) => a.n - b.n);
      const times = Number(d.times) === 3 ? 3 : 1;
      if (!on.length || !pairs.length) throw fail('failed-precondition', 'Mark at least one pair, and switch on at least one agent with a key.');
      if (on.length * pairs.length * times > LAB_QUESTIONS) throw fail('invalid-argument', 'That\'s too much for one test. Switch off some agents.');
      const ref = runs.doc();
      const n = await db().runTransaction(async (tx) => {
        const s = (await tx.get(state)).data();
        const n = (Number(s?.runs) || 0) + 1, at = Date.now();
        const run: LabRun = { n, createdAt: at, status: 'running', agents: on.map(({ id, name, provider, model, inPerM, outPerM }) => ({ id, name, provider, model, inPerM, outPerM })), tests: pairs.map((t) => t.id), times, endedAt: null };
        tx.set(state, { runs: n }, { merge: true });
        tx.create(ref, run);
        for (const a of on) {
          const lane: LabLane = { agentId: a.id, status: 'running', turn: 1, done: 0, failed: 0, cost: 0, beat: at, trouble: null, said: '' };
          tx.create(ref.collection('lanes').doc(a.id), lane);
          tx.create(ref.collection('turns').doc(`${a.id}-1`), { agentId: a.id, turn: 1, at });
        }
        return n;
      });
      logger.info('AI test started', { run: ref.id, agents: on.length, pairs: pairs.length, times });
      return { id: ref.id, n };
    }
    case 'stop': {
      needId();
      const lanes = await runs.doc(id).collection('lanes').get();
      if (lanes.empty) throw gone();
      // Done meanwhile (the tap waited for a connection): it stays done.
      if ((await runs.doc(id).get()).data()?.status !== 'running') return { ok: true };
      const b = db().batch();
      lanes.docs.forEach((l) => { if ((l.data() as LabLane).status === 'running') b.update(l.ref, { status: 'stopped' }); });
      b.update(runs.doc(id), { status: 'stopped', endedAt: Date.now() });
      await b.commit();
      return { ok: true };
    }
    // Goes on where a stopped or cut-off test was, and asks again what got no answer.
    case 'resume': {
      needId();
      const run = (await runs.doc(id).get()).data() as LabRun | undefined;
      if (!run) throw gone();
      const other = (await runs.where('status', '==', 'running').limit(2).get()).docs.some((x) => x.id !== id);
      if (other) throw fail('failed-precondition', 'A test is running. Wait until it\'s done, or stop it.');
      if ((await db().getAll(...run.tests.map((t) => tests.doc(t)), { fieldMask: ['gone'] })).some((t) => !t.exists || t.data()?.gone)) throw fail('failed-precondition', 'Some of its photos were deleted. Start a new test.');
      // The agents with something left to do. One still at work (another tap, or the page was behind) is left alone.
      const lanes = (await runs.doc(id).collection('lanes').get()).docs.map((l) => ({ ref: l.ref, x: l.data() as LabLane }))
        .filter(({ x }) => !(x.status === 'done' && !x.failed) && !(x.status === 'running' && Date.now() - x.beat < LAB_STUCK));
      // First their new turn, so an old worker still at it stops writing; then what failed is taken away and asked again.
      const b = db().batch();
      lanes.forEach(({ ref, x }) => b.update(ref, { status: 'running', turn: x.turn + 1, trouble: null, said: '', beat: Date.now() }));
      b.update(runs.doc(id), { status: 'running', endedAt: null });
      await b.commit();
      for (const { ref, x } of lanes) {
        const his = (await runs.doc(id).collection('answers').where('agentId', '==', x.agentId).select('ok', 'cost').get()).docs;
        const bad = his.filter((q) => !q.data().ok), kept = his.filter((q) => q.data().ok);
        for (let i = 0; i < bad.length; i += 400) { const c = db().batch(); bad.slice(i, i + 400).forEach((q) => c.delete(q.ref)); await c.commit(); }
        await ref.update({ done: kept.length, failed: 0, cost: round(kept.reduce((n, q) => n + (Number(q.data().cost) || 0), 0)) });
        await runs.doc(id).collection('turns').doc(`${x.agentId}-${x.turn + 1}`).set({ agentId: x.agentId, turn: x.turn + 1, at: Date.now() });
      }
      await labEnd(id);
      return { ok: true };
    }
    // The numbers of one test, worked out from its answers and what is marked now.
    case 'results': {
      needId();
      const run = (await runs.doc(id).get()).data() as LabRun | undefined;
      if (!run) throw gone();
      const [answers, keyed] = await Promise.all([
        runs.doc(id).collection('answers').select('agentId', 'testId', 'ok', 'ms', 'cost', 'changes').get(),
        db().getAll(...run.tests.map((t) => tests.doc(t)), { fieldMask: ['marks'] }),
      ]);
      const marks = new Map<string, Mark[]>();
      keyed.forEach((t) => { const m = t.data()?.marks as Mark[] | null | undefined; if (m) marks.set(t.id, m); });
      const list = answers.docs.map((a) => a.data() as Answer);
      return { agents: scores(run.agents.map((a) => a.id), list, marks), pairs: byPair(list, marks) };
    }
    default: throw fail('invalid-argument', 'Unknown request.');
  }
});

/** An agent that has been silent for this long has lost its worker (longer than one worker may live). */
const LAB_STUCK = 10 * 60_000;
/** How many questions one agent is asked at the same time, and how long a worker takes new ones before the next takes over. */
const LAB_AT_ONCE = 4, LAB_TURN_MS = 330_000;

/** The test is over once no agent is at work any more. */
async function labEnd(runId: string) {
  const ref = db().doc(`labRuns/${runId}`);
  await db().runTransaction(async (tx) => {
    const [run, lanes] = [await tx.get(ref), await tx.get(ref.collection('lanes'))];
    if (run.data()?.status !== 'running' || lanes.docs.some((l) => (l.data() as LabLane).status === 'running')) return;
    tx.update(ref, { status: 'done', endedAt: Date.now() });
  });
}

/** One agent's worker: asks what isn't answered yet, a few at a time, and hands over to the next worker before its time is up. */
export const aiTestTurn = onDocumentCreated({
  document: 'labRuns/{runId}/turns/{turnId}', secrets: LAB_SECRETS, timeoutSeconds: 540, memory: '2GiB', cpu: 1, concurrency: 2, maxInstances: 20,
}, async (e) => {
  const t0 = Date.now();
  const { runId, turnId } = e.params;
  const { agentId, turn } = (e.data?.data() || {}) as { agentId?: string; turn?: number };
  const ref = db().doc(`labRuns/${runId}`), lane = ref.collection('lanes').doc(String(agentId));
  // The same turn can be announced twice: only the first one works.
  const mine = await db().runTransaction(async (tx) => {
    const t = await tx.get(ref.collection('turns').doc(turnId));
    if (!t.exists || t.data()?.taken) return false;
    tx.update(t.ref, { taken: Date.now() });
    return true;
  });
  const run = (await ref.get()).data() as LabRun | undefined;
  const a = run?.agents.find((x) => x.id === agentId);
  if (!mine || !run || !a) return;
  const at = async () => { const l = (await lane.get()).data() as LabLane | undefined; return !!l && l.status === 'running' && l.turn === turn; };
  const had = new Set((await ref.collection('answers').where('agentId', '==', a.id).select().get()).docs.map((x) => x.id));
  const todo = run.tests.flatMap((testId) => Array.from({ length: run.times }, (_, i) => ({ testId, id: `${a.id}_${testId}_${i + 1}`, time: i + 1 }))).filter((q) => !had.has(q.id));
  // The photos of the pairs being asked about, opened once for all of an agent's questions about them.
  const open = new Map<string, Promise<Sent[]>>();
  const photosOf = (testId: string) => {
    let p = open.get(testId);
    if (!p) {
      p = Promise.all(['before', 'now'].map(async (f) => fit(await download(`lab/${testId}/${f}.jpg`))));
      p.catch(() => {});
      open.set(testId, p);
      if (open.size > LAB_AT_ONCE + 2) open.delete(open.keys().next().value as string);
    }
    return p;
  };
  const keys = labKeys();
  let over = false;
  await pool(todo, LAB_AT_ONCE, async (q) => {
    if (over || Date.now() - t0 > LAB_TURN_MS) return;
    if (!(await at())) { over = true; return; }
    let rec: Record<string, unknown>, ended: { trouble: string; said: string } | null = null;
    try {
      const r = await askAgent(a, keys, await photosOf(q.testId), { fake: labFake() });
      rec = { ok: true, ms: r.ms, inTok: r.inTok, outTok: r.outTok, cost: r.cost, comparable: r.reading.comparable, issue: r.reading.issue, changes: r.reading.changes };
    } catch (err) {
      const t = err instanceof AgentError ? err : new AgentError('rejected', String((err as Error)?.message || err));
      if (!(err instanceof AgentError)) logger.error('An AI test question failed', { runId, model: a.model, message: t.message });
      const x = err as { cost?: number; ms?: number };
      rec = { ok: false, trouble: t.trouble, said: t.message, ms: x.ms || 0, inTok: 0, outTok: 0, cost: x.cost || 0, comparable: null, issue: null, changes: [] };
      if (FOR_GOOD.includes(t.trouble)) ended = { trouble: t.trouble, said: t.message };
    }
    // Stopped or handed over meanwhile: this answer is left out, the next worker asks again.
    if (over || !(await at())) { over = true; return; }
    if (ended) {
      over = true;
      await lane.update({ status: 'failed', ...ended, beat: Date.now() });
      return;
    }
    const b = db().batch();
    b.create(ref.collection('answers').doc(q.id), { agentId: a.id, testId: q.testId, time: q.time, at: Date.now(), ...rec });
    b.update(lane, { done: FieldValue.increment(1), failed: FieldValue.increment(rec.ok ? 0 : 1), cost: FieldValue.increment(rec.cost as number), beat: Date.now(), ...(rec.ok ? {} : { trouble: rec.trouble, said: rec.said }) });
    await b.commit().catch((err) => logger.warn('An AI test answer wasn\'t kept', { runId, id: q.id, message: String((err as Error)?.message || err) }));
  });
  if (await at()) {
    const n = (await ref.collection('answers').where('agentId', '==', a.id).count().get()).data().count;
    if (n < run.tests.length * run.times) {
      const next = turn! + 1;
      await lane.update({ turn: next, beat: Date.now() });
      await ref.collection('turns').doc(`${a.id}-${next}`).set({ agentId: a.id, turn: next, at: Date.now() });
      return;
    }
    await lane.update({ status: 'done', beat: Date.now() });
  }
  await labEnd(runId);
});
