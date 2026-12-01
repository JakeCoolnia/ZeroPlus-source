import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppProvider } from './state';
import './styles.css';
import { AppErrorBoundary, installGlobalErrorLogging } from './components/ErrorBoundary';

installGlobalErrorLogging();

// The tray quick view (#quick) loads only its own small screen, not the whole app.
const QuickView = lazy(() => import('./QuickView'));
const isQuickView = location.hash.startsWith('#quick');

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      {isQuickView ? (
        <Suspense fallback={null}><QuickView /></Suspense>
      ) : (
        <AppProvider>
          <App />
        </AppProvider>
      )}
    </AppErrorBoundary>
  </React.StrictMode>,
);
