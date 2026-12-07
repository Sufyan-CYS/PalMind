import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ConnectivityProvider } from './context/ConnectivityContext';
import { PowerProvider } from './context/PowerContext';
import { VoiceProvider } from './context/VoiceContext';
import { I18nProvider } from './i18n/I18nContext';
import './styles/index.css';

// Service worker: precaches the app shell so PalMind opens without a network connection.
if (import.meta.env.PROD) registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <ConnectivityProvider>
          <PowerProvider>
            <VoiceProvider>
              <AuthProvider>
                <App />
              </AuthProvider>
            </VoiceProvider>
          </PowerProvider>
        </ConnectivityProvider>
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>,
);
