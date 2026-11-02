import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))

// CSP restritiva apenas no build de produção (o modo dev precisa de scripts inline do HMR).
function cspPlugin(): Plugin {
  return {
    name: 'juris-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const csp =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    }
  }
}

export default defineConfig({
  root: here + 'src/renderer',
  base: './',
  plugins: [react(), cspPlugin()],
  build: {
    outDir: here + 'out/renderer',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1500
  },
  server: { port: 5173, strictPort: true }
})
