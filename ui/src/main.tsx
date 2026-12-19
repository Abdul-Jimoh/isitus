import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { Spinner, TipLayer } from './kit';
import './styles.css';

const AdminApp = lazy(() => import('./admin/AdminApp'));
const PanelApp = lazy(() => import('./panel/PanelApp'));

function Root() {
  const [moduleKey, setModuleKey] = useState<string | null>(null);
  useEffect(() => {
    view.theme.enable().catch(() => undefined);
    view.getContext().then((c) => setModuleKey(c.moduleKey));
  }, []);
  if (!moduleKey) return <Spinner label="Loading" />;
  return (
    <Suspense fallback={<Spinner label="Loading" />}>
      {moduleKey === 'isitus-incident-panel' ? <PanelApp /> : <AdminApp />}
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
    <TipLayer />
  </React.StrictMode>,
);
