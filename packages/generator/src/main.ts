import { parseArgs } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadSpec } from '@specbench/core';
import { buildTools } from './build-tools.ts';
import { createServerFromSpec } from './server.ts';

// stdout carries the JSON-RPC messages, so everything for people goes to stderr.
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'base-url': { type: 'string' } } });
  const source = positionals[0];
  if (!source) throw new Error('Usage: node packages/generator/src/main.ts <spec file or URL> [--base-url <url>]');

  const api = await loadSpec(source);
  const options = {
    baseUrl: values['base-url'],
    credentials: { apiKey: process.env.SPECBENCH_API_KEY, bearerToken: process.env.SPECBENCH_BEARER_TOKEN },
  };
  const { tools, skipped } = buildTools(api);
  createServerFromSpec(api, options); // fail now, with a clear message, instead of when a client connects
  serveStdio(() => createServerFromSpec(api, options));

  console.error(`${api.title}: serving ${tools.length} tools over stdio`);
  for (const { operation, reason } of skipped) console.error(`  skipped ${operation.method.toUpperCase()} ${operation.path}: ${reason}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
