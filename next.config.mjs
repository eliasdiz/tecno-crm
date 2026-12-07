/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // El logo y las fotos de la tienda (hasta 2 MB) se suben por server actions.
    serverActions: { bodySizeLimit: '3mb' },
    serverComponentsExternalPackages: ['mongodb', '@google/genai', '@anthropic-ai/sdk'],
  },
}

export default nextConfig
