import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@playverse/shared', '@playverse/game-engine', '@playverse/validation'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
