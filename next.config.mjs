/** @type {import('next').NextConfig} */
const nextConfig = {
  // Un segundo servidor (pruebas) usa otra carpeta, ej. NEXT_DIST_DIR=.next-test, para
  // no pisar la compilación del `npm run dev` principal.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  experimental: {
    // El logo y las fotos de la tienda (hasta 2 MB) se suben por server actions.
    serverActions: { bodySizeLimit: '3mb' },
    serverComponentsExternalPackages: ['mongodb', '@google/genai', '@anthropic-ai/sdk'],
  },
}

export default nextConfig
