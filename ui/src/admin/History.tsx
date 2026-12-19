import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../src/frontend/api';
import { duration } from '../../../src/domain/mcp-text';
import { VERDICT_LABEL, weeklyCounts, type HistoryReport, type PeriodKey } from '../../../src/domain/history';
import type { Verdict } from '../../../src/domain/match';
import { Banner, downloadText, ErrorNote, ExternalLink, IssueLink, Lozenge, Modal, Segmented, Spinner, Tile, type Tone } from '../kit';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'quarter', label: 'This quarter' },
];

export const VERDICT_TONE: Record<Verdict, Tone> = { 'likely-upstream': 'danger', partial: 'warning', 'no-vendor-issue': 'success' };
const COLOR: Record<Verdict, string> = {
  'likely-upstream': 'var(--danger-bold)',
  partial: 'var(--warning-bold)',
  'no-vendor-issue': 'var(--ds-background-accent-gray-subtler, #b3b9c4)',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

function WeekChart({ report }: { report: HistoryReport }) {
  const weeks = useMemo(() => weeklyCounts(report), [report]);
  const max = Math.max(1, ...weeks.map((w) => w.likelyUpstream + w.partial + w.noVendorIssue));
  const label = (w: (typeof weeks)[number]) =>
    `Week of ${dayLabel(w.start)}: ${w.likelyUpstream} likely upstream, ${w.partial} partial, ${w.noVendorIssue} no vendor issue`;
  return (
    <div className="card pad stack" style={{ gap: 12 }}>
      <div className="spread">
        <div className="strong">Incidents by week</div>
        <div className="row wrap small muted" style={{ gap: 14 }}>
          {(['likely-upstream', 'partial', 'no-vendor-issue'] as Verdict[]).map((v) => (
            <span key={v} className="row" style={{ gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: COLOR[v] }} aria-hidden="true" />
              {VERDICT_LABEL[v]}
            </span>
          ))}
        </div>
      </div>
      <div role="img" aria-label={`Incidents by week, ${report.period.label}`} style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120, borderBottom: '1px solid var(--border)' }}>
        {weeks.map((w) => (
          <div key={w.start} data-tip={label(w)} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 2 }}>
            {(['noVendorIssue', 'partial', 'likelyUpstream'] as const).map((k, i) =>
              w[k] ? (
                <span
                  key={k}
                  style={{
                    height: `${(w[k] / max) * 100}%`,
                    minHeight: 4,
                    borderRadius: 2,
                    background: COLOR[(['no-vendor-issue', 'partial', 'likely-upstream'] as Verdict[])[i]!],
                  }}
                />
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="spread small faint">
        <span>{dayLabel(report.period.from)}</span>
        <span>Hover a week for its numbers</span>
        <span>today</span>
      </div>
    </div>
  );
}

export function HistoryPage() {
  const [period, setPeriod] = useState<PeriodKey>('quarter');
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [csv, setCsv] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);

  useEffect(() => {
    let live = true;
    setReport(null);
    api.history(period).then((r) => {
      if (!live) return;
      if (r.ok) {
        setReport(r.report);
        setCsv(r.csv);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [period]);

  const download = () => {
    const name = `is-it-us-incidents-${report!.period.from.slice(0, 10)}-to-${report!.period.to.slice(0, 10)}.csv`;
    if (!downloadText(name, csv)) setShowText(true);
  };

  const worst = report?.vendors.find((v) => v.likelyUpstream > 0);

  return (
    <div className="page">
      <div className="spread">
        <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        <div className="row">
          <button className="btn subtle" disabled={!report?.total} onClick={() => setShowText(true)}>
            Show CSV as text
          </button>
          <button className="btn primary" disabled={!report?.total} onClick={download}>
            Download CSV
          </button>
        </div>
      </div>

      <ErrorNote message={error} />
      {!report && !error ? <Spinner label="Reading incident history" /> : null}

      {report ? (
        <>
          <div className="row wrap" style={{ gap: 32, alignItems: 'flex-end' }}>
            <div className="stack grow" style={{ gap: 6, minWidth: 320, maxWidth: 620 }}>
              <span className="small strong muted">{report.period.label[0]!.toUpperCase() + report.period.label.slice(1)}</span>
              <h2 className="headline">{report.headline}</h2>
              {report.likelyUpstream && report.jiraRead ? (
                <p className="muted">
                  Those {report.likelyUpstream} stayed open for {duration(report.minutesLost)} in total.
                </p>
              ) : null}
            </div>
            <div className="tiles grow" style={{ minWidth: 360 }}>
              <Tile
                label="Likely upstream"
                value={report.total ? `${Math.round((report.likelyUpstream / report.total) * 100)}%` : '–'}
                hint={`${report.likelyUpstream} of ${report.total}`}
              />
              <Tile label="Time lost to vendors" value={report.jiraRead ? duration(report.minutesLost) : 'Unknown'} hint="Open time, upstream only" />
              <Tile label="Worst vendor" value={worst?.name ?? 'None'} hint={worst ? `${worst.likelyUpstream} incident${worst.likelyUpstream === 1 ? '' : 's'}` : 'No vendor caused one'} />
            </div>
          </div>

          {!report.jiraRead ? (
            <Banner tone="warning" title="Jira could not be read">
              <span>Verdicts are shown, but open times and summaries are missing. Try again in a minute.</span>
            </Banner>
          ) : null}
          {report.openCount || report.removed ? (
            <p className="small muted">
              {report.openCount ? `${report.openCount} incident${report.openCount === 1 ? ' is' : 's are'} still open; open time counts up to now. ` : ''}
              {report.removed ? `${report.removed} checked incident${report.removed === 1 ? ' was' : 's were'} deleted from Jira and left out.` : ''}
            </p>
          ) : null}

          {report.total ? (
            <>
              <WeekChart report={report} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
                <section className="stack" style={{ flex: '2 1 320px', minWidth: 0 }}>
                  <h3 className="h-section">By vendor</h3>
                  {report.vendors.length ? (
                    <div className="scroll">
                      <table className="t">
                        <thead>
                          <tr>
                            <th scope="col">Vendor</th>
                            <th scope="col">Likely cause of</th>
                            <th scope="col">Trouble elsewhere</th>
                            <th scope="col" className="num">Time lost</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.vendors.map((v) => (
                            <tr key={v.id}>
                              <th scope="row">{v.name}</th>
                              <td>
                                <div className="row">
                                  <span style={{ width: Math.max(2, (v.likelyUpstream / report.total) * 80), height: 6, borderRadius: 3, background: v.likelyUpstream ? 'var(--danger-bold)' : 'var(--border)' }} aria-hidden="true" />
                                  {v.likelyUpstream} of {report.total}
                                </div>
                              </td>
                              <td>{v.partial}</td>
                              <td className="num">{v.likelyUpstream ? duration(v.minutesLost) : '–'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="muted">No vendor was linked to an incident in this period.</p>
                  )}
                  {report.vendors.some((v) => v.likelyUpstream) ? (
                    <p className="small faint">An incident blamed on two vendors counts toward both.</p>
                  ) : null}
                </section>
                <section className="stack" style={{ flex: '3 1 520px', minWidth: 0 }}>
                  <h3 className="h-section">Incidents</h3>
                  <div className="scroll">
                    <table className="t">
                      <thead>
                        <tr>
                          <th scope="col">Incident</th>
                          <th scope="col">Opened</th>
                          <th scope="col">Open for</th>
                          <th scope="col">Verdict</th>
                          <th scope="col">Vendor incident</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.map((r) => (
                          <tr key={r.issueKey}>
                            <th scope="row">
                              <div className="stack" style={{ gap: 2 }}>
                                <IssueLink issueKey={r.issueKey} />
                                {r.summary ? <span className="small muted" style={{ fontWeight: 400 }}>{r.summary}</span> : null}
                              </div>
                            </th>
                            <td className="nowrap">{when(r.openedAt)}</td>
                            <td className="nowrap">
                              {r.minutesOpen === null ? '–' : duration(r.minutesOpen)}
                              {r.minutesOpen !== null && !r.resolvedAt ? <span className="faint"> (open)</span> : null}
                            </td>
                            <td>
                              <Lozenge tone={VERDICT_TONE[r.verdict]}>{VERDICT_LABEL[r.verdict]}</Lozenge>
                            </td>
                            <td>
                              {r.vendors.length ? (
                                <div className="stack" style={{ gap: 2 }}>
                                  {r.vendors.flatMap((v) =>
                                    v.incidents.slice(0, 2).map((i) => (
                                      <ExternalLink key={i.url} href={i.url}>
                                        {v.name}: {i.name}
                                      </ExternalLink>
                                    )),
                                  )}
                                </div>
                              ) : (
                                <span className="faint">None</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
              <p className="small faint">
                The CSV has one row per incident, with links to each vendor's own status record, for vendor reviews and SLA credit claims.
              </p>
            </>
          ) : (
            <div className="card pad muted">
              Every new incident gets a verdict when it is opened, and shows up here. History starts from the day the app was installed.
            </div>
          )}
        </>
      ) : null}

      {showText && report ? (
        <Modal title={`CSV: ${report.period.label}`} onClose={() => setShowText(false)} wide>
          <p className="muted">Select all of the text, copy it, and paste it into a spreadsheet or a .csv file.</p>
          <textarea className="field mono" readOnly rows={14} value={csv} onFocus={(e) => e.currentTarget.select()} />
        </Modal>
      ) : null}
    </div>
  );
}
