// Builds the desktop renderer and bundles the Electron main and preload
// processes. electron-builder then packages dist/ and dist-electron/ only:
// the renderer is already bundled by Vite, and the main process is bundled
// here, so the installer ships no node_modules.
import { spawnSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { build } from 'rolldown'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = fileURLToPath(new URL('../dist-electron', import.meta.url))

const vite = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'desktop'], {
  cwd: root,
  stdio: 'inherit',
})
if (vite.status !== 0) process.exit(vite.status ?? 1)

await rm(outDir, { recursive: true, force: true })

const shared = {
  platform: 'node',
  external: ['electron'],
  logLevel: 'warn',
}

for (const [input, file] of [
  ['desktop/main.js', 'main.cjs'],
  ['desktop/preload.js', 'preload.cjs'],
]) {
  await build({
    ...shared,
    input: fileURLToPath(new URL(`../${input}`, import.meta.url)),
    output: { file: `${outDir}/${file}`, format: 'cjs', sourcemap: false },
  })
}

console.log('Desktop renderer and main process built.')
