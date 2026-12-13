import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Stack, Tab, TabList, TabPanel, Tabs, Text, Box } from '@forge/react';
import { api, type OverviewRow } from './api';
import { timeAgo } from './format';
import { ErrorNote, Loading, StatTile } from './ui';
import { AddVendorModal, VendorsTable } from './vendors';
import { VendorDetailPage } from './vendor-detail';
import { ServicesPage } from './services';

function App() {
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [serviceCount, setServiceCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openVendor, setOpenVendor] = useState<string | null>(null);
  const [tab, setTab] = useState(0);

  const load = async () => {
    const r = await api.overview();
    if (r.ok) {
      setRows(r.vendors);
      setServiceCount(r.serviceCount);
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
  const withIncident = vendors.filter((r) => r.activeIncidents.length > 0).length;
  const totalComponents = vendors.reduce((n, r) => n + r.componentCount, 0);
  const totalMapped = vendors.reduce((n, r) => n + r.mappedCount, 0);
  const lastChecked = vendors.map((r) => r.fetchedAt).filter((t): t is string => Boolean(t)).sort().pop() ?? null;

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Stack space="space.050">
          <Heading size="large">Is It Us?</Heading>
          <Text color="color.text.subtle">
            The vendors your services depend on, checked against their own status pages.
          </Text>
        </Stack>
        <Button appearance="primary" onClick={() => setAdding(true)}>
          Add vendor
        </Button>
      </Inline>

      <ErrorNote message={error} />

      <Inline space="space.200" shouldWrap>
        <StatTile label="Vendors watched" value={String(vendors.length)} />
        <StatTile
          label="Reporting an incident"
          value={String(withIncident)}
          hint={withIncident ? 'See Active incident below' : 'All quiet'}
        />
        <StatTile label="Components mapped" value={`${totalMapped} of ${totalComponents}`} />
        <StatTile label="Your services" value={String(serviceCount)} hint={`Last checked ${timeAgo(lastChecked)}`} />
      </Inline>

      <Tabs id="admin-tabs" selected={tab} onChange={(i: number) => setTab(i)}>
        <TabList>
          <Tab>Vendors</Tab>
          <Tab>Services</Tab>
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
