import React, { type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { AppErrorBoundary, installGlobalErrorLogging } from './components/ErrorBoundary';

installGlobalErrorLogging();

const root = createRoot(document.getElementById('root')!);
const show = (Screen: ComponentType) =>
  root.render(
    <React.StrictMode>
      <AppErrorBoundary>
        <Screen />
      </AppErrorBoundary>
    </React.StrictMode>,
  );

// The tray quick view (#quick) loads only its own small screen; the main window loads the app.
// Each is a separate bundle, so neither pays for the other.
if (location.hash.startsWith('#quick')) {
  import('./QuickView').then((m) => show(m.default));
} else {
  Promise.all([import('./App'), import('./state')]).then(([{ default: App }, { AppProvider }]) =>
    show(() => (
      <AppProvider>
        <App />
      </AppProvider>
    )),
  );
}
