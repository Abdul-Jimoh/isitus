import React, { useEffect, useState } from 'react';
import { api, type OverviewRow, type SyncStatus } from '../../../src/frontend/api';
import { ErrorNote, Tabs } from '../kit';
import { HistoryPage } from './History';
import { ReplayPage } from './Replay';
import { ServicesPage } from './Services';
import { AddVendorModal, VendorsBoard } from './Vendors';
import { VendorDetailPage } from './VendorDetail';

type TabKey = 'vendors' | 'services' | 'history';

export default function AdminApp() {
  const [tab, setTab] = useState<TabKey>('vendors');
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [openVendor, setOpenVendor] = useState<string | null>(null);

  const load = async () => {
    const r = await api.overview();
    if (r.ok) {
      setRows(r.vendors);
      setSync(r.sync);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => {
    load();
  }, []);

  if (replaying) return <ReplayPage onBack={() => setReplaying(false)} />;

  if (openVendor) {
    return (
      <VendorDetailPage
        vendorId={openVendor}
        onBack={() => {
          setOpenVendor(null);
          load();
        }}
        onManageServices={() => {
          setOpenVendor(null);
          setTab('services');
        }}
      />
    );
  }

  return (
    <div className="page">
      <div className="spread" style={{ alignItems: 'flex-end' }}>
        <Tabs
          tabs={[
            { key: 'vendors', label: 'Vendors' },
            { key: 'services', label: 'Services' },
            { key: 'history', label: 'History' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'vendors' && rows?.length ? (
          <div className="row">
            <button className="btn" onClick={() => setReplaying(true)}>
              Try a past outage
            </button>
            <button className="btn primary" onClick={() => setAdding(true)}>
              Add vendor
            </button>
          </div>
        ) : null}
      </div>
      <ErrorNote message={error} />
      {tab === 'vendors' ? (
        <VendorsBoard
          rows={rows}
          sync={sync}
          onOpen={setOpenVendor}
          onAdd={() => setAdding(true)}
          onReplay={() => setReplaying(true)}
          onRemove={async (id) => {
            const r = await api.removeVendor(id);
            if (!r.ok) setError(r.error);
            load();
          }}
        />
      ) : null}
      {tab === 'services' ? <ServicesPage onOpenVendor={setOpenVendor} onChanged={load} /> : null}
      {tab === 'history' ? <HistoryPage /> : null}
      {adding ? (
        <AddVendorModal
          onClose={() => {
            setAdding(false);
            load();
          }}
          onAdded={(id) => {
            setAdding(false);
            setOpenVendor(id);
          }}
        />
      ) : null}
    </div>
  );
}
