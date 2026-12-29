import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const tfPkg = JSON.parse(
  readFileSync(
    new URL('./node_modules/@huggingface/transformers/package.json', import.meta.url),
    'utf8'
  )
) as { dependencies?: Record<string, string> }
const ortWebVersion = tfPkg.dependencies?.['onnxruntime-web'] ?? ''

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __ORT_WEB_VERSION__: JSON.stringify(ortWebVersion),
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@huggingface/transformers'],
  },
})
