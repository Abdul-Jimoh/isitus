import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../src/frontend/api';
import { replay, replayable, replayMoment, replaySetup, type ReplayData, type ReplayDependency, type ReplayMoment } from '../../../src/domain/replay';
import { summarize } from '../../../src/domain/summary';
import type { VendorIncident } from '../../../src/domain/types';
import { ErrorNote, ExternalLink, Segmented, Spinner } from '../kit';
import { Evidence, Timeline, VerdictCard } from '../verdict';

const FIRST_VENDOR = 'github';

const when = (iso: string) => `${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })}, ${iso.slice(11, 16)} UTC`;

function lasted(i: VendorIncident) {
  const m = Math.round((Date.parse(i.resolvedAt!) - Date.parse(i.startedAt)) / 60_000);
  return m < 120 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`;
}

/** Opens on a serious outage that names its components, as it shows the most. */
const firstPick = (list: VendorIncident[]) =>
  list.find((i) => i.componentIds.length && (i.impact === 'critical' || i.impact === 'major')) ?? list.find((i) => i.componentIds.length) ?? list[0] ?? null;

export function ReplayPage({ onBack }: { onBack: () => void }) {
  const [vendors, setVendors] = useState<{ id: string; name: string; added: boolean }[]>([]);
  const [vendorId, setVendorId] = useState(FIRST_VENDOR);
  const [data, setData] = useState<ReplayData | null>(null);
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [moment, setMoment] = useState<ReplayMoment>('before-post');
  const [dependency, setDependency] = useState<ReplayDependency>('hit');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.catalogue().then((r) => (r.ok ? setVendors([...r.vendors].sort((a, b) => a.name.localeCompare(b.name))) : setError(r.error)));
  }, []);
  useEffect(() => {
    let current = true;
    setData(null);
    setError(null);
    api.replay(vendorId).then((r) => {
      if (!current) return;
      if (!r.ok) return setError(r.error);
      setData(r.data);
      setIncidentId(firstPick(replayable(r.data.incidents))?.id ?? null);
      setDependency('hit');
    });
    return () => {
      current = false;
    };
  }, [vendorId]);

  const list = useMemo(() => (data ? replayable(data.incidents) : []), [data]);
  const incident = list.find((i) => i.id === incidentId) ?? null;

  return (
    <div className="page">
      <div>
        <button className="btn subtle" onClick={onBack}>
          ← All vendors
        </button>
      </div>
      <div className="stack" style={{ gap: 4 }}>
        <h1 className="headline">Try a past outage</h1>
        <p className="muted">
          Pick a real outage from a vendor's public history and see what your team would have been told. It runs the same check as a live incident.
          Nothing is posted to Jira or saved.
        </p>
      </div>
      <ErrorNote message={error} />
      <div className="replay">
        <div className="stack" style={{ gap: 20 }}>
          <div className="stack" style={{ gap: 4 }}>
            <label htmlFor="replay-vendor" className="strong">
              Vendor
            </label>
            <select id="replay-vendor" className="field" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              {vendors.length ? null : <option value={FIRST_VENDOR}>GitHub</option>}
              {vendors.some((v) => v.added) ? (
                <optgroup label="Vendors you watch">
                  {vendors.filter((v) => v.added).map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </optgroup>
              ) : null}
              {vendors.length ? (
                <optgroup label="Other vendors">
                  {vendors.filter((v) => !v.added).map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>
          {data && incident ? (
            <Controls {...{ data, list, incident, moment, dependency, setIncidentId, setMoment, setDependency }} />
          ) : null}
        </div>
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          {!data && !error ? <Spinner label="Reading the vendor's public history" /> : null}
          {data && !incident ? <p className="muted">{data.vendor.name} has no finished outage in its public history. Pick another vendor.</p> : null}
          {data && incident ? <Outcome {...{ data, incident, moment, dependency }} /> : null}
        </div>
      </div>
    </div>
  );
}

function Controls({
  data,
  list,
  incident,
  moment,
  dependency,
  setIncidentId,
  setMoment,
  setDependency,
}: {
  data: ReplayData;
  list: VendorIncident[];
  incident: VendorIncident;
  moment: ReplayMoment;
  dependency: ReplayDependency;
  setIncidentId: (id: string) => void;
  setMoment: (m: ReplayMoment) => void;
  setDependency: (d: ReplayDependency) => void;
}) {
  const choices = (
    [
      { key: 'hit', label: incident.componentIds.length ? 'A part that went down' : `${data.vendor.name}` },
      { key: 'other', label: 'A different part' },
      { key: 'saved', label: 'Your saved mapping' },
    ] as const
  ).filter((c) => replaySetup(data, incident, c.key));
  const setup = replaySetup(data, incident, dependency) ?? replaySetup(data, incident, 'hit');
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <label htmlFor="replay-outage" className="strong">
          Outage
        </label>
        <select id="replay-outage" className="field" style={{ width: '100%' }} value={incident.id} onChange={(e) => setIncidentId(e.target.value)}>
          {list.map((i) => (
            <option key={i.id} value={i.id}>
              {when(i.startedAt).split(',')[0]}: {i.name} ({i.impact})
            </option>
          ))}
        </select>
        <span className="small muted">
          Started {when(incident.startedAt)} and lasted {lasted(incident)}. <ExternalLink href={incident.url}>Vendor record</ExternalLink>
        </span>
      </div>
      <div className="stack" style={{ gap: 4 }}>
        <span className="strong">Your team's incident opened</span>
        <Segmented
          label="When your team's incident opened"
          value={moment}
          onChange={setMoment}
          options={[
            { key: 'before-post', label: '10 min before it' },
            { key: 'during', label: 'During it' },
            { key: 'after', label: '2 hours after it' },
          ]}
        />
      </div>
      <div className="stack" style={{ gap: 4 }}>
        <span className="strong">Your service depends on</span>
        <Segmented label="What your service depends on" value={choices.some((c) => c.key === dependency) ? dependency : 'hit'} onChange={setDependency} options={[...choices]} />
        <span className="small muted">
          {dependency === 'saved' && setup && !setup.component
            ? 'The components you mapped to your own services.'
            : setup?.component
              ? `The sample service depends on ${data.vendor.name}'s "${setup.component.name}".`
              : `${data.vendor.name} did not say which parts this outage hit, so it counts for every service that depends on ${data.vendor.name}.`}
        </span>
      </div>
    </>
  );
}

function Outcome({ data, incident, moment, dependency }: { data: ReplayData; incident: VendorIncident; moment: ReplayMoment; dependency: ReplayDependency }) {
  const at = replayMoment(incident, moment);
  const result = useMemo(() => {
    const setup = replaySetup(data, incident, dependency) ?? replaySetup(data, incident, 'hit');
    return setup ? replay(data, setup, at) : null;
  }, [data, incident, dependency, at]);
  if (!result) return <p className="muted">{data.vendor.name} lists no components, so this outage cannot be replayed.</p>;
  return (
    <div aria-live="polite" className="card pad stack" style={{ gap: 16 }}>
      <span className="small muted">What the incident would have shown, opened {when(at)}</span>
      <VerdictCard verdict={result.verdict} headline={summarize(result).headline}>
        Replay of {data.vendor.name}'s public history.
      </VerdictCard>
      <Timeline findings={result.findings} openedAt={at} />
      <Evidence findings={result.findings} rest={`from ${data.vendor.name} around this time`} />
    </div>
  );
}
