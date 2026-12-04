import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initSentry, reactErrorHandler, SentryErrorBoundary } from './lib/sentry'
import { CrashScreen } from './components/shared/CrashScreen'

initSentry() // first, so start-up errors are caught

createRoot(document.getElementById('root')!, {
  onUncaughtError: reactErrorHandler(),
  onCaughtError: reactErrorHandler(),
  onRecoverableError: reactErrorHandler(),
}).render(
  <StrictMode>
    <SentryErrorBoundary fallback={({ eventId }) => <CrashScreen eventId={eventId} />}>
      <App />
    </SentryErrorBoundary>
  </StrictMode>,
)
