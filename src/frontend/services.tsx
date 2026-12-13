import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  DynamicTable,
  Inline,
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
import { api } from './api';
import { ErrorNote, Loading } from './ui';
import type { Service } from '../domain/types';

const grow = xcss({ flexGrow: 1 });

export function ServicesPage({ onChanged }: { onChanged: () => void }) {
  const [services, setServices] = useState<Service[] | null>(null);
  const [name, setName] = useState('');
  const [team, setTeam] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    const r = await api.services();
    if (r.ok) setServices(r.services);
    else setError(r.error);
  };
  useEffect(() => {
    load();
  }, []);

  const add = async () => {
    setBusy(true);
    const r = await api.addService(name, team);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setName('');
    setTeam('');
    setError(null);
    await load();
    onChanged();
  };

  const remove = async (id: string) => {
    const r = await api.removeService(id);
    if (!r.ok) return setError(r.error);
    await load();
    onChanged();
  };

  return (
    <Stack space="space.300">
      <Text color="color.text.subtle">
        Your services are what vendor components get mapped to. When a vendor reports trouble on a mapped component, the verdict names the affected service and its owning team.
      </Text>
      <ErrorNote message={error} />

      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Box xcss={grow}>
          <Textfield placeholder="Service name, e.g. Notifications" value={name} onChange={(e) => setName(e.target.value)} />
        </Box>
        <Box xcss={grow}>
          <Textfield placeholder="Owning team, e.g. Messaging team" value={team} onChange={(e) => setTeam(e.target.value)} />
        </Box>
        <Button appearance="primary" onClick={add} isDisabled={!name.trim() || busy}>
          {busy ? 'Adding…' : 'Add service'}
        </Button>
        <Button onClick={() => setImporting(true)}>Import from Jira Service Management</Button>
      </Inline>

      {services === null ? (
        <Loading label="Loading services" />
      ) : (
        <DynamicTable
          rowsPerPage={25}
          emptyView={<Text color="color.text.subtle">No services yet. Add one above or import them from Jira Service Management.</Text>}
          head={{
            cells: [
              { key: 'name', content: 'Service', isSortable: true },
              { key: 'team', content: 'Owning team', isSortable: true },
              { key: 'source', content: 'Source' },
              { key: 'actions', content: '' },
            ],
          }}
          rows={services
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((s) => ({
              key: s.id,
              cells: [
                { key: s.name, content: <Text weight="medium">{s.name}</Text> },
                { key: s.ownerTeam ?? '', content: <Text color={s.ownerTeam ? 'color.text' : 'color.text.subtlest'}>{s.ownerTeam ?? 'Not set'}</Text> },
                {
                  key: 'source',
                  content: s.jsmServiceId ? <Lozenge appearance="new">Jira Service Management</Lozenge> : <Lozenge>Added here</Lozenge>,
                },
                {
                  key: 'actions',
                  content: (
                    <Button appearance="subtle" onClick={() => remove(s.id)}>
                      Remove
                    </Button>
                  ),
                },
              ],
            }))}
        />
      )}

      {importing ? (
        <ImportJsmModal
          onClose={() => setImporting(false)}
          onImported={async () => {
            setImporting(false);
            await load();
            onChanged();
          }}
        />
      ) : null}
    </Stack>
  );
}

function ImportJsmModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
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
    <ModalTransition>
      <Modal onClose={onClose}>
        <ModalHeader>
          <ModalTitle>Import services from Jira Service Management</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.200">
            <ErrorNote message={error} />
            {found === null && !error ? <Loading label="Looking for services on your work items" /> : null}
            {found !== null && !fieldId ? (
              <SectionMessage appearance="information" title="No Affected services field found">
                <Text>This site has no Jira Service Management "Affected services" field. Add services by hand instead.</Text>
              </SectionMessage>
            ) : null}
            {found !== null && fieldId && !found.length ? (
              <SectionMessage appearance="information" title="No services found on work items">
                <Text>No work item lists an affected service yet. Add services by hand, or set Affected services on your incidents.</Text>
              </SectionMessage>
            ) : null}
            {found?.length ? (
              <Stack space="space.100">
                <Text color="color.text.subtle">Services listed as affected on your work items:</Text>
                {found.map((s) => (
                  <Checkbox
                    key={s.id}
                    label={s.imported ? `${s.name} (already imported)` : s.name}
                    isChecked={picked.has(s.id)}
                    isDisabled={s.imported}
                    onChange={() => {
                      const next = new Set(picked);
                      next.has(s.id) ? next.delete(s.id) : next.add(s.id);
                      setPicked(next);
                    }}
                  />
                ))}
              </Stack>
            ) : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button appearance="primary" onClick={run} isDisabled={!picked.size || busy}>
            {busy ? 'Importing…' : `Import ${picked.size || ''}`.trim()}
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}
