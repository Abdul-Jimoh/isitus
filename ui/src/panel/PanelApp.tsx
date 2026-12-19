import React, { useEffect, useMemo, useRef, useState } from 'react';
import { rovo, view } from '@forge/bridge';
import { invoke } from '../../../src/frontend/api';
import { timeAgo } from '../../../src/frontend/format';
import { VERDICT_LABEL } from '../../../src/domain/history';
import { timelineLayout } from '../../../src/domain/timeline';
import type { Finding, Verdict } from '../../../src/domain/match';
import type { StoredVerdict } from '../../../src/storage/repo';
import { ErrorNote, ExternalLink, Spinner } from '../kit';

type PanelResult = { ok: true; verdict: StoredVerdict | null; note: string | null; recordsAt?: string | null } | { ok: false; error: string };

const CARD: Record<Verdict, { bg: string; chip: string; chipText: string }> = {
  'likely-upstream': { bg: 'var(--danger-bg)', chip: 'var(--danger-bold)', chipText: 'var(--inverse)' },
  partial: { bg: 'var(--warning-bg)', chip: 'var(--warning-bold)', chipText: 'var(--ds-text-warning-inverse, #172b4d)' },
  'no-vendor-issue': { bg: 'var(--success-bg)', chip: 'var(--success-bold)', chipText: 'var(--inverse)' },
};

const BAR: Record<string, string> = {
  critical: 'var(--danger-bold)',
  major: 'var(--ds-background-accent-orange-bolder, #e56910)',
  minor: 'var(--warning-bold)',
};

const hhmm = (iso: string) => `${new Date(iso).toISOString().slice(11, 16)} UTC`;

function relative(f: Finding) {
  const m = f.minutesBeforeAlert;
  const span = Math.abs(m) >= 120 ? `${Math.round(Math.abs(m) / 60)} h` : `${Math.abs(m)} min`;
  return m >= 0 ? `started ${span} before the alert` : `started ${span} after the alert`;
}

/**
 * Jira can open the chat without the prompt (a chat already open, or another agent selected), and the bridge
 * does not report it, so the request stays on screen ready to copy.
 */
function DraftHelp({ prompt }: { prompt: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    field.current?.select();
    const ok = await navigator.clipboard.writeText(prompt).then(() => true, () => document.execCommand('copy'));
    setCopied(ok);
  };
  return (
    <div className="banner">
      <div className="stack grow">
        <label htmlFor="draft-prompt" className="small">
          If the chat opened empty, choose the Is It Us? agent there and paste this:
        </label>
        <div className="row">
          <input id="draft-prompt" ref={field} className="field grow" style={{ minWidth: 0 }} readOnly value={prompt} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Timeline({ v }: { v: StoredVerdict }) {
  const t = useMemo(() => timelineLayout(v.findings, v.openedAt, new Date()), [v]);
  const rows = Math.max(1, t.bars.length);
  const height = 34 + rows * 28 + 22;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="spread small">
        <span className="strong muted">Timeline</span>
        <span className="faint">First alert at {hhmm(v.openedAt)}</span>
      </div>
      <div
        role="img"
        aria-label={`Timeline: ${t.bars.length ? t.bars.map((b) => b.label).join('; ') : 'no vendor incidents'} around the alert at ${hhmm(v.openedAt)}`}
        style={{ position: 'relative', height, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', background: 'var(--surface)' }}
      >
        <div style={{ position: 'absolute', top: 0, bottom: 22, left: `${t.windowLeft}%`, width: `${t.windowWidth}%`, background: 'var(--info-bg)' }} />
        <div className="small" style={{ position: 'absolute', top: 4, right: `calc(${100 - t.windowLeft}% + 4px)`, whiteSpace: 'nowrap', color: 'var(--info-text)', fontSize: 10 }}>
          matching window
        </div>
        <div style={{ position: 'absolute', top: 0, bottom: 22, left: `${t.alert}%`, width: 2, background: 'var(--text)' }} />
        {t.bars.length ? (
          t.bars.map((b, i) => (
            <div
              key={b.key}
              data-tip={b.label}
              style={{
                position: 'absolute',
                top: 30 + i * 28,
                left: `${b.left}%`,
                width: `${b.width}%`,
                height: 22,
                borderRadius: `${b.clippedStart ? 0 : 4}px ${b.clippedEnd ? 0 : 4}px ${b.clippedEnd ? 0 : 4}px ${b.clippedStart ? 0 : 4}px`,
                background: b.onService ? BAR[b.impact] ?? 'var(--warning-bold)' : 'var(--ds-background-accent-gray-subtler, #dcdfe4)',
                display: 'flex',
                alignItems: 'center',
                padding: '0 6px',
                fontSize: 11,
                fontWeight: 600,
                color: b.onService ? 'var(--ds-text-accent-gray-bolder, #091e42)' : 'var(--subtle)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {b.label}
            </div>
          ))
        ) : (
          <div className="small faint" style={{ position: 'absolute', top: 32, left: 8 }}>
            No vendor incident near the alert
          </div>
        )}
        <div
          className="small faint"
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 22, borderTop: '1px solid var(--border)', fontSize: 10 }}
        >
          {t.ticks.map((x) => (
            <span
              key={x.label}
              style={{
                position: 'absolute',
                top: 3,
                left: `${x.at}%`,
                whiteSpace: 'nowrap',
                transform: x.at === 0 ? 'translateX(4px)' : x.at === 100 ? 'translateX(calc(-100% - 4px))' : 'translateX(-50%)',
                fontWeight: x.label === 'alert' ? 600 : 400,
              }}
            >
              {x.label}
            </span>
          ))}
        </div>
      </div>
      <span className="small faint">
        A vendor incident counts if it was open at the alert, ended up to 15 minutes before it, or started up to 45 minutes after. Grey bars are
        on vendor components not mapped to this incident's services.
      </span>
    </div>
  );
}

export default function PanelApp() {
  const [data, setData] = useState<PanelResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [issueKey, setIssueKey] = useState<string | null>(null);
  const [rovoOn, setRovoOn] = useState(false);
  const [drafting, setDrafting] = useState(false);

  useEffect(() => {
    invoke<PanelResult>('getVerdict').then(setData);
    view.getContext().then((c) => setIssueKey(((c.extension as { issue?: { key?: string } })?.issue?.key) ?? null));
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);

  const checkNow = async () => {
    setBusy(true);
    setData(await invoke<PanelResult>('checkNow'));
    setBusy(false);
  };
  const again = (
    <button className="btn" disabled={busy} onClick={checkNow}>
      {busy ? 'Checking…' : 'Check again'}
    </button>
  );
  const prompt = `Draft a customer update for ${issueKey}`;
  const draft = rovoOn && issueKey ? (
    <button
      className="btn primary"
      onClick={() => {
        setDrafting(true);
        rovo
          .open({ type: 'forge', agentKey: 'isitus-agent', agentName: 'Is It Us?', prompt })
          .catch((e) => console.error('Rovo did not open', e));
      }}
    >
      Draft customer update
    </button>
  ) : null;

  if (!data) return <Spinner label="Loading" />;
  if (!data.ok) return <ErrorNote message={data.error} />;
  const v = data.verdict;
  if (!v) {
    return (
      <div className="stack" style={{ gap: 12, padding: 2 }}>
        <p className="muted">{data.note ?? 'No verdict yet. Is It Us? checks new incidents automatically when they are created.'}</p>
        {!data.note ? <div>{again}</div> : null}
      </div>
    );
  }
  const card = CARD[v.verdict];
  const onService = v.findings.filter((f) => f.kind !== 'other-component');
  const shown = (onService.length ? onService : v.findings).slice(0, 4);

  return (
    <div className="stack" style={{ gap: 16, padding: 2 }}>
      <div style={{ background: card.bg, borderRadius: 10, padding: 16 }} className="stack">
        <span className="loz" style={{ alignSelf: 'flex-start', background: card.chip, color: card.chipText }}>
          {VERDICT_LABEL[v.verdict]}
        </span>
        <p style={{ fontSize: 16, lineHeight: '22px', fontWeight: 600 }}>{v.headline}</p>
        <span className="small muted">
          Checked {v.vendorsChecked.length} vendor{v.vendorsChecked.length === 1 ? '' : 's'} {timeAgo(v.checkedAt)}, against their own status pages.
          {data.recordsAt ? ` Vendor incidents below are as of ${timeAgo(data.recordsAt)}.` : ''}
        </span>
      </div>

      <Timeline v={v} />

      {v.findings.length ? (
        <div className="stack" style={{ gap: 10 }}>
          <span className="small strong muted">Evidence</span>
          {shown.map((f) => (
            <div key={`${f.vendorId}:${f.incidentId}`} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
              <span className={`dot ${f.kind === 'other-component' ? '' : 'danger'}`} style={{ marginTop: 6 }} aria-hidden="true" />
              <div className="stack" style={{ gap: 2 }}>
                <ExternalLink href={f.url}>
                  {f.vendorName}: {f.incidentName}
                </ExternalLink>
                <span className="small muted">
                  {f.impact} · {f.resolvedAt ? 'resolved' : f.status} · {relative(f)}
                </span>
                {f.services.length ? (
                  <span className="small muted">
                    Hits {f.services.map((s) => (s.ownerTeam ? `${s.name} (owner: ${s.ownerTeam})` : s.name)).join(', ')}
                  </span>
                ) : f.componentNames.length ? (
                  <span className="small faint">On {f.componentNames.slice(0, 3).join(', ')}</span>
                ) : null}
              </div>
            </div>
          ))}
          {v.findings.length > shown.length ? <span className="small faint">{v.findings.length - shown.length} more in the comment.</span> : null}
        </div>
      ) : null}

      <span className="small faint">
        Checked {v.vendorsChecked.join(', ') || 'no vendors'}.
        {v.staleVendors.length ? ` Live status unavailable for ${v.staleVendors.join(', ')}; used the last stored status.` : ''}
      </span>
      {data.note ? <span className="small">{data.note}</span> : null}
      <div className="row wrap">
        {draft}
        {again}
      </div>
      {drafting ? <DraftHelp prompt={prompt} /> : null}
    </div>
  );
}
