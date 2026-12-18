import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, SectionMessage, Stack, Tab, TabList, TabPanel, Tabs, Text, Box } from '@forge/react';
import { api, type OverviewRow, type SyncStatus } from './api';
import { timeAgo } from './format';
import { isIncident } from '../domain/statuspage';
import { ErrorNote, Loading, StatTile } from './ui';
import { AddVendorModal, VendorsTable } from './vendors';
import { VendorDetailPage } from './vendor-detail';
import { ServicesPage } from './services';
import { HistoryPage } from './history';

function SyncBanner({ sync, vendors }: { sync: SyncStatus; vendors: OverviewRow[] }) {
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => vendors.find((v) => v.vendor.id === id)?.vendor.name ?? id;
  const syncNow = async () => {
    const r = await api.syncNow();
    if (r.ok) setRequested(true);
    else setError(r.error);
  };
  const button = (
    <Button spacing="compact" isDisabled={requested} onClick={syncNow}>
      {requested ? 'Sync requested' : 'Sync now'}
    </Button>
  );

  if (!sync.connected) {
    return (
      <SectionMessage appearance="information" title="Teamwork Graph is not connected yet">
        <Text>
          Vendor status is still checked every five minutes. To make vendor incidents searchable in Rovo and linked to your
          services, an organization admin connects it once: admin.atlassian.com → Apps → Sites → this site → Connected
          apps → this app → Connections tab → Connect → "Is It Us? vendor status".
        </Text>
        <ErrorNote message={error} />
      </SectionMessage>
    );
  }
  const problems = [
    ...sync.failedVendors.map((f) => `${name(f.vendorId)}: ${f.error ?? 'could not be read'}`),
    ...(sync.objectsRejected ? [`${sync.objectsRejected} objects were rejected by Teamwork Graph; see the app logs`] : []),
  ];
  return (
    <SectionMessage
      appearance={problems.length ? 'warning' : 'success'}
      title={`Teamwork Graph connected · last sync ${sync.lastPollAt ? timeAgo(sync.lastPollAt) : 'pending'}`}
    >
      <Stack space="space.100">
        <Text>
          {sync.lastPollAt
            ? `Vendor components and incidents sync every five minutes. The last sync sent ${sync.objectsSent} changed objects.`
            : 'The first sync is on its way.'}
        </Text>
        {problems.map((p) => (
          <Text key={p}>{p}</Text>
        ))}
        <ErrorNote message={error} />
        <Box>{button}</Box>
      </Stack>
    </SectionMessage>
  );
}

function App() {
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [serviceCount, setServiceCount] = useState(0);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openVendor, setOpenVendor] = useState<string | null>(null);
  const [tab, setTab] = useState(0);

  const load = async () => {
    const r = await api.overview();
    if (r.ok) {
      setRows(r.vendors);
      setServiceCount(r.serviceCount);
      setSync(r.sync);
      setError(null);
    } else setError(r.error);
  };

  useEffect(() => {
    load();
  }, []);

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
          setTab(1);
        }}
      />
    );
  }

  const vendors = rows ?? [];
  const incidentVendors = vendors.filter((r) => r.activeIncidents.some(isIncident));
  const withIncident = incidentVendors.length;
  const totalComponents = vendors.reduce((n, r) => n + r.componentCount, 0);
  const totalMapped = vendors.reduce((n, r) => n + r.mappedCount, 0);
  const lastChecked = vendors.map((r) => r.fetchedAt).filter((t): t is string => Boolean(t)).sort().pop() ?? null;

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Text color="color.text.subtle">
          The vendors your services depend on, checked against their own status pages.
        </Text>
        <Button appearance="primary" onClick={() => setAdding(true)}>
          Add vendor
        </Button>
      </Inline>

      <ErrorNote message={error} />

      <Inline space="space.200" shouldWrap>
        <StatTile label="Vendors watched" value={String(vendors.length)} hint={`Last checked ${timeAgo(lastChecked)}`} />
        <StatTile
          label="Reporting an incident"
          value={String(withIncident)}
          hint={withIncident ? incidentVendors.map((r) => r.vendor.name).join(', ') : 'All quiet'}
        />
        <StatTile label="Components mapped" value={`${totalMapped} of ${totalComponents}`} />
        <StatTile label="Your services" value={String(serviceCount)} />
      </Inline>

      {sync ? <SyncBanner sync={sync} vendors={vendors} /> : null}

      <Tabs id="admin-tabs" selected={tab} onChange={(i: number) => setTab(i)}>
        <TabList>
          <Tab>Vendors</Tab>
          <Tab>Services</Tab>
          <Tab>History</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlockStart="space.200">
            {rows === null && !error ? (
              <Loading label="Checking vendor status" />
            ) : (
              <VendorsTable
                rows={vendors}
                onOpen={setOpenVendor}
                onAdd={() => setAdding(true)}
                onRemove={async (id) => {
                  const r = await api.removeVendor(id);
                  if (!r.ok) setError(r.error);
                  load();
                }}
              />
            )}
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <ServicesPage onChanged={load} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <HistoryPage />
          </Box>
        </TabPanel>
      </Tabs>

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
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
