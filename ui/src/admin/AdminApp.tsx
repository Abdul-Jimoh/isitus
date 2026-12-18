import React, { useState } from 'react';
import { Tabs } from '../kit';
import { HistoryPage } from './History';

type TabKey = 'vendors' | 'services' | 'history';

export default function AdminApp() {
  const [tab, setTab] = useState<TabKey>('history');
  return (
    <div className="page">
      <Tabs
        tabs={[
          { key: 'vendors', label: 'Vendors' },
          { key: 'services', label: 'Services' },
          { key: 'history', label: 'History' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'history' ? <HistoryPage /> : <p className="muted">This tab is being rebuilt.</p>}
    </div>
  );
}
