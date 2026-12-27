import { readFile, readdir } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpec } from '@specbench/core';
import { summarize, type ApiSummary } from './summarize.ts';
import { tryTool } from './try-tool.ts';

const publicFolder = fileURLToPath(new URL('../public/', import.meta.url));
const specsFolder = fileURLToPath(new URL('../../../specs/', import.meta.url));

const PAGES: Record<string, [file: string, type: string]> = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
};

/** Serves the page, plus the small JSON API the page uses. */
export function createUiServer(): Server {
  const summaries = new Map<string, Promise<ApiSummary>>();

  async function getSummary(name: string): Promise<ApiSummary | undefined> {
    const file = (await specFiles()).get(name);
    if (!file) return undefined;
    let summary = summaries.get(name);
    if (!summary) {
      summary = loadSpec(file).then(summarize);
      summaries.set(name, summary);
      summary.catch(() => summaries.delete(name)); // so a fixed file can be tried again
    }
    return summary;
  }

  return createServer(async (req, res) => {
    const send = (status: number, type: string, body: string | Buffer) => {
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8` }).end(body);
    };
    const sendJson = (status: number, body: unknown) => send(status, 'application/json', JSON.stringify(body));

    try {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      const page = PAGES[pathname];
      if (req.method === 'GET' && page) return send(200, page[1], await readFile(join(publicFolder, page[0])));
      if (req.method === 'GET' && pathname === '/api/specs') return sendJson(200, [...(await specFiles()).keys()]);
      if (req.method === 'GET' && pathname.startsWith('/api/specs/')) {
        const summary = await getSummary(decodeURIComponent(pathname.slice('/api/specs/'.length)));
        return summary ? sendJson(200, summary) : sendJson(404, { error: 'No such API file' });
      }
      if (req.method === 'POST' && pathname === '/api/try') {
        const { server, tool, args } = JSON.parse(await readBody(req)) as {
          server: 'hand-written' | 'generated';
          tool: string;
          args: Record<string, unknown>;
        };
        return sendJson(200, await tryTool(server, tool, args));
      }
      return sendJson(404, { error: 'Not found' });
    } catch (error) {
      sendJson(500, { error: error instanceof Error ? error.message : String(error) });
    }
  });
}

/** Every spec in specs/ and specs/large/, by name. Requests can only name one of these. */
async function specFiles(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const folder of [specsFolder, join(specsFolder, 'large')]) {
    const names = await readdir(folder).catch(() => []); // specs/large is an optional download
    for (const name of names) if (/\.(ya?ml|json)$/.test(name)) files.set(parse(name).name, join(folder, name));
  }
  return files;
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body;
}
