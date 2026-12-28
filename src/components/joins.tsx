import { useState } from 'react';
import { View } from 'react-native';

import { Button, ConfirmButton, Row, T, fmtWhen, useColors } from '@/components/ui';
import { useSession } from '@/lib/session';
import { AiError, ai } from '@/lib/store';
import { ltr, t } from '@/lib/i18n';
import type { JoinRequest } from '@/lib/types';

/**
 * A driver who signed up with the driver link and waits: who they are, and Approve or Reject. On People and in
 * Review under "Decide" (fix plan 6.2). Owners decide for every station, a station's fleet managers for theirs (ROLES.md).
 */
export function JoinRow({ r, first, showStation }: { r: JoinRequest; first: boolean; showStation: boolean }) {
  const s = useSession();
  const c = useColors();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const decide = async (approve: boolean) => {
    setBusy(approve ? 'yes' : 'no'); setErr(null);
    try { await ai.decideJoinRequest({ orgId: s.org!.id, uid: r.uid, approve }); }
    catch (e) { setErr(e instanceof AiError ? e.message : t('Couldn\'t save that.')); setBusy(null); }
  };
  return (
    <View style={{ gap: 6, borderTopWidth: first ? 0 : 1, borderColor: c.rule, paddingTop: first ? 0 : 10 }}>
      <T v="medium">{r.name}</T>
      <T v="small" selectable>{[r.email, r.phone && ltr(r.phone), r.transporterId ? `Transporter ID ${r.transporterId}` : null, showStation ? r.stationName : null, t('asked {when}', { when: fmtWhen(r.createdAt) })].filter(Boolean).join(' · ')}</T>
      {r.sameTransporterId ? <T v="small" color={c.amber}>{t('{name} in your company already has this Transporter ID.', { name: r.sameTransporterId })}</T> : null}
      <Row>
        <Button small v="primary" title={t('Approve')} loading={busy === 'yes'} disabled={!!busy} onPress={() => decide(true)} />
        <ConfirmButton small v="danger" title={t('Reject')} armedTitle={t('Tap again')} loading={busy === 'no'} disabled={!!busy} onConfirm={() => decide(false)} />
      </Row>
      {err ? <T v="hint" color={c.alert}>{err}</T> : null}
    </View>
  );
}
