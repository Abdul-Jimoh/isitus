import type { ComponentStatus, Indicator } from '../domain/types';

type Appearance = 'success' | 'moved' | 'removed' | 'inprogress' | 'default';

export const COMPONENT_STATUS: Record<ComponentStatus, { label: string; appearance: Appearance }> = {
  operational: { label: 'Operational', appearance: 'success' },
  degraded_performance: { label: 'Degraded', appearance: 'moved' },
  partial_outage: { label: 'Partial outage', appearance: 'removed' },
  major_outage: { label: 'Major outage', appearance: 'removed' },
  under_maintenance: { label: 'Maintenance', appearance: 'inprogress' },
  unknown: { label: 'Unknown', appearance: 'default' },
};

export const INDICATOR: Record<Indicator, { label: string; appearance: Appearance }> = {
  none: { label: 'Operational', appearance: 'success' },
  minor: { label: 'Minor issue', appearance: 'moved' },
  major: { label: 'Major outage', appearance: 'removed' },
  critical: { label: 'Critical outage', appearance: 'removed' },
  maintenance: { label: 'Maintenance', appearance: 'inprogress' },
  unknown: { label: 'Unknown', appearance: 'default' },
};

export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
