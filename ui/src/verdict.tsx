import React, { useMemo, type ReactNode } from 'react';
import { VERDICT_LABEL } from '../../src/domain/history';
import { NOT_CHECKED_TITLE } from '../../src/domain/summary';
import { timelineLayout } from '../../src/domain/timeline';
import { isStrong, type Finding, type Verdict } from '../../src/domain/match';
import { ExternalLink } from './kit';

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
  if (m < 0) return `started ${span} after the alert`;
  return f.longRunning ? `open ${span} before the alert, so it may be unrelated` : `started ${span} before the alert`;
}

/** Neutral, for an incident that could not be compared with any vendor. */
const NOT_CHECKED = {
  bg: 'var(--ds-background-neutral, #f0f1f2)',
  chip: 'var(--ds-background-neutral-bold, #292a2e)',
  chipText: 'var(--inverse)',
};

export function VerdictCard({ verdict, notChecked, headline, children }: { verdict: Verdict; notChecked?: boolean; headline: string; children?: ReactNode }) {
  const card = notChecked ? NOT_CHECKED : CARD[verdict];
  return (
    <div style={{ background: card.bg, borderRadius: 10, padding: 16 }} className="stack">
      <span className="loz" style={{ alignSelf: 'flex-start', background: card.chip, color: card.chipText }}>
        {notChecked ? NOT_CHECKED_TITLE : VERDICT_LABEL[verdict]}
      </span>
      <p style={{ fontSize: 16, lineHeight: '22px', fontWeight: 600 }}>{headline}</p>
      <span className="small muted">{children}</span>
    </div>
  );
}

/** Vendor incidents around the moment the team's incident opened, with the matching window shaded. */
export function Timeline({ findings, openedAt }: { findings: readonly Finding[]; openedAt: string }) {
  const t = useMemo(() => timelineLayout(findings, openedAt, new Date()), [findings, openedAt]);
  const rows = Math.max(1, t.bars.length);
  const height = 34 + rows * 28 + 22;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="spread small">
        <span className="strong muted">Timeline</span>
        <span className="faint">First alert at {hhmm(openedAt)}</span>
      </div>
      <div
        role="img"
        aria-label={`Timeline: ${t.bars.length ? t.bars.map((b) => b.label).join('; ') : 'no vendor incidents'} around the alert at ${hhmm(openedAt)}`}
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
                color: !b.onService ? 'var(--subtle)' : b.impact === 'critical' ? 'var(--inverse)' : 'var(--ds-text-accent-gray-bolder, #091e42)',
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

/** rest says where the findings that are not listed can be seen. */
export function Evidence({ findings, rest }: { findings: readonly Finding[]; rest: string }) {
  if (!findings.length) return null;
  const onService = findings.filter((f) => f.kind !== 'other-component');
  const shown = (onService.length ? onService : findings).slice(0, 4);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <span className="small strong muted">Evidence</span>
      {shown.map((f) => (
        <div key={`${f.vendorId}:${f.incidentId}`} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
          <span className={`dot ${isStrong(f) ? 'danger' : ''}`} style={{ marginTop: 6 }} aria-hidden="true" />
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
      {findings.length > shown.length ? <span className="small faint">{findings.length - shown.length} more {rest}.</span> : null}
    </div>
  );
}
