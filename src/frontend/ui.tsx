import React from 'react';
import { Box, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';

const tile = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
  minWidth: '180px',
  backgroundColor: 'elevation.surface',
});

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Text size="large" weight="bold">
          {value}
        </Text>
        {hint ? (
          <Text size="small" color="color.text.subtlest">
            {hint}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

export function StatusLozenge({ status }: { status: { label: string; appearance: 'success' | 'moved' | 'removed' | 'inprogress' | 'default' } }) {
  return <Lozenge appearance={status.appearance}>{status.label}</Lozenge>;
}

export function Loading({ label }: { label: string }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner size="small" label={label} />
      <Text color="color.text.subtle">{label}</Text>
    </Inline>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <SectionMessage appearance="error">
      <Text>{message}</Text>
    </SectionMessage>
  );
}
