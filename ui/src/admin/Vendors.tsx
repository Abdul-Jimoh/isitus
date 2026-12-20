import React, { useEffect, useMemo, useState } from 'react';
import { api, type OverviewRow, type SyncStatus } from '../../../src/frontend/api';
import { INDICATOR, timeAgo } from '../../../src/frontend/format';
import { isIncident } from '../../../src/domain/statuspage';
import type { DayLevel, StripDay } from '../../../src/domain/strip';
import type { CatalogueVendor, Indicator } from '../../../src/domain/types';
import { Banner, Dot, ErrorNote, ExternalLink, Lozenge, Modal, Spinner, type Tone } from '../kit';

export const INDICATOR_TONE: Record<Indicator, Tone> = {
  none: 'success',
  minor: 'warning',
  major: 'danger',
  critical: 'danger',
  maintenance: 'info',
  unknown: 'neutral',
};

const DAY_COLOR: Record<DayLevel, string> = {
  ok: 'var(--ds-background-success-bold, #1f845a)',
  maintenance: 'var(--ds-background-information-bold, #1d7afc)',
  minor: 'var(--warning-bold)',
  major: 'var(--ds-background-accent-orange-bolder, #e56910)',
  critical: 'var(--danger-bold)',
  'no-record': 'var(--empty-day)',
};
const DAY_LABEL: Record<DayLevel, string> = {
  ok: 'No incident',
  maintenance: 'Maintenance',
  minor: 'Minor incident',
  major: 'Major incident',
  critical: 'Critical incident',
  'no-record': 'No stored history',
};

function dayTitle(d: StripDay) {
  const date = new Date(`${d.day}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (!d.count) return `${date}: ${DAY_LABEL[d.level]}`;
  const more = d.count > d.incidents.length ? ` and ${d.count - d.incidents.length} more` : '';
  return `${date}: ${DAY_LABEL[d.level]}\n${d.incidents.map((n) => `• ${n}`).join('\n')}${more ? `\n${more.trim()}` : ''}`;
}

function Strip({ days, name }: { days: StripDay[]; name: string }) {
  const bad = days.filter((d) => d.level === 'minor' || d.level === 'major' || d.level === 'critical').length;
  const known = days.filter((d) => d.level !== 'no-record').length;
  return (
    <div className="stack" style={{ gap: 4, minWidth: 0 }}>
      <div role="img" aria-label={`${name}: incidents on ${bad} of the last ${days.length} days, with no stored history for ${days.length - known}`} style={{ display: 'flex', height: 28 }}>
        {days.map((d) => (
          <span key={d.day} className="day" data-tip={dayTitle(d)} style={{ backgroundColor: DAY_COLOR[d.level] }} />
        ))}
      </div>
      <div className="spread small faint" style={{ flexWrap: 'nowrap' }}>
        <span>90 days ago</span>
        <span>{known ? `Incidents on ${bad} ${bad === 1 ? 'day' : 'days'}` : 'No history yet'}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function stateLine(r: OverviewRow): string {
  if (r.error) return r.error;
  const open = r.activeIncidents.filter(isIncident).length;
  if (open) return `${INDICATOR[r.indicator].label} · ${open} open`;
  if (r.indicator !== 'none' && r.indicator !== 'unknown') return `${r.description || INDICATOR[r.indicator].label}, no incident posted`;
  return 'Operational';
}

function TroubleBanner({ rows }: { rows: OverviewRow[] }) {
  const troubled = rows.filter((r) => !r.error && (r.activeIncidents.some(isIncident) || (r.indicator !== 'none' && r.indicator !== 'unknown' && r.indicator !== 'maintenance')));
  if (!rows.length) return null;
  if (!troubled.length) {
    return (
      <div className="banner success row">
        <Dot tone="success" />
        <span>
          <b>All {rows.length} vendors report no trouble.</b> Checked against their own status pages every five minutes.
        </span>
      </div>
    );
  }
  const hits = troubled.flatMap((r) => r.activeIncidents.flatMap((i) => i.hitServices));
  const parts = troubled.map((r) => {
    const i = r.activeIncidents.find(isIncident);
    return i ? `${r.vendor.name}: ${i.name}` : `${r.vendor.name}: ${r.description || 'reports trouble'}, no incident posted`;
  });
  return (
    <div className={`banner ${hits.length ? 'error' : 'warning'}`}>
      <Dot tone={hits.length ? 'danger' : 'warning'} />
      <span>
        <b>
          {troubled.length} of {rows.length} vendors report trouble right now.
        </b>{' '}
        {parts.join('. ')}.{' '}
        {hits.length ? `This touches ${[...new Set(hits)].join(', ')}.` : 'None of it touches a component you mapped.'}
      </span>
    </div>
  );
}

function SyncNote({ sync, rows }: { sync: SyncStatus; rows: OverviewRow[] }) {
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => rows.find((v) => v.vendor.id === id)?.vendor.name ?? id;
  if (!sync.connected) {
    return (
      <Banner tone="info" title="Teamwork Graph is not connected yet">
        <span>
          Vendor status is still checked every five minutes. To make vendor incidents searchable in Rovo and linked to your services, an
          organization admin connects it once: admin.atlassian.com → Apps → Sites → this site → Connected apps → Is It Us? → Connections →
          Connect.
        </span>
      </Banner>
    );
  }
  const problems = [
    ...sync.failedVendors.map((f) => `${name(f.vendorId)}: ${f.error ?? 'could not be read'}`),
    ...(sync.objectsRejected ? [`${sync.objectsRejected} objects were rejected by Teamwork Graph; see the app logs`] : []),
  ];
  return (
    <div className="spread small muted">
      <span className="row">
        <Dot tone={problems.length ? 'warning' : 'success'} />
        Teamwork Graph connected · last sync {sync.lastPollAt ? timeAgo(sync.lastPollAt) : 'pending'}
        {problems.length ? ` · ${problems.join(' · ')}` : ''}
      </span>
      <span className="row">
        {error ? <span style={{ color: 'var(--danger-text)' }}>{error}</span> : null}
        <button
          className="btn subtle compact"
          disabled={requested}
          onClick={async () => {
            const r = await api.syncNow();
            if (r.ok) setRequested(true);
            else setError(r.error);
          }}
        >
          {requested ? 'Sync requested' : 'Sync now'}
        </button>
      </span>
    </div>
  );
}

export function VendorsBoard({
  rows,
  sync,
  onOpen,
  onAdd,
  onReplay,
  onRemove,
}: {
  rows: OverviewRow[] | null;
  sync: SyncStatus | null;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onReplay: () => void;
  onRemove: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState<OverviewRow | null>(null);
  if (rows === null) return <Spinner label="Checking vendor status" />;
  if (!rows.length) {
    return (
      <div className="card pad stack" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="h-section">No vendors watched yet</div>
        <p className="muted">
          Pick the vendors your services depend on. Their status pages are checked every five minutes. To see how it works first, try it on a real
          past outage; that needs no setup.
        </p>
        <div className="row">
          <button className="btn primary" onClick={onReplay}>
            Try a past outage
          </button>
          <button className="btn" onClick={onAdd}>
            Add vendor
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 16 }}>
      <TroubleBanner rows={rows} />
      {sync ? <SyncNote sync={sync} rows={rows} /> : null}
      <div className="scroll">
        <table className="t" style={{ minWidth: 860 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '22%' }}>Vendor</th>
              <th scope="col">Last 90 days</th>
              <th scope="col" style={{ width: '22%' }}>Your services that use it</th>
              <th scope="col" style={{ width: 1 }}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const open = r.activeIncidents.filter(isIncident);
              return (
                <tr key={r.vendor.id}>
                  <th scope="row" style={{ verticalAlign: 'top' }}>
                    <div className="stack" style={{ gap: 4 }}>
                      <span className="row">
                        <Dot tone={r.error ? 'neutral' : INDICATOR_TONE[r.indicator]} />
                        <a
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpen(r.vendor.id);
                          }}
                          style={{ fontSize: 15 }}
                        >
                          {r.vendor.name}
                        </a>
                      </span>
                      <span className="small muted" style={{ fontWeight: 400 }}>
                        {stateLine(r)}
                      </span>
                      {open.slice(0, 2).map((i) => (
                        <ExternalLink key={i.id} href={i.url} className="small">
                          {i.name}
                        </ExternalLink>
                      ))}
                      {!open.length && r.degradedComponents.length ? (
                        <span className="small faint" style={{ fontWeight: 400 }}>
                          Degraded: {r.degradedComponents.slice(0, 3).join(', ')}
                          {r.degradedComponents.length > 3 ? '…' : ''}
                        </span>
                      ) : null}
                    </div>
                  </th>
                  <td>
                    <Strip days={r.strip} name={r.vendor.name} />
                  </td>
                  <td>
                    {r.services.length ? (
                      <div className="row wrap" style={{ gap: 6 }}>
                        {r.services.map((s) => (
                          <Lozenge key={s.id}>{s.name}</Lozenge>
                        ))}
                      </div>
                    ) : (
                      <div className="stack" style={{ gap: 2 }}>
                        <span className="small" style={{ color: 'var(--warning-text)' }}>
                          Nothing mapped
                        </span>
                        <span className="small faint">Its incidents are not used as evidence until you map a component.</span>
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn compact" onClick={() => onOpen(r.vendor.id)}>
                        Map components
                      </button>
                      <button className="btn subtle compact" aria-label={`Remove ${r.vendor.name}`} onClick={() => setConfirm(r)}>
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row wrap small muted" style={{ gap: 16 }}>
        {(['ok', 'minor', 'major', 'critical', 'maintenance', 'no-record'] as DayLevel[]).map((l) => (
          <span key={l} className="row" style={{ gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: DAY_COLOR[l] }} aria-hidden="true" />
            {DAY_LABEL[l]}
          </span>
        ))}
        <span className="grow" />
        <span>Hover a day to see its incidents.</span>
      </div>
      {confirm ? (
        <Modal
          title={`Remove ${confirm.vendor.name}?`}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn subtle" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  onRemove(confirm.vendor.id);
                  setConfirm(null);
                }}
              >
                Remove
              </button>
            </>
          }
        >
          <p className="muted" style={{ paddingBottom: 4 }}>
            Its component mappings and stored incidents are deleted, and its objects are removed from Teamwork Graph. You can add it again later.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

type Preview = { name: string; indicator: Indicator; description: string; componentCount: number; alreadyAdded: boolean };

export function AddVendorModal({ onClose, onAdded }: { onClose: () => void; onAdded: (vendorId: string) => void }) {
  const [catalogue, setCatalogue] = useState<(CatalogueVendor & { added: boolean })[] | null>(null);
  const [verifiedOn, setVerifiedOn] = useState('');
  const [filter, setFilter] = useState('');
  const [pasted, setPasted] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.catalogue().then((r) => {
      if (r.ok) {
        setCatalogue(r.vendors);
        setVerifiedOn(r.verifiedOn);
      } else setError(r.error);
    });
  }, []);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (catalogue ?? []).filter((v) => !q || v.name.toLowerCase().includes(q) || v.category.toLowerCase().includes(q));
  }, [catalogue, filter]);

  const add = async (input: string, label: string) => {
    setBusy(label);
    setError(null);
    const r = await api.addVendor(input);
    setBusy(null);
    if (r.ok) onAdded(r.vendorId);
    else setError(r.error);
  };

  const check = async () => {
    setBusy('preview');
    setError(null);
    setPreview(null);
    const r = await api.preview(pasted);
    setBusy(null);
    if (r.ok) setPreview(r.preview);
    else setError(r.error);
  };

  return (
    <Modal title="Add a vendor" onClose={onClose} wide footer={<button className="btn subtle" onClick={onClose}>Close</button>}>
      <ErrorNote message={error} />
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (pasted.trim() && busy === null) check();
        }}
      >
        <label htmlFor="paste" className="strong">
          Paste a status page
        </label>
        <span className="small muted">A catalogue vendor's status URL, any page.statuspage.io address, or a Statuspage page ID.</span>
        <div className="row">
          <input
            id="paste"
            className="field grow"
            placeholder="https://www.githubstatus.com"
            value={pasted}
            onChange={(e) => {
              setPasted(e.target.value);
              setPreview(null);
            }}
          />
          <button className="btn" type="submit" disabled={!pasted.trim() || busy !== null}>
            {busy === 'preview' ? 'Checking…' : 'Check'}
          </button>
        </div>
        {preview ? (
          <div className={`banner ${preview.alreadyAdded ? 'info' : 'success'}`}>
            <div className="stack" style={{ gap: 8 }}>
              <div className="row wrap">
                <span className="strong">{preview.name}</span>
                <Lozenge tone={INDICATOR_TONE[preview.indicator]}>{INDICATOR[preview.indicator].label}</Lozenge>
                <span className="muted">
                  {preview.componentCount} components · {preview.description}
                </span>
              </div>
              {preview.alreadyAdded ? (
                <span>Already in your list.</span>
              ) : (
                <div>
                  <button type="button" className="btn primary" onClick={() => add(pasted, 'pasted')} disabled={busy !== null}>
                    {busy === 'pasted' ? 'Adding…' : `Add ${preview.name}`}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </form>

      <div className="stack" style={{ paddingBottom: 8 }}>
        <div className="spread">
          <label htmlFor="catfilter" className="strong">
            Or pick from the catalogue
          </label>
          <span className="small faint">Checked against each vendor's live status API on {verifiedOn}</span>
        </div>
        <input id="catfilter" className="field" placeholder="Filter by name or category" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {catalogue === null ? (
          <Spinner label="Loading catalogue" />
        ) : (
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col">Category</th>
                  <th scope="col" style={{ width: 1 }}>
                    <span className="sr-only">Add</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr key={v.id}>
                    <th scope="row">{v.name}</th>
                    <td className="muted">{v.category}</td>
                    <td>
                      {v.added ? (
                        <Lozenge tone="success">Added</Lozenge>
                      ) : (
                        <button className="btn compact" onClick={() => add(v.statusPageUrl, v.id)} disabled={busy !== null}>
                          {busy === v.id ? 'Adding…' : 'Add'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
