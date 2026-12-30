import Constants from 'expo-constants';
import { useState } from 'react';
import { router } from 'expo-router';
import { Platform, Pressable, View } from 'react-native';

import { AllCompanies, MyCompanies } from '@/components/companies';
import { CompanyAdmin } from '@/components/closed';
import { DeleteAccount } from '@/components/deleteaccount';
import { LegalLinks } from '@/components/legal';
import { LanguageCard } from '@/components/language';
import { ViewAsCard } from '@/components/viewas';
import { RoutinesCard } from '@/components/routines';
import { Notifications } from '@/components/pickup';
import { Button, Card, ConfirmButton, Field, Notice, Pill, Row, Screen, Segmented, T, usd, useColors } from '@/components/ui';
import { tokenFrom } from '@/lib/people';
import { authMessage, useSession } from '@/lib/session';
import { failText } from '@/lib/store';
import { ROLE_NAME, TIER_MODEL, TIER_NAME, perPhotoCost, type Tier } from '@/lib/types';
import { comma, loc, t, tp } from '@/lib/i18n';
import { ADDON_VANS, ALL_PLANS, PLAN_NAME, TERMS_VERSION, standing, type PlanId } from '@/lib/billing';
import { usePayMode } from '@/components/billinggate';
import { OffersCard } from '@/components/offers';
import { AcceptTerms } from '@/components/terms';
import { useOutbox } from '@/lib/outbox';
import { versionText } from '@/lib/version';

const unsentText = (n: number) => tp(n, '{n} thing made on this phone isn\'t sent yet. If you sign out, it waits here and goes through when you sign in again on this phone.', '{n} things made on this phone aren\'t sent yet. If you sign out, they wait here and go through when you sign in again on this phone.');

export default function Account() {
  const s = useSession();
  const c = useColors();
  // Sign out asks first, and the question stays until the person answers it (product owner, 2026-11-22: a second tap
  // within 3 seconds read as "Sign out does nothing").
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Uploads and changes of this person still waiting on this phone (they stay through a sign-out). Not the stopped ones:
  // they don't go through by themselves (the strip says so).
  const box = useOutbox();
  const unsent = box.jobs.filter((j) => j.uid === s.user?.uid && j.status === 'queued' && !box.done.has(j.id)).length;
  // The app creator in a company they aren't a member of.
  const outside = s.creator && s.org && !s.companies.some((x) => x.id === s.org!.id);
  const roleName = outside ? t('App creator') : t(ROLE_NAME[s.role || 'driver']);

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T v="h1">{t('Account')}</T>
        {s.mode === 'firebase' ? <T v="hint">{s.user?.name}, {s.user?.email}</T> : <T v="hint">{t('Test mode on this phone')}</T>}
      </View>

      <Card>
        <T v="hint">{t('Company')}</T>
        <T v="h2">{s.org?.name}</T>
        <Row>
          <Pill v="solid" text={roleName} />
          {s.creator && !outside ? <Pill text={t('App creator')} /> : null}
          {s.viewAs && s.mode === 'firebase' ? <Pill v="amber" text={t('You, viewing as this role')} /> : null}
        </Row>
        <T v="hint">
          {s.role === 'owner' ? (s.stations.length === 1 ? t('You see and manage all of {station}.', { station: s.stations[0].name }) : tp(s.stations.length, 'You see and manage all {n} station.', 'You see and manage all {n} stations.'))
            // Only once the stations are in: while they load it isn't "not at a station" (blind test, cause 5.6).
            : s.myStations.length ? t('Station: {stations}.', { stations: s.myStations.map((st) => st.name).join(comma()) }) : s.loaded.stations ? t('Not at a station yet. Ask your fleet manager.') : ''}
          {s.role === 'manager' ? ' ' + t('You approve or reject damage found at your station.') : ''}
          {s.role === 'driver' ? ' ' + t('You scan your own van; your fleet manager reviews the damage checks.') : ''}
        </T>
      </Card>

      <TrialCard />
      <LanguageCard />
      <Notifications />
      <ViewAsCard />
      {/* While viewing as someone, the company stays put: switch back to change it. */}
      {s.viewAs && s.mode === 'firebase' ? null : (
        <>
          <MyCompanies />
          {s.mode === 'firebase' ? <AddCompany /> : null}
          {s.mode === 'firebase' && (s.creator || s.org?.demo) ? <Demo /> : null}
          {s.creator ? <CompanyAdmin /> : null}
          {s.creator ? <AllCompanies /> : null}
          {s.creator ? <OffersCard /> : null}
        </>
      )}

      {s.staff ? <FleetSettings /> : null}
      {s.staff && s.mode === 'firebase' ? <RoutinesCard /> : null}

      {/* Only the app creator picks the AI model (product owner, 2026-11-02); in test mode the phone's own. */}
      {s.seesAiStats ? (
        <Card>
          <T v="h3">{t('AI model for checks')}</T>
          <T v="hint">{t('Used for every type scan and damage check in this company.')}{' ' + t('Each run records its model, time and cost, so the test log can compare them.')}</T>
          {(Object.keys(TIER_MODEL) as Tier[]).map((tier) => (
            <Pressable key={tier} accessibilityRole="radio" accessibilityState={{ checked: s.tier === tier }} onPress={() => s.setTier(tier)}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderWidth: 2, borderColor: s.tier === tier ? c.ink : c.rule, borderRadius: 4, padding: 12, backgroundColor: s.tier === tier ? c.page : 'transparent' }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                {s.tier === tier ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.ink }} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Row><T v="h3">{t(TIER_NAME[tier])}</T><T v="hint">{TIER_MODEL[tier].name}</T></Row>
                <T v="hint">{t(TIER_MODEL[tier].note)}</T>
                <T v="small">{t('About {photo} per photo, so {check} for a 14-photo van check before close-ups.', { photo: usd(perPhotoCost(tier)), check: usd(perPhotoCost(tier) * 14) })}</T>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {/* The automatic damage comparison after every walk-around: on for every company, only the app creator switches
          it (product owner, 2026-11-20; AGB § 5 (4): offered before it is sold, so it can be limited or ended). */}
      {s.seesAiStats && s.mode === 'firebase' ? <CompareSwitch /> : null}
      {s.seesAiStats && s.mode === 'firebase' && s.org?.demo ? <TestPhotosSwitch /> : null}

      {/* The version this phone or browser runs, and whether it's the web app or the phone app (product owner,
          2026-11-02: no server names here). */}
      <Card>
        <T v="h3">{t('Version')}</T>
        {s.mode === 'firebase' ? null : <Notice text={t('Test mode: everything stays on this phone and AI checks are off. Fleet, frames and the camera work.')} />}
        <T v="body">{versionLine()}</T>
      </Card>

      {s.mode === 'firebase' && unsent && !asking ? <Notice text={unsentText(unsent)} /> : null}
      {s.mode === 'firebase' && !asking ? <Button v="danger" title={t('Sign out')} onPress={() => setAsking(true)} /> : null}
      {s.mode === 'firebase' && asking ? (
        <Card>
          <T v="h3">{t('Sign out of Fratius?')}</T>
          {unsent ? <Notice text={unsentText(unsent)} /> : <T v="hint">{t('You can sign in again any time with your email and password.')}</T>}
          <Row>
            <Button v="danger" title={leaving ? t('Signing out…') : t('Sign out')} loading={leaving} onPress={async () => {
              setLeaving(true);
              // Goes to the sign-in screen when it's done (the app's screens are only for someone signed in).
              try { await s.signOut(); } finally { setLeaving(false); }
            }} />
            <Button title={t('Cancel')} disabled={leaving} onPress={() => setAsking(false)} />
          </Row>
        </Card>
      ) : null}
      {s.viewAs ? null : <DeleteAccount />}
      <LegalLinks />
    </Screen>
  );
}

/** The app creator switches the automatic damage comparison on or off for the open company. */
function CompareSwitch() {
  const s = useSession();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async (on: boolean) => {
    setBusy(true); setErr(null);
    try { await s.setAiCompare(on); } catch (e) { setErr(failText(e, 'Switching the automatic damage comparison')); } finally { setBusy(false); }
  };
  // Haiku at about 4,800 image tokens a photo, both photos of every frame of a 12-frame walk-around; Opus on a marked frame.
  const first = (12 * 2 * 4900 * TIER_MODEL.quick.inPerM + 12 * 300 * TIER_MODEL.quick.outPerM) / 1e6;
  const second = (7000 * TIER_MODEL.complex.inPerM + 500 * TIER_MODEL.complex.outPerM) / 1e6;
  return (
    <Card>
      <T v="h3">{t('Automatic damage comparison')}</T>
      <T v="hint">{t('After every walk-around taken with the camera, each photo is compared with the van\'s earlier photo of the same frame. {quick} looks at every pair; {best} takes a second look at what it marks. New damage goes to the station\'s fleet managers to review, and they get a notification.', { quick: TIER_MODEL.quick.name, best: TIER_MODEL.complex.name })}</T>
      <Segmented label={t('Automatic damage comparison')} value={s.aiCompare ? 'on' : 'off'} onChange={(k) => (busy ? null : set(k === 'on'))} options={[['off', t('Off')], ['on', t('On')]]} />
      <T v="small">{t('About {first} per 12-photo walk-around, plus about {second} for each photo the second look checks. The test log shows the real cost.', { first: usd(first), second: usd(second) })}</T>
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

/** Demo companies only, and only the app creator: lets photos be chosen from the phone, to test with prepared ones. */
function TestPhotosSwitch() {
  const s = useSession();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async (on: boolean) => {
    setBusy(true); setErr(null);
    try { await s.setTestPhotos(on); } catch (e) { setErr(failText(e, 'Switching test photos')); } finally { setBusy(false); }
  };
  return (
    <Card>
      <T v="h3">{t('Test photos')}</T>
      <T v="hint">{t('Adds "Choose photo" next to the camera for walk-arounds, dashboard photos and close-ups, for everyone in this demo company. Chosen photos count like camera photos and are marked.')}</T>
      <Segmented label={t('Test photos')} value={s.testPhotos ? 'on' : 'off'} onChange={(k) => (busy ? null : set(k === 'on'))} options={[['off', t('Off')], ['on', t('On')]]} />
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

/**
 * The company's free trial, for its owner, in the web app (plans and payment live on the web; the store apps don't
 * sell anything). The AI allowance per day is the server's (functions/src/billing.ts, AI_DAY).
 */
function TrialCard() {
  const s = useSession();
  const pay = usePayMode();
  if (Platform.OS !== 'web' || s.mode !== 'firebase' || s.role !== 'owner' || s.viewAs) return null;
  // With payments on: the plan, and the way to Plan and billing (plan.tsx).
  if (pay && (pay === 'live' || s.org?.billing?.via === 'stripe')) return <PlanCard />;
  const st = standing(s.org);
  if ((st.standing !== 'trial' && st.standing !== 'trial_over') || !st.trialEnd) return null;
  const day = new Date(st.trialEnd).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' });
  const left = Math.max(1, Math.ceil((st.trialEnd - Date.now()) / 86400_000));
  return (
    <Card>
      <T v="h3">{t('Free trial')}</T>
      <T>{st.standing === 'trial' ? tp(left, '{n} day left, until {day}.', '{n} days left, until {day}.', { day }) : t('The free trial ended on {day}.', { day })}</T>
      <T v="hint">{t('During the trial the AI does up to {checks} damage checks and {reads} other photo readings a day for the company.', { checks: 20, reads: 100 })}</T>
      <T v="hint">{t('Plans and payment are coming soon. Nothing is charged until you choose a plan.')}</T>
    </Card>
  );
}

/** The company's plan, for its owner in the web app, with the way to Plan and billing. */
function PlanCard() {
  const s = useSession();
  const b = s.org?.billing;
  const plan: PlanId | undefined = ALL_PLANS.find((x) => x === b?.plan);
  const day = (ms: number) => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' });
  const st = standing(s.org).standing;
  const line = b?.cardLater && !b.card && st === 'trial' ? `${t('Free until {date}.', { date: day(b.trialEnd || Date.now()) })} ${t('No card yet.')}`
    : !b?.card ? t('No card yet.')
    : st === 'trial' ? t('Free until {date}.', { date: day(b.trialEnd || Date.now()) })
      : b.cancelAt ? t('Cancelled: the plan ends on {date}.', { date: day(b.cancelAt) })
        : b.status === 'past_due' ? t('The last payment didn\'t go through. Check the card.')
          : b.periodEnd ? t('Renews on {date}.', { date: day(b.periodEnd) }) : '';
  return (
    <Card>
      <T v="h3">{t('Plan and billing')}</T>
      {plan ? <T>{PLAN_NAME[plan]}{b?.addon ? ` + ${ADDON_VANS}` : ''} · {b?.interval === 'year' ? t('Yearly') : t('Monthly')} · {b?.vans == null ? t('unlimited vans') : t('{used} of {max} vans in use', { used: s.org?.fleetSize || 0, max: b.vans })}</T> : null}
      {line ? <T v="hint">{line}</T> : null}
      <Button title={t('Plan and billing')} onPress={() => router.push('/plan')} />
    </Card>
  );
}

/** Join another company with a code, or start another one (fleet owners with several companies). */
function AddCompany() {
  const s = useSession();
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [picked, setMode] = useState<'join' | 'create'>('join');
  const [code, setCode] = useState('');
  const [company, setCompany] = useState('');
  const [station, setStation] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pay = usePayMode();
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null); setBusy(true);
    try { await fn(); setOpen(false); setCode(''); setCompany(''); setStation(''); setAccepted(false); } catch (e) { setErr(authMessage(e)); } finally { setBusy(false); }
  };
  // Drivers join other companies with a link; they don't create one (product owner, 2026-11-24).
  const driver = s.role === 'driver' && !s.creator;
  if (!open) return <Button title={driver ? t('Join another company') : t('Join or create another company')} onPress={() => setOpen(true)} />;
  // With live payments a new company starts with a card, on the web (start.tsx); the store apps only join.
  const cardFirst = pay === 'live';
  const mode = driver ? 'join' : picked;
  return (
    <Card>
      <T v="h3">{t('Another company')}</T>
      {driver || (cardFirst && Platform.OS !== 'web') ? null : <Segmented label={t('Another company')} value={mode} onChange={(k) => { setMode(k); setErr(null); }} options={[['join', t('Invite link')], ['create', t('Create a company')]]} />}
      {mode === 'create' && cardFirst && Platform.OS === 'web' ? (
        <Button v="primary" title={t('Create company')} onPress={() => router.push({ pathname: '/start', params: { new: '1' } })} />
      ) : mode === 'join' || cardFirst ? (
        <>
          <Field label={t('Invite link')} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} placeholder="https://…/join/…" />
          <Button v="primary" title={t('Continue')} onPress={() => { const tk = tokenFrom(code); if (tk) router.push({ pathname: '/join/[token]', params: { token: tk } }); else setErr(t('Paste the whole link you were sent.')); }} />
        </>
      ) : (
        <>
          <Field label={t('Company name')} value={company} onChangeText={setCompany} autoCapitalize="words" />
          <Field label={t('First station')} hint={t('you can add more later')} value={station} onChangeText={setStation} autoCapitalize="characters" placeholder={t('For example: DXX1 Berlin')} />
          {TERMS_VERSION ? <AcceptTerms on={accepted} onChange={setAccepted} /> : null}
          <Button v="primary" title={t('Create company')} loading={busy} onPress={() => {
            if (!company.trim()) return setErr(t('Enter the company name.'));
            if (TERMS_VERSION && !accepted) return setErr(t('Accept the terms and the data processing agreement to create the company.'));
            run(() => s.createOrg(company, station, accepted ? TERMS_VERSION : null));
          }} />
        </>
      )}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
      <Button v="link" small title={t('Cancel')} onPress={() => setOpen(false)} />
    </Card>
  );
}

/**
 * A demo company with made-up data, for the app creator only (customers don't get one). Someone still in a demo
 * made before that can remove it here.
 */
function Demo() {
  const s = useSession();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inDemo = !!s.org?.demo;
  const mine = inDemo && s.org?.createdBy === s.user?.uid;
  const logins = s.org?.demoLogins || [];
  const go = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (e) { setErr(authMessage(e)); } finally { setBusy(false); } };
  if (inDemo && !mine) {
    // Only the demo's own logins: someone who joined it by its driver link has a real account (fix plan 6.4).
    if (!logins.some((l) => l.uid === s.user?.uid)) return null;
    return (
      <Card dashed>
        <T v="h3">{t('Demo account')}</T>
        <T v="hint">{t('This is a demo login in a company with made-up data. Whoever made the demo can start it over or remove it.')}</T>
      </Card>
    );
  }
  return (
    <Card dashed>
      <T v="h3">{t('Demo company')}</T>
      {inDemo ? (
        <>
          <T v="hint">{t('You\'re in the demo company. The photos are drawings and no AI was used. Removing it deletes everything in it, including the demo logins.')}</T>
          {logins.length ? (
            <View style={{ gap: 8, backgroundColor: c.page, borderRadius: 4, padding: 10 }}>
              <T v="medium">{t('Try it as someone else')}</T>
              <T v="small">{t('Two of the made-up people have real logins. Sign out and sign in with one, or use a private browser window so you stay signed in here.')}</T>
              {logins.map((l) => (
                <View key={l.uid} style={{ gap: 2 }}>
                  <T v="small">{l.role === 'driver' ? t('Driver: {name}', { name: l.name }) : t('Fleet manager: {name}', { name: l.name })}</T>
                  <T v="body" selectable>{l.email}</T>
                  <T v="body" selectable>{t('Password: {password}', { password: l.password })}</T>
                </View>
              ))}
            </View>
          ) : (s.creator ? <T v="hint">{t('This demo was made before demo logins existed. Start it over to get a driver and a fleet manager you can sign in as.')}</T> : null)}
          {s.creator ? <ConfirmButton title={t('Start the demo over')} armedTitle={t('Tap again: everything in the demo is made new')} loading={busy} onConfirm={() => go(() => s.openDemo(true))} /> : null}
          <ConfirmButton v="danger" title={t('Remove the demo company')} armedTitle={t('Tap again to remove the demo company')} loading={busy} onConfirm={() => go(() => s.removeDemo())} />
        </>
      ) : (
        <>
          <T v="hint">{t('Two stations, two fleet managers, eight drivers, twelve vans with drivers and history, damage checks in every state, a month of tours with fuel figures, refuels, driver records and incidents, to try things without touching your real fleet. Comes with a driver and a fleet manager login.')}</T>
          <Button title={t('Open the demo company')} loading={busy} onPress={() => go(() => s.openDemo())} />
        </>
      )}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

/**
 * Company settings for the fleet records (the owner changes them, managers see them): dashboard photos at the start
 * and end of each tour, and how often drivers' licences are checked.
 */
function FleetSettings() {
  const s = useSession();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const owner = s.role === 'owner';
  const on = !!s.org?.dashScans;
  const months = s.org?.licenceCheckMonths || 6;
  const set = async (patch: Parameters<typeof s.setOrgSettings>[0]) => {
    setBusy(true); setErr(null);
    try { await s.setOrgSettings(patch); } catch (e) { setErr(failText(e, 'Saving the company setting')); } finally { setBusy(false); }
  };
  return (
    <Card>
      <T v="h3">{t('Tours and driver records')}</T>
      <View style={{ gap: 6, opacity: busy ? 0.6 : 1 }}>
        <T v="medium">{t('Dashboard photos on every tour')}</T>
        <Segmented label={t('Dashboard photos')} value={on ? 'on' : 'off'} onChange={(k) => (owner && !busy ? set({ dashScans: k === 'on' }) : null)} options={[['off', t('Off')], ['on', t('On')]]} />
        <T v="small">
          {on ? t('Drivers photograph the dashboard when a tour starts and when it ends. The AI reads the odometer, fuel or battery and warning lights; the driver checks the numbers. You get kilometres and fuel per tour and per driver in the Data tab.')
            : t('When on, drivers photograph the dashboard at the start and end of each tour, for kilometres, fuel and warning lights per tour and per driver.')}
          {s.org?.dashScansBy ? ' ' + (s.org.dashScansAt ? t('Changed by {name}, {day}.', { name: s.org.dashScansBy, day: new Date(s.org.dashScansAt).toLocaleDateString(loc()) }) : t('Changed by {name}.', { name: s.org.dashScansBy })) : ''}
        </T>
        {owner && !on ? <T v="small" color={c.amber}>{t('Before you turn it on: this records how employees work. Tell your drivers what is recorded and why, and if the company has a works council (Betriebsrat), agree it with them first.')}</T> : null}
      </View>
      <View style={{ gap: 6, borderTopWidth: 1, borderColor: c.rule, paddingTop: 10, opacity: busy ? 0.6 : 1 }}>
        <T v="medium">{t('Check drivers\' licences every')}</T>
        <Segmented label={t('Licence check interval')} value={String(months)} onChange={(k) => (owner && !busy ? set({ licenceCheckMonths: Number(k) }) : null)} options={[['3', tp(3, '{n} month', '{n} months')], ['6', tp(6, '{n} month', '{n} months')], ['12', tp(12, '{n} month', '{n} months')]]} />
        <T v="small">{t('The next check shows on each driver\'s record and in Review. Every 6 months is common practice.')}</T>
      </View>
      {!owner ? <T v="small">{t('The fleet owner changes these.')}</T> : null}
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </Card>
  );
}

/**
 * "1.0.0-r12 (d60bda2), web app": the store version, the release number of the Deploy it came from (the GitHub
 * Release v1.0.0-r12 lists what it contains), the commit, and where it runs. Each Deploy updates the app without
 * changing the store version, so the release number is what tells two phones apart.
 */
function versionLine() {
  const b = (Constants.expoConfig?.extra as { build?: { sha?: string; at?: string; release?: unknown } } | undefined)?.build;
  const where = Platform.OS === 'web' ? t('web app') : Constants.appOwnership === 'expo' ? 'Expo Go' : t('phone app');
  return versionText({ version: Constants.expoConfig?.version || '', release: b?.release, sha: b?.sha, at: b?.at, where });
}
