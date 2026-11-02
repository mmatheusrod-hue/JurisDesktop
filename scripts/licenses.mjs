// Gera build/THIRD_PARTY_LICENSES.txt com as licenças de todos os pacotes efetivamente embutidos
// no aplicativo (processo principal, preload e interface), a partir do metafile do esbuild.
import { build } from 'esbuild'
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

async function inputs(entry, platform) {
  const r = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    platform,
    format: platform === 'node' ? 'cjs' : 'esm',
    external: ['electron'],
    loader: { '.css': 'empty' },
    jsx: 'automatic',
    logLevel: 'silent'
  })
  return Object.keys(r.metafile.inputs)
}

function pkgRoot(p) {
  const norm = p.replace(/\\/g, '/')
  const i = norm.lastIndexOf('node_modules/')
  if (i < 0) return null
  const rest = norm.slice(i + 'node_modules/'.length).split('/')
  const name = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]
  return { name, dir: norm.slice(0, i) + 'node_modules/' + name }
}

const all = [...(await inputs('src/main/index.ts', 'node')), ...(await inputs('src/preload/index.ts', 'node')), ...(await inputs('src/renderer/src/main.tsx', 'browser'))]
const pkgs = new Map()
for (const f of all) {
  const r = pkgRoot(f)
  if (r && !pkgs.has(r.name)) pkgs.set(r.name, r.dir)
}

// Pacotes podem distribuir dependências já empacotadas no próprio dist (ex.: docx → fflate, nanoid).
// Incluímos também as dependências declaradas, recursivamente, para não omitir avisos de licença.
const queue = [...pkgs.keys()]
while (queue.length) {
  const name = queue.shift()
  const pj = JSON.parse(readFileSync(join(pkgs.get(name), 'package.json'), 'utf8'))
  for (const dep of Object.keys(pj.dependencies ?? {})) {
    if (dep.startsWith('@types/') || pkgs.has(dep)) continue
    const dir = join('node_modules', dep).replace(/\\/g, '/')
    if (existsSync(join(dir, 'package.json'))) {
      pkgs.set(dep, dir)
      queue.push(dep)
    }
  }
}

let out = `Juris Desktop — avisos de licença de componentes de terceiros embutidos no aplicativo.\nGerado automaticamente em ${new Date().toISOString()} por scripts/licenses.mjs.\nO Electron/Chromium acompanha seus próprios arquivos LICENSE e LICENSES.chromium.html na pasta de instalação.\n\n`
const resumo = []
for (const [name, dir] of [...pkgs.entries()].sort()) {
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const lic = pj.license ?? (pj.licenses ? JSON.stringify(pj.licenses) : 'desconhecida')
  resumo.push(`${name}@${pj.version} — ${lic}`)
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)) : []
  out += `${'='.repeat(78)}\n${name}@${pj.version} — ${lic}\n${'='.repeat(78)}\n`
  if (!files.length) out += `(arquivo de licença não incluído no pacote; licença declarada: ${lic})\n\n`
  for (const f of files) out += `--- ${f} ---\n${readFileSync(join(dir, f), 'utf8').trim()}\n\n`
}
mkdirSync('build', { recursive: true })
writeFileSync('build/THIRD_PARTY_LICENSES.txt', out, 'utf8')
writeFileSync('build/third-party-summary.txt', resumo.join('\n') + '\n', 'utf8')
console.log(`${pkgs.size} pacotes de terceiros embutidos:\n` + resumo.join('\n'))
