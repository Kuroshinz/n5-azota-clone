/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  experimental: {
    // Keep the Node PDF parser with its packaged fake worker. Bundling it
    // rewrites the relative worker URL to a missing API route asset.
    serverComponentsExternalPackages: ['pdf-parse'],
    outputFileTracingIncludes: {
      '/api/parser/pdf': [
        './node_modules/pdf-parse/dist/pdf-parse/cjs/pdf.worker.mjs',
        './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      ],
    },
  },
};

module.exports = nextConfig;
