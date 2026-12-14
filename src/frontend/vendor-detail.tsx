import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Select,
  Stack,
  Text,
  Textfield,
  Toggle,
  xcss,
} from '@forge/react';
import { api, type VendorDetail } from './api';
import { COMPONENT_STATUS, INDICATOR, timeAgo } from './format';
import { ErrorNote, Loading, StatTile, StatusLozenge } from './ui';
import { groupComponents, leafComponents, statusSeverity } from '../domain/statuspage';
import type { ComponentMapping, VendorComponent } from '../domain/types';

type Option = { label: string; value: string };

const grow = xcss({ flexGrow: 1 });
const bulkBar = xcss({
  backgroundColor: 'color.background.selected',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
});

export function VendorDetailPage({
  vendorId,
  onBack,
  onManageServices,
}: {
  vendorId: string;
  onBack: () => void;
  onManageServices: () => void;
}) {
  const [data, setData] = useState<VendorDetail | null>(null);
  const [mapping, setMappingState] = useState<ComponentMapping>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [unmappedOnly, setUnmappedOnly] = useState(false);
  const [affectedOnly, setAffectedOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkServices, setBulkServices] = useState<Option[]>([]);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<VendorComponent | null>(null);

  const load = async (refresh = false) => {
    setRefreshing(refresh);
    const r = await api.vendor(vendorId, refresh);
    setRefreshing(false);
    if (r.ok) {
      setData(r);
      setMappingState(r.mapping);
      setError(null);
    } else setError(r.error);
  };

  useEffect(() => {
    load();
  }, [vendorId]);

  const serviceOptions: Option[] = useMemo(
    () =>
      (data?.services ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({ label: s.ownerTeam ? `${s.name} · ${s.ownerTeam}` : s.name, value: s.id })),
    [data],
  );
  const optionById = useMemo(() => new Map(serviceOptions.map((o) => [o.value, o])), [serviceOptions]);
  const serviceNames = (ids: string[]) =>
    ids.map((id) => data?.services.find((s) => s.id === id)?.name).filter((n): n is string => Boolean(n));

  const matches = (c: VendorComponent) =>
    (!query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase())) &&
    (!unmappedOnly || !(mapping[c.id]?.length ?? 0)) &&
    (!affectedOnly || statusSeverity(c.status) > 0);

  const groups = useMemo(() => {
    if (!data) return [];
    return groupComponents(data.summary.components)
      .map((g) => ({ ...g, visible: g.components.filter(matches) }))
      .filter((g) => g.visible.length > 0);
  }, [data, mapping, query, unmappedOnly, affectedOnly]);

  if (error && !data) {
    return (
      <Stack space="space.200">
        <Box>
          <Button appearance="subtle" onClick={onBack}>
            ← All vendors
          </Button>
        </Box>
        <ErrorNote message={error} />
      </Stack>
    );
  }
  if (!data) return <Loading label="Loading vendor" />;

  const leaves = leafComponents(data.summary.components);
  const mapped = leaves.filter((c) => (mapping[c.id]?.length ?? 0) > 0).length;
  const affected = leaves.filter((c) => statusSeverity(c.status) > 0);

  const save = async (componentIds: string[], serviceIds: string[], mode: 'replace' | 'add' | 'clear') => {
    setSaving(true);
    const r = await api.setMapping(vendorId, componentIds, serviceIds, mode);
    setSaving(false);
    if (r.ok) {
      setMappingState(r.mapping);
      setError(null);
    } else setError(r.error);
    return r.ok;
  };

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    setSelected(next);
  };

  const rows = groups.flatMap((g) => {
    const ids = g.visible.map((c) => c.id);
    const allOn = ids.every((id) => selected.has(id));
    const someOn = ids.some((id) => selected.has(id));
    const header = g.group
      ? [
          {
            key: `g-${g.group.id}`,
            cells: [
              {
                key: 'sel',
                content: (
                  <Checkbox
                    isChecked={allOn}
                    isIndeterminate={someOn && !allOn}
                    onChange={() => toggle(ids, !allOn)}
                    label=""
                  />
                ),
              },
              {
                key: 'name',
                content: (
                  <Text weight="bold">{`${g.group.name} (${g.components.length})`}</Text>
                ),
              },
              { key: 'status', content: <StatusLozenge status={COMPONENT_STATUS[g.group.status]} /> },
              {
                key: 'svc',
                content: (
                  <Text size="small" color="color.text.subtle">
                    {`${g.components.filter((c) => mapping[c.id]?.length).length} of ${g.components.length} mapped`}
                  </Text>
                ),
              },
            ],
          },
        ]
      : [];
    const children = g.visible.map((c) => ({
      key: c.id,
      cells: [
        {
          key: 'sel',
          content: <Checkbox isChecked={selected.has(c.id)} onChange={() => toggle([c.id], !selected.has(c.id))} label="" />,
        },
        { key: 'name', content: <Text>{g.group ? `   ${c.name}` : c.name}</Text> },
        { key: 'status', content: <StatusLozenge status={COMPONENT_STATUS[c.status]} /> },
        {
          key: 'svc',
          content: (
            <Inline space="space.100" alignBlock="center" spread="space-between">
              {mapping[c.id]?.length ? (
                <Text>{serviceNames(mapping[c.id] ?? []).join(', ')}</Text>
              ) : (
                <Text color="color.text.subtlest">Not mapped</Text>
              )}
              <Button
                appearance="subtle"
                spacing="compact"
                isDisabled={!serviceOptions.length}
                onClick={() => setEditing(c)}
              >
                Edit
              </Button>
            </Inline>
          ),
        },
      ],
    }));
    return [...header, ...children];
  });

  const selectedIds = [...selected];
  const nameById = new Map(data.summary.components.map((c) => [c.id, c.name]));
  const selectedNames = selectedIds.map((id) => nameById.get(id) ?? id);
  const selectedLabel =
    selectedNames.length <= 3
      ? selectedNames.join(', ')
      : `${selectedNames.slice(0, 3).join(', ')} and ${selectedNames.length - 3} more`;

  return (
    <Stack space="space.300">
      <Box>
        <Button appearance="subtle" onClick={onBack}>
          ← All vendors
        </Button>
      </Box>

      <Inline spread="space-between" alignBlock="start" shouldWrap>
        <Stack space="space.100">
          <Inline space="space.150" alignBlock="center">
            <Heading size="large">{data.vendor.name}</Heading>
            <StatusLozenge status={INDICATOR[data.summary.indicator]} />
          </Inline>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text color="color.text.subtle">{data.summary.description}</Text>
            <Text color="color.text.subtlest">{`· checked ${timeAgo(data.fetchedAt)}`}</Text>
          </Inline>
        </Stack>
        <Inline space="space.100">
          <Link href={data.vendor.statusPageUrl} openNewTab>
            Open status page
          </Link>
          <Button onClick={() => load(true)} isDisabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        </Inline>
      </Inline>

      {data.summary.activeIncidents.length ? (
        <SectionMessage
          appearance={data.summary.activeIncidents.some((i) => i.impact !== 'none') ? 'warning' : 'information'}
          title={
            data.summary.activeIncidents.some((i) => i.impact !== 'none')
              ? `${data.vendor.name} is reporting ${data.summary.activeIncidents.length === 1 ? 'an incident' : `${data.summary.activeIncidents.length} incidents`}`
              : `${data.vendor.name} has posted a notice`
          }
        >
          <Stack space="space.050">
            {data.summary.activeIncidents.map((i) => (
              <Inline key={i.id} space="space.100" shouldWrap>
                <Link href={i.url} openNewTab>
                  {i.name}
                </Link>
                <Text color="color.text.subtle">{`${i.status} · since ${new Date(i.startedAt).toUTCString().slice(5, 22)} UTC`}</Text>
              </Inline>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}

      <Inline space="space.200" shouldWrap>
        <StatTile label="Components" value={String(leaves.length)} />
        <StatTile label="Mapped to your services" value={`${mapped} of ${leaves.length}`} />
        <StatTile label="Not operational now" value={String(affected.length)} />
      </Inline>

      {!serviceOptions.length ? (
        <SectionMessage appearance="information" title="Add your services first">
          <Text>Components are mapped to your own services, so the verdict can name what is affected and who owns it.</Text>
          <Button onClick={onManageServices}>Manage services</Button>
        </SectionMessage>
      ) : null}

      <ErrorNote message={error} />

      <Inline space="space.200" alignBlock="center" shouldWrap>
        <Box xcss={grow}>
          <Textfield placeholder="Search components" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Box>
        <Toggle id="unmapped" isChecked={unmappedOnly} onChange={() => setUnmappedOnly(!unmappedOnly)} label="Unmapped only" />
        <Text>Unmapped only</Text>
        <Toggle id="affected" isChecked={affectedOnly} onChange={() => setAffectedOnly(!affectedOnly)} label="Not operational only" />
        <Text>Not operational only</Text>
      </Inline>

      {selectedIds.length ? (
        <Box xcss={bulkBar}>
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Text weight="bold">{`${selectedIds.length} selected: ${selectedLabel}`}</Text>
            <Box xcss={grow}>
              <Select
                isMulti
                placeholder="Choose services"
                options={serviceOptions}
                value={bulkServices}
                onChange={(v: Option[] | null) => setBulkServices(v ?? [])}
              />
            </Box>
            <Button
              appearance="primary"
              isDisabled={!bulkServices.length || saving}
              onClick={async () => {
                if (await save(selectedIds, bulkServices.map((o) => o.value), 'add')) setSelected(new Set());
              }}
            >
              Add to selected
            </Button>
            <Button
              isDisabled={!bulkServices.length || saving}
              onClick={async () => {
                if (await save(selectedIds, bulkServices.map((o) => o.value), 'replace')) setSelected(new Set());
              }}
            >
              Replace mapping
            </Button>
            <Button
              appearance="subtle"
              isDisabled={saving}
              onClick={async () => {
                if (await save(selectedIds, [], 'clear')) setSelected(new Set());
              }}
            >
              Clear mapping
            </Button>
            <Button appearance="subtle" onClick={() => setSelected(new Set())}>
              Deselect
            </Button>
          </Inline>
        </Box>
      ) : null}

      <DynamicTable
        rowsPerPage={50}
        emptyView={<Text color="color.text.subtle">No components match these filters.</Text>}
        head={{
          cells: [
            { key: 'sel', content: '', width: 4 },
            { key: 'name', content: 'Component', width: 40 },
            { key: 'status', content: 'Status', width: 16 },
            { key: 'svc', content: 'Your services', width: 40 },
          ],
        }}
        rows={rows}
      />

      {editing ? (
        <EditMappingModal
          component={editing}
          options={serviceOptions}
          initial={(mapping[editing.id] ?? []).map((id) => optionById.get(id)).filter((o): o is Option => Boolean(o))}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={async (ids) => {
            if (await save([editing.id], ids, ids.length ? 'replace' : 'clear')) setEditing(null);
          }}
        />
      ) : null}
    </Stack>
  );
}

function EditMappingModal({
  component,
  options,
  initial,
  saving,
  onClose,
  onSave,
}: {
  component: VendorComponent;
  options: Option[];
  initial: Option[];
  saving: boolean;
  onClose: () => void;
  onSave: (serviceIds: string[]) => void;
}) {
  const [picked, setPicked] = useState<Option[]>(initial);
  return (
    <ModalTransition>
      <Modal onClose={onClose}>
        <ModalHeader>
          <ModalTitle>{`Map ${component.name}`}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.100">
            <Text color="color.text.subtle">
              When the vendor reports trouble on this component, these services are named as affected.
            </Text>
            <Select
              isMulti
              isClearable
              placeholder="Not mapped"
              options={options}
              defaultValue={initial}
              onChange={(v: Option[] | null) => setPicked(v ?? [])}
            />
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button appearance="primary" isDisabled={saving} onClick={() => onSave(picked.map((o) => o.value))}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}
