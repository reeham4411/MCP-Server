import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from '../src/server.ts';

// A tiny stand-in API that records each request, so tests can check the exact URL sent.
let api: Server;
let requests: string[];
let origin: string;
let client: Client;

async function connect(baseUrl: string): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const next = new Client({ name: 'test', version: '0.0.0' });
  await createServer({ baseUrl }).connect(serverSide);
  await next.connect(clientSide);
  return next;
}

/** Calls a tool and returns its text and whether it was flagged as an error. */
async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
  return { text, isError: result.isError === true };
}

beforeEach(async () => {
  requests = [];
  api = createHttpServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const missing = req.url?.endsWith('/missing');
    const body = missing
      ? { code: 404, message: 'no such pet' }
      : req.url?.includes('/pets/')
        ? { id: 1, name: 'Rex' }
        : [{ id: 1, name: 'Rex' }, { id: 2, name: 'Tom' }];
    res.writeHead(missing ? 404 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  client = await connect(origin);
});

afterEach(async () => {
  await client.close();
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
});

describe('tool list', () => {
  it('offers exactly the two tools, each with a description', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(['get_pet_by_id', 'list_pets']);
    for (const tool of tools) expect(tool.description).toBeTruthy();
  });

  it('describes every argument and marks only petId as required', async () => {
    const { tools } = await client.listTools();
    const list = tools.find((tool) => tool.name === 'list_pets');
    const get = tools.find((tool) => tool.name === 'get_pet_by_id');
    expect(list?.inputSchema.properties?.limit).toHaveProperty('description');
    expect(list?.inputSchema.required ?? []).toEqual([]);
    expect(get?.inputSchema.properties?.petId).toHaveProperty('description');
    expect(get?.inputSchema.required).toEqual(['petId']);
  });
});

describe('list_pets', () => {
  it('returns the pets', async () => {
    const { text, isError } = await call('list_pets', {});
    expect(isError).toBe(false);
    expect(text).toContain('Rex');
    expect(text).toContain('Tom');
    expect(requests).toEqual(['GET /pets']);
  });

  it('passes limit in the query string', async () => {
    await call('list_pets', { limit: 5 });
    expect(requests).toEqual(['GET /pets?limit=5']);
  });

  it.each([0, 101, 1.5])('rejects limit=%s without calling the API', async (limit) => {
    const { text, isError } = await call('list_pets', { limit });
    expect(isError).toBe(true);
    expect(text).toContain('limit');
    expect(requests).toEqual([]);
  });
});

describe('get_pet_by_id', () => {
  it('returns one pet', async () => {
    const { text, isError } = await call('get_pet_by_id', { petId: '1' });
    expect(isError).toBe(false);
    expect(text).toContain('Rex');
    expect(requests).toEqual(['GET /pets/1']);
  });

  it('escapes characters that would change the path', async () => {
    await call('get_pet_by_id', { petId: 'a/b?c' });
    expect(requests).toEqual(['GET /pets/a%2Fb%3Fc']);
  });

  it("reports an API error with its status and the API's own message", async () => {
    const { text, isError } = await call('get_pet_by_id', { petId: 'missing' });
    expect(isError).toBe(true);
    expect(text).toContain('404');
    expect(text).toContain('no such pet');
  });
});

describe('base URL and network', () => {
  it('keeps a path prefix such as /v1 in the base URL', async () => {
    await client.close();
    client = await connect(`${origin}/v1`);
    await call('get_pet_by_id', { petId: '1' });
    expect(requests).toEqual(['GET /v1/pets/1']);
  });

  it('says which address it could not reach when the API is down', async () => {
    await client.close();
    client = await connect('http://127.0.0.1:1');
    const { text, isError } = await call('list_pets', {});
    expect(isError).toBe(true);
    expect(text).toContain('127.0.0.1:1');
  });
});
