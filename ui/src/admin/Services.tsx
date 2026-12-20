import React, { useEffect, useState } from 'react';
import { api } from '../../../src/frontend/api';
import type { Coverage, CoverageCell } from '../../../src/domain/coverage';
import type { Service } from '../../../src/domain/types';
import { Banner, Dot, ErrorNote, Lozenge, Modal, Spinner } from '../kit';

function cellTone(c: CoverageCell) {
  if (c.incidents.length) return 'danger' as const;
  if (c.components.some((x) => x.status !== 'operational' && x.status !== 'under_maintenance')) return 'warning' as const;
  return 'success' as const;
}

function Cell({ cell, onOpen, vendor, service }: { cell: CoverageCell | undefined; onOpen: () => void; vendor: string; service: string }) {
  if (!cell) {
    return (
      <button className="btn subtle compact faint" onClick={onOpen} data-tip={`Map ${vendor} components to ${service}`} aria-label={`Map ${vendor} components to ${service}`} style={{ color: 'var(--subtlest)' }}>
        Map
      </button>
    );
  }
  const tone = cellTone(cell);
  const names = cell.components.map((c) => c.name);
  const label = names.length <= 2 ? names.join(', ') : `${names.length} components`;
  return (
    <button
      className="btn subtle"
      onClick={onOpen}
      data-tip={names.join(', ')}
      style={{ height: 'auto', padding: '4px 8px', justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', background: tone === 'danger' ? 'var(--danger-bg)' : tone === 'warning' ? 'var(--warning-bg)' : undefined }}
    >
      <span className="stack" style={{ gap: 2 }}>
        <span className="row" style={{ gap: 6, fontWeight: 600 }}>
          <Dot tone={tone} />
          {label}
        </span>
        {cell.incidents[0] ? (
          <span className="small" style={{ color: 'var(--danger-text)', fontWeight: 400 }}>
            {cell.incidents[0].name}
          </span>
        ) : tone === 'warning' ? (
          <span className="small" style={{ color: 'var(--warning-text)', fontWeight: 400 }}>
            Degraded, no incident posted
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function ServicesPage({ onOpenVendor, onChanged }: { onOpenVendor: (vendorId: string) => void; onChanged: () => void }) {
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [removing, setRemoving] = useState<Service | null>(null);

  const load = async () => {
    const r = await api.coverage();
    if (r.ok) {
      setCoverage(r.coverage);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => {
    load();
  }, []);
  const changed = async () => {
    await load();
    onChanged();
  };

  const uncovered = coverage?.rows.filter((r) => !r.vendorCount) ?? [];
  const total = coverage?.rows.length ?? 0;

  return (
    <div className="page">
      <div className="spread">
        <p className="muted" style={{ maxWidth: 640 }}>
          Your services are what vendor components get mapped to. When a vendor reports trouble on a mapped component, the verdict names the
          service and its owning team.
        </p>
        <div className="row">
          <button className="btn" onClick={() => setImporting(true)}>
            Import from Jira Service Management
          </button>
          <button className="btn primary" onClick={() => setAdding(true)}>
            Add service
          </button>
        </div>
      </div>

      <ErrorNote message={error} />
      {!coverage && !error ? <Spinner label="Loading services" /> : null}

      {coverage && !total ? (
        <div className="card pad stack" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div className="h-section">No services yet</div>
          <p className="muted">Import the services your incidents already list, or add them by hand.</p>
        </div>
      ) : null}

      {coverage && total ? (
        <>
          <div className="row wrap" style={{ gap: 16, alignItems: 'stretch' }}>
            {uncovered.length ? (
              <div className="banner warning grow" style={{ minWidth: 320 }}>
                <span>
                  <b>
                    {uncovered.length} of {total} services have no vendor mapped.
                  </b>{' '}
                  Incidents on {uncovered.slice(0, 3).map((r) => r.service.name).join(', ')}
                  {uncovered.length > 3 ? ` and ${uncovered.length - 3} more` : ''} will always read "No vendor issue", even during a vendor
                  outage. Map a component to change that.
                </span>
              </div>
            ) : (
              <div className="banner success grow" style={{ minWidth: 320, alignItems: 'center' }}>
                <span>
                  <b>Every service has at least one vendor mapped.</b>
                </span>
              </div>
            )}
            <div className="tile" style={{ width: 220 }}>
              <span className="small muted">Coverage</span>
              <span className="value">
                {coverage.covered} of {total}
              </span>
              <span style={{ height: 6, borderRadius: 3, background: 'var(--neutral)', overflow: 'hidden' }}>
                <span style={{ display: 'block', height: 6, width: `${(coverage.covered / total) * 100}%`, background: 'var(--brand)' }} />
              </span>
            </div>
          </div>

          <section className="stack">
            <div className="spread">
              <h3 className="h-section">Which vendor components each service depends on</h3>
              <span className="small faint">Select a cell to change its mapping</span>
            </div>
            <div className="scroll">
              <table className="t" style={{ minWidth: 300 + coverage.vendors.length * 150 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 260 }}>Service</th>
                    {coverage.vendors.map((v) => (
                      <th scope="col" key={v.id}>
                        {v.name}
                      </th>
                    ))}
                    <th scope="col" style={{ width: 1 }}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.rows.map((r) => (
                    <tr key={r.service.id}>
                      <th scope="row">
                        <div className="stack" style={{ gap: 2 }}>
                          <span>{r.service.name}</span>
                          <span className="small faint" style={{ fontWeight: 400 }}>
                            {r.service.ownerTeam ?? 'No owning team set'} · {r.service.jsmServiceId ? 'from Jira Service Management' : 'added here'}
                          </span>
                        </div>
                      </th>
                      {coverage.vendors.map((v) => (
                        <td key={v.id} style={{ padding: 4 }}>
                          <Cell cell={r.cells[v.id]} vendor={v.name} service={r.service.name} onOpen={() => onOpenVendor(v.id)} />
                        </td>
                      ))}
                      <td>
                        <div className="row" style={{ justifyContent: 'flex-end' }}>
                          <button className="btn subtle compact" onClick={() => setEditing(r.service)}>
                            Edit
                          </button>
                          <button className="btn subtle compact" onClick={() => setRemoving(r.service)} aria-label={`Remove ${r.service.name}`}>
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row wrap small muted" style={{ gap: 16 }}>
              <span className="row" style={{ gap: 6 }}>
                <Dot tone="success" />
                Operational
              </span>
              <span className="row" style={{ gap: 6 }}>
                <Dot tone="warning" />
                Degraded, no incident posted
              </span>
              <span className="row" style={{ gap: 6 }}>
                <Dot tone="danger" />
                Open vendor incident
              </span>
              <span className="grow" />
              <span>The owning team is named in every verdict, so the right people hear about it.</span>
            </div>
          </section>
        </>
      ) : null}

      {adding ? (
        <ServiceForm
          title="Add a service"
          onClose={() => setAdding(false)}
          onSave={async (name, team) => {
            const r = await api.addService(name, team);
            if (!r.ok) return r.error;
            setAdding(false);
            await changed();
            return null;
          }}
        />
      ) : null}
      {editing ? (
        <ServiceForm
          title={`Edit ${editing.name}`}
          service={editing}
          onClose={() => setEditing(null)}
          onSave={async (_name, team) => {
            const r = await api.updateService(editing.id, team);
            if (!r.ok) return r.error;
            setEditing(null);
            await changed();
            return null;
          }}
        />
      ) : null}
      {removing ? (
        <Modal
          title={`Remove ${removing.name}?`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button className="btn subtle" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={async () => {
                  const r = await api.removeService(removing.id);
                  setRemoving(null);
                  if (!r.ok) setError(r.error);
                  await changed();
                }}
              >
                Remove
              </button>
            </>
          }
        >
          <p className="muted" style={{ paddingBottom: 4 }}>
            Its component mappings are removed too. Verdicts already posted are not changed.
          </p>
        </Modal>
      ) : null}
      {importing ? (
        <ImportJsm
          onClose={() => setImporting(false)}
          onImported={async () => {
            setImporting(false);
            await changed();
          }}
        />
      ) : null}
    </div>
  );
}

function ServiceForm({
  title,
  service,
  onClose,
  onSave,
}: {
  title: string;
  service?: Service;
  onClose: () => void;
  onSave: (name: string, team: string) => Promise<string | null>;
}) {
  const [name, setName] = useState(service?.name ?? '');
  const [team, setTeam] = useState(service?.ownerTeam ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(await onSave(name, team));
    setBusy(false);
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn subtle" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" form="svc-form" type="submit" disabled={!name.trim() || busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form
        id="svc-form"
        className="stack"
        style={{ gap: 12, paddingBottom: 4 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !busy) submit();
        }}
      >
        <ErrorNote message={error} />
        <div className="stack" style={{ gap: 4 }}>
          <label htmlFor="svc-name" className="small strong muted">
            Service name
          </label>
          <input id="svc-name" className="field" placeholder="e.g. Notifications" value={name} disabled={Boolean(service)} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <label htmlFor="svc-team" className="small strong muted">
            Owning team
          </label>
          <input id="svc-team" className="field" placeholder="e.g. Messaging team" value={team} onChange={(e) => setTeam(e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}

function ImportJsm({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [found, setFound] = useState<{ id: string; name: string; imported: boolean }[] | null>(null);
  const [fieldId, setFieldId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.discoverJsm().then((r) => {
      if (!r.ok) return setError(r.error);
      setFieldId(r.fieldId);
      setFound(r.services);
      setPicked(new Set(r.services.filter((s) => !s.imported).map((s) => s.id)));
    });
  }, []);
  const run = async () => {
    setBusy(true);
    const r = await api.importJsm([...picked]);
    setBusy(false);
    if (r.ok) onImported();
    else setError(r.error);
  };
  return (
    <Modal
      title="Import services from Jira Service Management"
      onClose={onClose}
      footer={
        <>
          <button className="btn subtle" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={run} disabled={!picked.size || busy}>
            {busy ? 'Importing…' : `Import ${picked.size || ''}`.trim()}
          </button>
        </>
      }
    >
      <ErrorNote message={error} />
      {found === null && !error ? <Spinner label="Looking for services on your work items" /> : null}
      {found !== null && !fieldId ? (
        <Banner tone="info" title="No Affected services field found">
          <span>This site has no Jira Service Management "Affected services" field. Add services by hand instead.</span>
        </Banner>
      ) : null}
      {found !== null && fieldId && !found.length ? (
        <Banner tone="info" title="No services found on work items">
          <span>No work item lists an affected service yet. Add services by hand, or set Affected services on your incidents.</span>
        </Banner>
      ) : null}
      {found?.length ? (
        <div className="stack" style={{ paddingBottom: 4 }}>
          <span className="muted">Services listed as affected on your work items:</span>
          {found.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                checked={picked.has(s.id)}
                disabled={s.imported}
                onChange={() => {
                  const next = new Set(picked);
                  next.has(s.id) ? next.delete(s.id) : next.add(s.id);
                  setPicked(next);
                }}
              />
              {s.name}
              {s.imported ? <Lozenge tone="success">Imported</Lozenge> : null}
            </label>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}
