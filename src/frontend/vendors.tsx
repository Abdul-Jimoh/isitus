import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  DynamicTable,
  EmptyState,
  Inline,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { api, type OverviewRow } from './api';
import { INDICATOR, timeAgo } from './format';
import { ErrorNote, Loading, StatusLozenge } from './ui';
import type { CatalogueVendor, Indicator } from '../domain/types';

const grow = xcss({ flexGrow: 1 });

export function VendorsTable({
  rows,
  onOpen,
  onRemove,
  onAdd,
}: {
  rows: OverviewRow[];
  onOpen: (vendorId: string) => void;
  onRemove: (vendorId: string) => void;
  onAdd: () => void;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        header="Add the vendors your services depend on"
        description="Pick from the catalogue or paste a status page. When an incident opens, Is It Us? checks these vendors first and links to their own status record."
        primaryAction={
          <Button appearance="primary" onClick={onAdd}>
            Add vendor
          </Button>
        }
      />
    );
  }
  const head = {
    cells: [
      { key: 'vendor', content: 'Vendor', isSortable: true },
      { key: 'status', content: 'Status', isSortable: true },
      { key: 'incident', content: 'Active incidents and notices' },
      { key: 'mapped', content: 'Components mapped', isSortable: true },
      { key: 'checked', content: 'Checked' },
      { key: 'actions', content: '' },
    ],
  };
  const severity: Record<Indicator, number> = { critical: 5, major: 4, minor: 3, maintenance: 2, unknown: 1, none: 0 };
  return (
    <DynamicTable
      head={head}
      rowsPerPage={20}
      rows={rows.map((r) => ({
        key: r.vendor.id,
        cells: [
          {
            key: r.vendor.name,
            content: (
              <Stack space="space.025">
                <Text weight="bold">{r.vendor.name}</Text>
                <Link href={r.vendor.statusPageUrl} openNewTab>
                  {r.vendor.statusPageUrl.replace(/^https?:\/\//, '')}
                </Link>
              </Stack>
            ),
          },
          {
            key: severity[r.indicator],
            content: r.error ? (
              <Stack space="space.025">
                <Lozenge appearance="default">Unavailable</Lozenge>
                <Text size="small" color="color.text.subtle">
                  {r.error}
                </Text>
              </Stack>
            ) : (
              <StatusLozenge status={INDICATOR[r.indicator]} />
            ),
          },
          {
            key: 'incident',
            content: r.activeIncidents.length ? (
              <Stack space="space.025">
                {r.activeIncidents.slice(0, 2).map((i) => (
                  <Inline key={i.id} space="space.075" alignBlock="center">
                    {i.impact === 'none' ? <Lozenge>Notice</Lozenge> : null}
                    <Link href={i.url} openNewTab>
                      {i.name}
                    </Link>
                  </Inline>
                ))}
                {r.activeIncidents.length > 2 ? (
                  <Text size="small" color="color.text.subtle">{`and ${r.activeIncidents.length - 2} more`}</Text>
                ) : null}
              </Stack>
            ) : (
              <Text color="color.text.subtlest">None</Text>
            ),
          },
          {
            key: r.componentCount ? r.mappedCount / r.componentCount : 0,
            content: <Text>{`${r.mappedCount} of ${r.componentCount}`}</Text>,
          },
          { key: 'checked', content: <Text color="color.text.subtle">{timeAgo(r.fetchedAt)}</Text> },
          {
            key: 'actions',
            content: (
              <Inline space="space.100">
                <Button onClick={() => onOpen(r.vendor.id)}>Map components</Button>
                <Button appearance="subtle" onClick={() => onRemove(r.vendor.id)}>
                  Remove
                </Button>
              </Inline>
            ),
          },
        ],
      }))}
    />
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
    <ModalTransition>
      <Modal onClose={onClose} width="large">
        <ModalHeader>
          <ModalTitle>Add a vendor</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.300">
            <ErrorNote message={error} />
            <Stack space="space.100">
              <Text weight="bold">Paste a status page</Text>
              <Text size="small" color="color.text.subtle">
                A catalogue vendor's status URL, any page.statuspage.io address, or a Statuspage page ID.
              </Text>
              <Inline space="space.100" alignBlock="center">
                <Box xcss={grow}>
                  <Textfield
                    placeholder="https://www.githubstatus.com"
                    value={pasted}
                    onChange={(e) => {
                      setPasted(e.target.value);
                      setPreview(null);
                    }}
                  />
                </Box>
                <Button onClick={check} isDisabled={!pasted.trim() || busy !== null}>
                  {busy === 'preview' ? 'Checking…' : 'Check'}
                </Button>
              </Inline>
              {preview ? (
                <SectionMessage appearance={preview.alreadyAdded ? 'information' : 'success'} title={preview.name}>
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    <StatusLozenge status={INDICATOR[preview.indicator]} />
                    <Text>{`${preview.componentCount} components · ${preview.description}`}</Text>
                  </Inline>
                  {preview.alreadyAdded ? (
                    <Text>Already in your list.</Text>
                  ) : (
                    <Button appearance="primary" onClick={() => add(pasted, 'pasted')} isDisabled={busy !== null}>
                      {busy === 'pasted' ? 'Adding…' : `Add ${preview.name}`}
                    </Button>
                  )}
                </SectionMessage>
              ) : null}
            </Stack>

            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="end">
                <Text weight="bold">Or pick from the catalogue</Text>
                <Text size="small" color="color.text.subtlest">{`Checked against each vendor's live status API on ${verifiedOn}`}</Text>
              </Inline>
              <Textfield placeholder="Filter by name or category" value={filter} onChange={(e) => setFilter(e.target.value)} />
              {catalogue === null ? (
                <Loading label="Loading catalogue" />
              ) : (
                <DynamicTable
                  rowsPerPage={10}
                  head={{
                    cells: [
                      { key: 'name', content: 'Vendor', isSortable: true },
                      { key: 'category', content: 'Category', isSortable: true },
                      { key: 'add', content: '' },
                    ],
                  }}
                  rows={shown.map((v) => ({
                    key: v.id,
                    cells: [
                      { key: v.name, content: <Text weight="medium">{v.name}</Text> },
                      { key: v.category, content: <Text color="color.text.subtle">{v.category}</Text> },
                      {
                        key: 'add',
                        content: v.added ? (
                          <Lozenge appearance="success">Added</Lozenge>
                        ) : (
                          <Button onClick={() => add(v.statusPageUrl, v.id)} isDisabled={busy !== null}>
                            {busy === v.id ? 'Adding…' : 'Add'}
                          </Button>
                        ),
                      },
                    ],
                  }))}
                />
              )}
            </Stack>
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose}>
            Close
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}
