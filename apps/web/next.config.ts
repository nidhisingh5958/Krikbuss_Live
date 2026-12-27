import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  transpilePackages: ['@krikbuzz/shared'],
  poweredByHeader: false,
};

export default nextConfig;
