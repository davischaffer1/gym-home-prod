import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './ErrorBoundary';
import { ensurePersistentStorage } from './backup';
import './index.css';

// Pede ao navegador para não despejar o IndexedDB (iOS/Safari).
ensurePersistentStorage().catch(() => {
  /* não é bloqueante */
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
