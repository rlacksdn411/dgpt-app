import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { darkTheme } from './dark-theme.ts'

export default defineConfig({
  // Keep even small math fonts on the app origin under the offline content policy.
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  css: { postcss: { plugins: [darkTheme()] } },
  plugins: [
    {
      name: 'dgpt-katex-woff2',
      enforce: 'pre',
      transform(code, id) {
        // Android 8+ WebView and all modern browsers support woff2; drop legacy woff/ttf fallbacks (~600KB).
        if (!id.endsWith('katex.min.css')) return null
        return code.replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\)\s*format\("[^"]+"\)/g, '')
      },
    },
    react(),
    {
      name: 'dgpt-cmaps',
      apply: 'build',
      generateBundle() {
        const dir = 'node_modules/pdfjs-dist/cmaps'
        for (const name of readdirSync(dir))
          if (name.endsWith('.bcmap'))
            this.emitFile({
              type: 'asset',
              fileName: 'cmaps/' + name,
              source: readFileSync(dir + '/' + name),
            })
      },
    },
    {
      name: 'dgpt-offline',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = [
          '/',
          '/index.html',
          '/mark.svg',
          '/icon-192.png',
          '/icon-512.png',
          '/manifest.webmanifest',
          ...Object.keys(bundle).map((f) => '/' + f),
        ]
        const version = createHash('sha256')
          .update(JSON.stringify(files) + Date.now())
          .digest('hex')
          .slice(0, 12)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
const cacheName = 'dgpt-${version}'
const files = ${JSON.stringify(files)}
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files))))
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(names => Promise.all(
  names.filter(name => name.startsWith('dgpt-') && name !== cacheName).map(name => caches.delete(name))
))))
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method === 'GET' && url.origin === location.origin && files.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(event.request)))
  }
})
`,
        })
      },
    },
  ],
})
