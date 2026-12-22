import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@krikbuzz/shared'],
  poweredByHeader: false,
};

export default nextConfig;
