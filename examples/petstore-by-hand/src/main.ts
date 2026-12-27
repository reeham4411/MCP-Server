import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer } from './server.ts';

const baseUrl = process.env.PETSTORE_BASE_URL ?? 'http://localhost:4010';

serveStdio(() => createServer({ baseUrl }));

// stdout carries the JSON-RPC messages, so logs must go to stderr.
console.error(`petstore-by-hand: serving over stdio, API at ${baseUrl}`);
