// Empacota o processo principal e o preload do Electron com esbuild.
import { build } from 'esbuild'
import { readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: 'linked',
  external: ['electron'],
  logLevel: 'info',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) }
}

await build({ ...common, entryPoints: ['src/main/index.ts'], outfile: 'out/main/index.js' })
await build({ ...common, entryPoints: ['src/preload/index.ts'], outfile: 'out/preload/index.js' })
// Control plane SaaS (servidor separado; roda com Node 22+ e escuta só em 127.0.0.1 por padrão).
await build({ ...common, external: [], entryPoints: ['src/server/main.ts'], outfile: 'out/server/control-plane.js' })

// Ícone usado pela bandeja do Windows e pela janela.
if (existsSync('build/icon.png')) {
  mkdirSync('out/main', { recursive: true })
  copyFileSync('build/icon.png', 'out/main/icon.png')
}
