import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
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
  TextArea,
} from '@forge/react';
import { api } from './api';
import { ErrorNote, Loading, StatTile } from './ui';
import { duration } from '../domain/mcp-text';
import { VERDICT_LABEL, type HistoryReport, type PeriodKey } from '../domain/history';
import type { Verdict } from '../domain/match';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'quarter', label: 'This quarter' },
];

const VERDICT_APPEARANCE: Record<Verdict, 'removed' | 'moved' | 'success'> = {
  'likely-upstream': 'removed',
  partial: 'moved',
  'no-vendor-issue': 'success',
};
const VERDICT_RANK: Record<Verdict, number> = { 'likely-upstream': 2, partial: 1, 'no-vendor-issue': 0 };

const day = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

function ExportModal({ csv, label, onClose }: { csv: string; label: string; onClose: () => void }) {
  return (
    <ModalTransition>
      <Modal onClose={onClose} width="large">
        <ModalHeader>
          <ModalTitle>{`Export: ${label}`}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            <Text>
              Select all of the text below, copy it, and paste it into a spreadsheet or a .csv file. Each row is one
              incident, with its verdict, the vendor incidents behind it and links to the vendor's own status records.
            </Text>
            <TextArea isReadOnly isMonospaced resize="vertical" minimumRows={12} value={csv} />
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="primary" onClick={onClose}>
            Done
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}

export function HistoryPage() {
  const [period, setPeriod] = useState<PeriodKey>('quarter');
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [csv, setCsv] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let live = true;
    setReport(null);
    api.history(period).then((r) => {
      if (!live) return;
      if (r.ok) {
        setReport(r.report);
        setCsv(r.csv);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [period]);

  const picker = (
    <ButtonGroup label="Period">
      {PERIODS.map((p) => (
        <Button key={p.key} isSelected={p.key === period} onClick={() => setPeriod(p.key)}>
          {p.label}
        </Button>
      ))}
    </ButtonGroup>
  );

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center" shouldWrap space="space.100">
        {picker}
        <Button isDisabled={!report || !report.total} onClick={() => setExporting(true)}>
          Export CSV
        </Button>
      </Inline>

      <ErrorNote message={error} />
      {!report && !error ? <Loading label="Reading incident history" /> : null}

      {report ? (
        <Stack space="space.300">
          <Heading size="medium">{report.headline}</Heading>

          <Inline space="space.200" shouldWrap>
            <StatTile label="Incidents checked" value={String(report.total)} hint={report.period.label} />
            <StatTile
              label="Likely upstream"
              value={String(report.likelyUpstream)}
              hint={report.total ? `${Math.round((report.likelyUpstream / report.total) * 100)}% of incidents` : undefined}
            />
            <StatTile
              label="Time lost to vendors"
              value={report.jiraRead ? duration(report.minutesLost) : 'Unknown'}
              hint="Open time of Likely upstream incidents"
            />
            <StatTile label="Partial" value={String(report.partial)} hint="Vendor trouble elsewhere" />
          </Inline>

          {!report.jiraRead ? (
            <SectionMessage appearance="warning" title="Jira could not be read">
              <Text>Verdicts are shown, but open times and summaries are missing. Try again in a minute.</Text>
            </SectionMessage>
          ) : null}
          {report.openCount || report.removed ? (
            <Text size="small" color="color.text.subtle">
              {[
                report.openCount
                  ? `${report.openCount} incident${report.openCount === 1 ? ' is' : 's are'} still open; open time counts up to now.`
                  : '',
                report.removed ? `${report.removed} checked incident${report.removed === 1 ? ' was' : 's were'} deleted from Jira and left out.` : '',
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          ) : null}

          {report.total ? (
            <Stack space="space.150">
              <Heading size="small">By vendor</Heading>
              {report.vendors.length ? (
                <DynamicTable
                  head={{
                    cells: [
                      { key: 'vendor', content: 'Vendor', isSortable: true },
                      { key: 'upstream', content: 'Likely cause of', isSortable: true },
                      { key: 'partial', content: 'Trouble elsewhere', isSortable: true },
                      { key: 'minutes', content: 'Time lost', isSortable: true },
                    ],
                  }}
                  rows={report.vendors.map((v) => ({
                    key: v.id,
                    cells: [
                      { key: v.name, content: <Text weight="bold">{v.name}</Text> },
                      { key: v.likelyUpstream, content: <Text>{`${v.likelyUpstream} of ${report.total}`}</Text> },
                      { key: v.partial, content: <Text>{String(v.partial)}</Text> },
                      { key: v.minutesLost, content: <Text>{v.likelyUpstream ? duration(v.minutesLost) : '–'}</Text> },
                    ],
                  }))}
                />
              ) : (
                <Text color="color.text.subtle">No vendor was linked to an incident in this period.</Text>
              )}
              {report.vendors.some((v) => v.likelyUpstream) ? (
                <Text size="small" color="color.text.subtlest">
                  An incident blamed on two vendors counts toward both, so vendor times can add up to more than the total.
                </Text>
              ) : null}
            </Stack>
          ) : null}

          {report.total ? (
            <Stack space="space.150">
              <Heading size="small">Incidents</Heading>
              <DynamicTable
                rowsPerPage={25}
                head={{
                  cells: [
                    { key: 'issue', content: 'Incident' },
                    { key: 'opened', content: 'Opened', isSortable: true },
                    { key: 'open', content: 'Open for', isSortable: true },
                    { key: 'verdict', content: 'Verdict', isSortable: true },
                    { key: 'vendors', content: 'Vendor incidents' },
                  ],
                }}
                rows={report.rows.map((r) => ({
                  key: r.issueKey,
                  cells: [
                    {
                      key: r.issueKey,
                      content: (
                        <Stack space="space.025">
                          <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link>
                          {r.summary ? (
                            <Text size="small" color="color.text.subtle">
                              {r.summary}
                            </Text>
                          ) : null}
                        </Stack>
                      ),
                    },
                    { key: r.openedAt, content: <Text>{day(r.openedAt)}</Text> },
                    {
                      key: r.minutesOpen ?? -1,
                      content: (
                        <Text>
                          {r.minutesOpen === null ? '–' : `${duration(r.minutesOpen)}${r.resolvedAt ? '' : ' (open)'}`}
                        </Text>
                      ),
                    },
                    {
                      key: VERDICT_RANK[r.verdict],
                      content: <Lozenge appearance={VERDICT_APPEARANCE[r.verdict]}>{VERDICT_LABEL[r.verdict]}</Lozenge>,
                    },
                    {
                      key: 'vendors',
                      content: r.vendors.length ? (
                        <Stack space="space.025">
                          {r.vendors.flatMap((v) =>
                            v.incidents.slice(0, 2).map((i) => (
                              <Link key={i.url} href={i.url} openNewTab>
                                {`${v.name}: ${i.name}`}
                              </Link>
                            )),
                          )}
                        </Stack>
                      ) : (
                        <Text color="color.text.subtlest">None</Text>
                      ),
                    },
                  ],
                }))}
              />
            </Stack>
          ) : (
            <Box>
              <Text color="color.text.subtle">
                Every new incident gets a verdict when it is opened, and shows up here. History starts from the day the
                app was installed.
              </Text>
            </Box>
          )}
        </Stack>
      ) : null}

      {exporting && report ? (
        <ExportModal csv={csv} label={report.period.label} onClose={() => setExporting(false)} />
      ) : null}
    </Stack>
  );
}
