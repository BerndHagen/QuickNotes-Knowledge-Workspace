import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

import { latestSchemaVersion } from './scripts/schema-version.mjs'

export default defineConfig({
  plugins: [react()],
  define: {
    __QUICKNOTES_SCHEMA_VERSION__: JSON.stringify(latestSchemaVersion()),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}', 'desktop/**/*.test.js'],
    css: false,
  },
})
