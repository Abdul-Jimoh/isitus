import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, Link, Lozenge, SectionMessage, Stack, Text } from '@forge/react';
import type { Finding } from '../domain/match';
import type { StoredVerdict } from '../storage/repo';
import { invoke } from './api';
import { timeAgo } from './format';

type PanelResult = { ok: true; verdict: StoredVerdict | null; note: string | null } | { ok: false; error: string };

const LOZENGE: Record<StoredVerdict['verdict'], { label: string; appearance: 'removed' | 'moved' | 'success' }> = {
  'likely-upstream': { label: 'Likely upstream', appearance: 'removed' },
  partial: { label: 'Partial', appearance: 'moved' },
  'no-vendor-issue': { label: 'No vendor issue', appearance: 'success' },
};

const when = (f: Finding) => {
  const m = f.minutesBeforeAlert;
  const span = Math.abs(m) >= 120 ? `${Math.round(Math.abs(m) / 60)} h` : `${Math.abs(m)} min`;
  return m >= 0 ? `${span} before` : `${span} after`;
};

function FindingRow({ f }: { f: Finding }) {
  const where = f.services.length ? `Affects ${f.services.map((s) => s.name).join(', ')}` : f.componentNames.slice(0, 3).join(', ');
  return (
    <Stack space="space.025">
      <Link href={f.url} openNewTab>{`${f.vendorName}: ${f.incidentName}`}</Link>
      <Text size="small" color="color.text.subtle">
        {`${f.impact} impact · ${f.resolvedAt ? 'resolved' : f.status} · started ${when(f)} this incident${where ? ` · ${where}` : ''}`}
      </Text>
    </Stack>
  );
}

function Panel() {
  const [data, setData] = useState<PanelResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke<PanelResult>('getVerdict').then(setData);
  }, []);

  const checkNow = async () => {
    setBusy(true);
    setData(await invoke<PanelResult>('checkNow'));
    setBusy(false);
  };
  const again = (
    <Button spacing="compact" isDisabled={busy} onClick={checkNow}>
      {busy ? 'Checking…' : 'Check again'}
    </Button>
  );

  if (!data) return <Text>Loading…</Text>;
  if (!data.ok) return <SectionMessage appearance="error"><Text>{data.error}</Text></SectionMessage>;
  const v = data.verdict;
  if (!v) {
    return (
      <Stack space="space.100">
        <Text>{data.note ?? 'No verdict yet. Is It Us? checks new incidents automatically when they are created.'}</Text>
        {!data.note && again}
      </Stack>
    );
  }
  const lz = LOZENGE[v.verdict];
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={lz.appearance} isBold>{lz.label}</Lozenge>
        <Text size="small" color="color.text.subtlest">{`checked ${timeAgo(v.checkedAt)}`}</Text>
      </Inline>
      <Text>{v.headline}</Text>
      {v.findings.slice(0, 5).map((f) => <FindingRow key={`${f.vendorId}:${f.incidentId}`} f={f} />)}
      {v.findings.length > 5 && <Text size="small">{`${v.findings.length - 5} more in the comment.`}</Text>}
      <Text size="small" color="color.text.subtlest">
        {`Checked ${v.vendorsChecked.join(', ') || 'no vendors'}.${v.staleVendors.length ? ` Live status unavailable for ${v.staleVendors.join(', ')}; used the last stored status.` : ''}`}
      </Text>
      {data.note && <Text size="small">{data.note}</Text>}
      {again}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
