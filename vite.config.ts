import { execSync } from 'child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'

// Release = short commit id of the build (Amplify sets AWS_COMMIT_ID).
function commitId(): string {
  const fromCi = process.env.AWS_COMMIT_ID?.slice(0, 7)
  if (fromCi) return fromCi
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'unknown'
  }
}

const release = commitId()
// Source maps are built and uploaded only when SENTRY_AUTH_TOKEN is set (Amplify env var),
// then deleted so the site never serves them.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    ...(sentryAuthToken
      ? [
          sentryVitePlugin({
            org: 'brain-bh',
            project: 'insurance-for-group-dashboard',
            url: 'https://de.sentry.io/',
            authToken: sentryAuthToken,
            release: { name: release },
            sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
            telemetry: false,
          }),
        ]
      : []),
  ],
  define: { __SENTRY_RELEASE__: JSON.stringify(release) },
  build: { sourcemap: sentryAuthToken ? 'hidden' : false },
})
