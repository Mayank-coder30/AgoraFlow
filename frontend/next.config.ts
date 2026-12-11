import path from 'path';
import { fileURLToPath } from 'url';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// API: use NEXT_PUBLIC_API_URL in the client (src/lib/api/client.ts). External rewrites need `https://`.
// Pin tracing to this app so Vercel/monorepo builds do not pick a parent lockfile as the workspace root.
// Isolate `next dev` output in `.next-dev` so running `next build` (`.next`) never breaks active dev chunks.
export default function createNextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    outputFileTracingRoot: path.join(__dirname),
  };
}
