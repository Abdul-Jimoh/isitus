import React, { useEffect, useRef, useState } from 'react';
import { rovo, view } from '@forge/bridge';
import { invoke } from '../../../src/frontend/api';
import { coverageNotes, nothingChecked } from '../../../src/domain/summary';
import { timeAgo } from '../../../src/frontend/format';
import type { StoredVerdict } from '../../../src/storage/repo';
import { ErrorNote, Spinner } from '../kit';
import { Evidence, Timeline, VerdictCard } from '../verdict';

type PanelResult = { ok: true; verdict: StoredVerdict | null; note: string | null; recordsAt?: string | null } | { ok: false; error: string };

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

  return (
    <div className="stack" style={{ gap: 16, padding: 2 }}>
      <VerdictCard
        verdict={v.verdict}
        notChecked={nothingChecked({ verdict: v.verdict, vendorsChecked: v.vendorsChecked.length })}
        headline={v.headline}
      >
        {v.vendorsChecked.length
          ? `Checked ${v.vendorsChecked.length} vendor${v.vendorsChecked.length === 1 ? '' : 's'} ${timeAgo(v.checkedAt)}, against their own status pages.`
          : `Last tried ${timeAgo(v.checkedAt)}.`}
        {data.recordsAt ? ` Vendor incidents below are as of ${timeAgo(data.recordsAt)}.` : ''}
      </VerdictCard>

      <Timeline findings={v.findings} openedAt={v.openedAt} />

      <Evidence findings={v.findings} rest="in the comment" />

      <span className="small faint">
        {[
          ...(v.vendorsChecked.length ? [`Checked ${v.vendorsChecked.join(', ')}.`] : []),
          ...coverageNotes({ stale: v.staleVendors, unread: v.unreadVendors, unlinked: v.unlinkedVendors, unknownServices: v.unknownServices }),
        ].join(' ')}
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
