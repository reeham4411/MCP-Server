import { existsSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { loadSpec, type ApiModel } from '@specbench/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTools, createServerFromSpec, type ServerOptions } from '../src/index.ts';

const specs = fileURLToPath(new URL('../../../specs/', import.meta.url));

// A stand-in API that records each request, so tests can check exactly what was sent.
let api: Server;
let origin: string;
let requests: { line: string; headers: Record<string, unknown>; body: string }[];
let reply: { status: number; body: string; type?: string };
let folder: string;
let clients: Client[];

beforeEach(async () => {
  requests = [];
  clients = [];
  reply = { status: 200, body: '{"ok":true}' };
  folder = await mkdtemp(join(tmpdir(), 'specbench-'));
  api = createHttpServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += String(chunk);
    requests.push({ line: `${req.method} ${req.url}`, headers: req.headers, body });
    res.writeHead(reply.status, { 'content-type': reply.type ?? 'application/json' }).end(reply.body);
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await Promise.all(clients.map((client) => client.close()));
  api.closeAllConnections();
  api.close();
  await rm(folder, { recursive: true });
});

async function load(parts: object, openapi = '3.1.0'): Promise<ApiModel> {
  const file = join(folder, 'spec.json');
  await writeFile(file, JSON.stringify({ openapi, info: { title: 'Test', version: '1' }, ...parts }));
  return loadSpec(file);
}

/** Serves the API over MCP and returns a function that calls its tools. */
async function connect(model: ApiModel, options: ServerOptions = {}) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  clients.push(client);
  await createServerFromSpec(model, { baseUrl: origin, ...options }).connect(serverSide);
  await client.connect(clientSide);
  return async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
    return { text, isError: result.isError === true };
  };
}

const jsonBody = (schema: object, required = true) => ({ requestBody: { required, content: { 'application/json': { schema } } } });

describe('Petstore', () => {
  it('makes a tool for every operation', async () => {
    const { tools, skipped } = buildTools(await loadSpec(join(specs, 'petstore.yaml')));
    expect(tools.map((tool) => tool.name)).toEqual(['listPets', 'createPets', 'showPetById']);
    expect(skipped).toEqual([]);
  });

  it('calls the API through each tool', async () => {
    const call = await connect(await loadSpec(join(specs, 'petstore.yaml')));
    await call('listPets', { limit: 5 });
    await call('createPets', { id: 7, name: 'Rex' });
    await call('showPetById', { petId: 'a/b?c' });
    expect(requests.map((request) => request.line)).toEqual(['GET /pets?limit=5', 'POST /pets', 'GET /pets/a%2Fb%3Fc']);
    expect(JSON.parse(requests[1]?.body ?? '')).toEqual({ id: 7, name: 'Rex' });
  });

  it.each([
    ['a value over the limit', 'listPets', { limit: 101 }],
    ['a missing input', 'createPets', { id: 7 }],
    ['an input that does not exist', 'listPets', { colour: 'red' }],
  ])('refuses %s without calling the API', async (_, tool, args) => {
    const call = await connect(await loadSpec(join(specs, 'petstore.yaml')));
    expect((await call(tool, args)).isError).toBe(true);
    expect(requests).toEqual([]);
  });
});

// Not stored in git because it is 14 MB. Get it with: npm run specs:fetch
const github = join(specs, 'large/github.json');
describe.skipIf(!existsSync(github))('GitHub (large real spec)', () => {
  it('makes a uniquely named tool for every operation it can call', async () => {
    const { tools, skipped } = buildTools(await loadSpec(github));
    expect(tools).toHaveLength(1306);
    expect(skipped.map(({ reason }) => reason)).toEqual(['cannot send a application/octet-stream body yet']);
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(1306);
    for (const { name } of tools) expect(name).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });
});

describe('tool names', () => {
  it('falls back to method and path, and keeps clashing names apart', async () => {
    const paths = { '/a/{id}': { get: {} }, '/b': { get: { operationId: 'pets/list' }, post: { operationId: 'pets.list' } } };
    expect(buildTools(await load({ paths })).tools.map((tool) => tool.name)).toEqual(['get_a_id', 'pets_list', 'pets_list_2']);
  });

  it('keeps long clashing names within 64 characters', async () => {
    const long = 'x'.repeat(80);
    const { tools } = buildTools(await load({ paths: { '/a': { get: { operationId: long }, post: { operationId: `${long}y` } } } }));
    expect(tools.map((tool) => tool.name)).toEqual(['x'.repeat(64), `${'x'.repeat(62)}_2`]);
  });
});

describe('request building', () => {
  it('keeps apart inputs that share a name', async () => {
    const parameters = [{ name: 'id', in: 'path', schema: { type: 'string' } }];
    const body = jsonBody({ type: 'object', properties: { id: { type: 'integer' } } });
    const call = await connect(await load({ paths: { '/a/{id}': { put: { operationId: 'put', parameters, ...body } } } }));
    await call('put', { id: 'x', body_id: 5 });
    expect(requests[0]).toMatchObject({ line: 'PUT /a/x', body: '{"id":5}' });
  });

  it('writes lists and objects the way the spec asks', async () => {
    const parameters = [
      { name: 'tag', in: 'query', schema: { type: 'array' } },
      { name: 'ids', in: 'query', explode: false, schema: { type: 'array' } },
      { name: 'where', in: 'query', style: 'deepObject', explode: true, schema: { type: 'object' } },
      { name: 'filter', in: 'query', content: { 'application/json': { schema: { type: 'object' } } } },
      { name: 'X-Trace', in: 'header', schema: { type: 'string' } },
    ];
    const call = await connect(await load({ paths: { '/a': { get: { operationId: 'a', parameters } } } }));
    await call('a', { tag: ['x', 'y&z'], ids: [1, 2], where: { size: 3 }, filter: { a: 1 }, 'X-Trace': 't' });
    expect(requests[0]?.line).toBe('GET /a?tag=x&tag=y%26z&ids=1,2&where%5Bsize%5D=3&filter=%7B%22a%22%3A1%7D');
    expect(requests[0]?.headers['x-trace']).toBe('t');
  });

  it('passes a body with extra rules as one "body" input', async () => {
    const body = jsonBody({ oneOf: [{ type: 'object', required: ['a'] }, { type: 'object', required: ['b'] }] });
    const call = await connect(await load({ paths: { '/a': { post: { operationId: 'a', ...body } } } }));
    expect((await call('a', { body: { c: 1 } })).isError).toBe(true);
    await call('a', { body: { b: 1 } });
    expect(requests.map((request) => request.body)).toEqual(['{"b":1}']);
  });

  it('sends form bodies', async () => {
    const requestBody = { content: { 'application/x-www-form-urlencoded': { schema: { type: 'object', properties: { q: { type: 'string' } } } } } };
    const call = await connect(await load({ paths: { '/a': { post: { operationId: 'a', requestBody } } } }));
    await call('a', { q: 'x y' });
    expect(requests[0]?.body).toBe('q=x+y');
  });

  it.each(['..', '.', ''])('refuses the path input "%s", which would reach another endpoint', async (id) => {
    const parameters = [{ name: 'id', in: 'path', schema: { type: 'string' } }];
    const call = await connect(await load({ paths: { '/a/{id}': { delete: { operationId: 'del', parameters } } } }));
    expect((await call('del', { id })).isError).toBe(true);
    expect(requests).toEqual([]);
  });

  it('keeps a path prefix in the base URL', async () => {
    const call = await connect(await load({ paths: { '/a': { get: { operationId: 'a' } } } }), { baseUrl: `${origin}/v1/` });
    await call('a');
    expect(requests[0]?.line).toBe('GET /v1/a');
  });

  it('explains when the spec has no usable web address', async () => {
    const model = await load({ servers: [{ url: '/v1' }], paths: { '/a': { get: {} } } });
    expect(() => createServerFromSpec(model)).toThrow('"/v1" is not a full web address');
  });
});

describe('schemas', () => {
  it('converts OpenAPI 3.0 spelling to JSON Schema', async () => {
    const properties = {
      note: { type: 'string', nullable: true, example: 'hi' },
      size: { type: 'integer', minimum: 0, exclusiveMinimum: true },
      example: { type: 'string' },
    };
    const model = await load({ paths: { '/a': { post: jsonBody({ type: 'object', properties }) } } }, '3.0.3');
    expect(buildTools(model).tools[0]?.inputSchema.properties).toEqual({
      note: { type: ['string', 'null'] },
      size: { type: 'integer', exclusiveMinimum: 0 },
      example: { type: 'string' }, // a field that happens to be called "example" stays
    });
  });

  it('supports a schema that refers to itself', async () => {
    const Node = { type: 'object', properties: { name: { type: 'string' }, child: { $ref: '#/components/schemas/Node' } } };
    const model = await load({ paths: { '/a': { post: { operationId: 'a', ...jsonBody({ $ref: '#/components/schemas/Node' }) } } }, components: { schemas: { Node } } });
    const call = await connect(model);
    expect((await call('a', { child: { child: { name: 5 } } })).isError).toBe(true);
    expect((await call('a', { child: { child: { name: 'ok' } } })).isError).toBe(false);
  });
});

describe('credentials', () => {
  const securitySchemes = {
    key: { type: 'apiKey', in: 'query', name: 'api_key' },
    token: { type: 'http', scheme: 'bearer' },
  };
  const paths = {
    '/key': { get: { operationId: 'key', security: [{ key: [] }] } },
    '/token': { get: { operationId: 'token', security: [{ token: [] }] } },
    '/open': { get: { operationId: 'open' } },
  };

  it('sends each credential only where the spec asks for it', async () => {
    const call = await connect(await load({ paths, components: { securitySchemes } }), { credentials: { apiKey: 'K', bearerToken: 'T' } });
    for (const name of ['key', 'token', 'open']) await call(name);
    expect(requests.map(({ line, headers }) => [line, headers.authorization])).toEqual([
      ['GET /key?api_key=K', undefined],
      ['GET /token', 'Bearer T'],
      ['GET /open', undefined],
    ]);
  });

  it('never shows the key to the agent when a call fails', async () => {
    reply = { status: 500, body: 'broken' };
    const call = await connect(await load({ paths, components: { securitySchemes } }), { credentials: { apiKey: 'SECRET' } });
    const { text } = await call('key');
    expect(text).toContain('HTTP 500: broken');
    expect(text).not.toContain('SECRET');
  });

  it('says which credentials are missing', async () => {
    reply = { status: 401, body: 'no' };
    const call = await connect(await load({ paths, components: { securitySchemes } }));
    expect((await call('token')).text).toContain('needs credentials (token)');
  });
});

describe('results', () => {
  it('describes empty and binary answers in words', async () => {
    const call = await connect(await load({ paths: { '/a': { get: { operationId: 'a' } } } }));
    reply = { status: 204, body: '' };
    expect((await call('a')).text).toBe('Done (HTTP 204, no content).');
    reply = { status: 200, body: 'abc', type: 'image/png' };
    expect((await call('a')).text).toBe('[3 bytes of image/png, not shown]');
  });

  it('says which address it could not reach', async () => {
    const call = await connect(await load({ paths: { '/a': { get: { operationId: 'a' } } } }), { baseUrl: 'http://127.0.0.1:1' });
    expect(await call('a')).toMatchObject({ isError: true, text: expect.stringContaining('http://127.0.0.1:1/a') });
  });
});
