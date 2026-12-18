import React, { useEffect, useMemo, useState } from 'react';
import { api, type VendorDetail } from '../../../src/frontend/api';
import { COMPONENT_STATUS, INDICATOR, timeAgo } from '../../../src/frontend/format';
import { groupComponents, isIncident, leafComponents, statusSeverity } from '../../../src/domain/statuspage';
import type { ComponentMapping, ComponentStatus, Service, VendorComponent } from '../../../src/domain/types';
import { Banner, ErrorNote, ExternalLink, Lozenge, Modal, Spinner, Tile, type Tone } from '../kit';
import { INDICATOR_TONE } from './Vendors';

const STATUS_TONE: Record<ComponentStatus, Tone> = {
  operational: 'success',
  degraded_performance: 'warning',
  partial_outage: 'danger',
  major_outage: 'danger',
  under_maintenance: 'info',
  unknown: 'neutral',
};

function StatusLoz({ status }: { status: ComponentStatus }) {
  return <Lozenge tone={STATUS_TONE[status]}>{COMPONENT_STATUS[status].label}</Lozenge>;
}

/** Toggle pills for picking services; a filter appears when the list is long. */
export function ServicePicker({ services, picked, onChange }: { services: Service[]; picked: Set<string>; onChange: (next: Set<string>) => void }) {
  const [q, setQ] = useState('');
  const shown = services.filter((s) => !q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="stack" style={{ gap: 8 }}>
      {services.length > 12 ? (
        <input className="field" aria-label="Filter services" placeholder="Filter services" value={q} onChange={(e) => setQ(e.target.value)} />
      ) : null}
      <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Services">
        {shown.map((s) => {
          const on = picked.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              className="btn compact"
              aria-pressed={on}
              style={on ? { background: 'var(--selected-bg)', color: 'var(--selected-text)', boxShadow: 'inset 0 0 0 1px var(--selected-text)' } : undefined}
              onClick={() => {
                const next = new Set(picked);
                on ? next.delete(s.id) : next.add(s.id);
                onChange(next);
              }}
            >
              {on ? '✓ ' : ''}
              {s.name}
              {s.ownerTeam ? <span className="faint" style={{ fontWeight: 400 }}>· {s.ownerTeam}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function VendorDetailPage({ vendorId, onBack, onManageServices }: { vendorId: string; onBack: () => void; onManageServices: () => void }) {
  const [data, setData] = useState<VendorDetail | null>(null);
  const [mapping, setMapping] = useState<ComponentMapping>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [unmappedOnly, setUnmappedOnly] = useState(false);
  const [affectedOnly, setAffectedOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<VendorComponent | null>(null);

  const load = async (refresh = false) => {
    setRefreshing(refresh);
    const r = await api.vendor(vendorId, refresh);
    setRefreshing(false);
    if (r.ok) {
      setData(r);
      setMapping(r.mapping);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => {
    load();
  }, [vendorId]);

  const services = useMemo(() => (data?.services ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)), [data]);
  const serviceNames = (ids: string[]) => ids.map((id) => services.find((s) => s.id === id)?.name).filter((n): n is string => Boolean(n));

  const groups = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const matches = (c: VendorComponent) =>
      (!q || c.name.toLowerCase().includes(q)) && (!unmappedOnly || !(mapping[c.id]?.length ?? 0)) && (!affectedOnly || statusSeverity(c.status) > 0);
    return groupComponents(data.summary.components)
      .map((g) => ({ ...g, visible: g.components.filter(matches) }))
      .filter((g) => g.visible.length > 0);
  }, [data, mapping, query, unmappedOnly, affectedOnly]);

  const back = (
    <div>
      <button className="btn subtle" onClick={onBack}>
        ← All vendors
      </button>
    </div>
  );
  if (error && !data) {
    return (
      <div className="page">
        {back}
        <ErrorNote message={error} />
      </div>
    );
  }
  if (!data) return <Spinner label="Loading vendor" />;

  const leaves = leafComponents(data.summary.components);
  const mapped = leaves.filter((c) => (mapping[c.id]?.length ?? 0) > 0).length;
  const affected = leaves.filter((c) => statusSeverity(c.status) > 0);
  const realIncidents = data.summary.activeIncidents.filter(isIncident).length;

  const save = async (componentIds: string[], serviceIds: string[], mode: 'replace' | 'add' | 'clear') => {
    setSaving(true);
    const r = await api.setMapping(vendorId, componentIds, serviceIds, mode);
    setSaving(false);
    if (r.ok) {
      setMapping(r.mapping);
      setError(null);
    } else setError(r.error);
    return r.ok;
  };
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    setSelected(next);
  };
  const selectedIds = [...selected];
  const nameById = new Map(data.summary.components.map((c) => [c.id, c.name]));
  const selectedNames = selectedIds.map((id) => nameById.get(id) ?? id);
  const selectedLabel = selectedNames.length <= 3 ? selectedNames.join(', ') : `${selectedNames.slice(0, 3).join(', ')} and ${selectedNames.length - 3} more`;
  const bulkDone = async (ok: boolean) => {
    if (ok) {
      setSelected(new Set());
      setBulk(new Set());
    }
  };

  return (
    <div className="page">
      {back}
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div className="stack" style={{ gap: 6 }}>
          <div className="row">
            <h1 className="headline">{data.vendor.name}</h1>
            <Lozenge tone={INDICATOR_TONE[data.summary.indicator]}>{INDICATOR[data.summary.indicator].label}</Lozenge>
          </div>
          <span className="muted">
            {data.summary.description} <span className="faint">· checked {timeAgo(data.fetchedAt)}</span>
          </span>
        </div>
        <div className="row">
          <ExternalLink href={data.vendor.statusPageUrl}>Open status page</ExternalLink>
          <button className="btn" onClick={() => load(true)} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {data.summary.activeIncidents.length ? (
        <Banner
          tone={realIncidents ? 'warning' : 'info'}
          title={
            realIncidents
              ? `${data.vendor.name} is reporting ${realIncidents === 1 ? 'an incident' : `${realIncidents} incidents`}`
              : `${data.vendor.name} has posted a notice`
          }
        >
          {data.summary.activeIncidents.map((i) => (
            <span key={i.id}>
              <ExternalLink href={i.url}>{i.name}</ExternalLink>{' '}
              <span className="muted">
                {i.status} · since {new Date(i.startedAt).toUTCString().slice(5, 22)} UTC
              </span>
            </span>
          ))}
        </Banner>
      ) : null}

      <div className="tiles">
        <Tile label="Components" value={String(leaves.length)} />
        <Tile label="Mapped to your services" value={`${mapped} of ${leaves.length}`} />
        <Tile label="Not operational now" value={String(affected.length)} />
      </div>

      {!services.length ? (
        <Banner tone="info" title="Add your services first">
          <span>Components are mapped to your own services, so the verdict can name what is affected and who owns it.</span>
          <div>
            <button className="btn" onClick={onManageServices}>
              Manage services
            </button>
          </div>
        </Banner>
      ) : null}

      <ErrorNote message={error} />

      <div className="row wrap" style={{ gap: 16 }}>
        <input className="field grow" style={{ minWidth: 220 }} aria-label="Search components" placeholder="Search components" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="check">
          <input type="checkbox" checked={unmappedOnly} onChange={() => setUnmappedOnly(!unmappedOnly)} />
          Unmapped only
        </label>
        <label className="check">
          <input type="checkbox" checked={affectedOnly} onChange={() => setAffectedOnly(!affectedOnly)} />
          Not operational only
        </label>
      </div>

      {selectedIds.length ? (
        <div className="card pad stack" style={{ background: 'var(--selected-bg)', borderColor: 'transparent', position: 'sticky', top: 0, zIndex: 2 }}>
          <span className="strong">
            {selectedIds.length} selected: {selectedLabel}
          </span>
          <ServicePicker services={services} picked={bulk} onChange={setBulk} />
          <div className="row wrap">
            <button className="btn primary" disabled={!bulk.size || saving} onClick={async () => bulkDone(await save(selectedIds, [...bulk], 'add'))}>
              Add to selected
            </button>
            <button className="btn" disabled={!bulk.size || saving} onClick={async () => bulkDone(await save(selectedIds, [...bulk], 'replace'))}>
              Replace mapping
            </button>
            <button className="btn subtle" disabled={saving} onClick={async () => bulkDone(await save(selectedIds, [], 'clear'))}>
              Clear mapping
            </button>
            <button className="btn subtle" onClick={() => setSelected(new Set())}>
              Deselect
            </button>
          </div>
        </div>
      ) : null}

      <div className="scroll">
        <table className="t">
          <thead>
            <tr>
              <th scope="col" style={{ width: 36 }}>
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" style={{ width: '40%' }}>Component</th>
              <th scope="col" style={{ width: '16%' }}>Status</th>
              <th scope="col">Your services</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td colSpan={4} className="muted">
                  No components match these filters.
                </td>
              </tr>
            ) : null}
            {groups.flatMap((g) => {
              const ids = g.visible.map((c) => c.id);
              const allOn = ids.every((id) => selected.has(id));
              const someOn = ids.some((id) => selected.has(id));
              const head = g.group ? (
                <tr key={`g-${g.group.id}`} style={{ background: 'var(--sunken)' }}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select all in ${g.group.name}`}
                      checked={allOn}
                      ref={(el) => {
                        if (el) el.indeterminate = someOn && !allOn;
                      }}
                      onChange={() => toggle(ids, !allOn)}
                    />
                  </td>
                  <th scope="row">
                    {g.group.name} <span className="faint">({g.components.length})</span>
                  </th>
                  <td>
                    <StatusLoz status={g.group.status} />
                  </td>
                  <td className="small muted">
                    {g.components.filter((c) => mapping[c.id]?.length).length} of {g.components.length} mapped
                  </td>
                </tr>
              ) : null;
              const kids = g.visible.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input type="checkbox" aria-label={`Select ${c.name}`} checked={selected.has(c.id)} onChange={() => toggle([c.id], !selected.has(c.id))} />
                  </td>
                  <td style={{ paddingLeft: g.group ? 28 : undefined }}>{c.name}</td>
                  <td>
                    <StatusLoz status={c.status} />
                  </td>
                  <td>
                    <div className="spread" style={{ flexWrap: 'nowrap' }}>
                      {mapping[c.id]?.length ? <span>{serviceNames(mapping[c.id] ?? []).join(', ')}</span> : <span className="faint">Not mapped</span>}
                      <button className="btn subtle compact" disabled={!services.length} onClick={() => setEditing(c)} aria-label={`Edit mapping for ${c.name}`}>
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ));
              return head ? [head, ...kids] : kids;
            })}
          </tbody>
        </table>
      </div>

      {editing ? (
        <EditMapping
          component={editing}
          services={services}
          initial={new Set(mapping[editing.id] ?? [])}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={async (ids) => {
            if (await save([editing.id], ids, ids.length ? 'replace' : 'clear')) setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function EditMapping({
  component,
  services,
  initial,
  saving,
  onClose,
  onSave,
}: {
  component: VendorComponent;
  services: Service[];
  initial: Set<string>;
  saving: boolean;
  onClose: () => void;
  onSave: (serviceIds: string[]) => void;
}) {
  const [picked, setPicked] = useState(initial);
  return (
    <Modal
      title={`Map ${component.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn subtle" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={saving} onClick={() => onSave([...picked])}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <p className="muted">When the vendor reports trouble on this component, these services are named as affected.</p>
      <ServicePicker services={services} picked={picked} onChange={setPicked} />
    </Modal>
  );
}
