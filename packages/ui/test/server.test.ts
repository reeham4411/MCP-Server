import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createUiServer } from '../src/server.ts';

let server: Server;
let origin: string;

beforeAll(async () => {
  server = createUiServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

async function tryTool(tool: string, args: object, server = 'hand-written') {
  const response = await fetch(`${origin}/api/try`, { method: 'POST', body: JSON.stringify({ server, tool, args }) });
  return (await response.json()) as { requests: string[]; text: string; isError: boolean };
}

it.each(['/', '/app.js', '/style.css'])('serves %s', async (path) => {
  expect((await fetch(origin + path)).status).toBe(200);
});

it('describes the Petstore actions in plain words', async () => {
  const response = await fetch(`${origin}/api/specs/petstore`);
  expect(await response.json()).toMatchObject({
    title: 'Swagger Petstore',
    actions: [
      { title: 'List all pets', inputs: [{ name: 'limit', required: false, kind: 'whole number' }] },
      { title: 'Create a pet', inputs: [{ name: 'id', required: true }, { name: 'name', required: true }, { name: 'tag', required: false }] },
      { title: 'Info for a specific pet', inputs: [{ name: 'petId', required: true, kind: 'text' }] },
    ],
  });
});

it('lists the generated tools', async () => {
  const response = await fetch(`${origin}/api/specs/petstore`);
  expect(await response.json()).toMatchObject({
    tools: [{ name: 'listPets', request: 'GET /pets' }, { name: 'createPets' }, { name: 'showPetById', inputs: [{ name: 'petId', required: true }] }],
    skipped: [],
  });
});

it('calls a generated tool', async () => {
  const result = await tryTool('createPets', { id: 5, name: 'Milo' }, 'generated');
  expect(result).toMatchObject({ requests: ['POST /pets'], isError: false });
  expect(JSON.parse(result.text)).toEqual({ id: 5, name: 'Milo' });
});

it('only opens files from the specs folder', async () => {
  const response = await fetch(`${origin}/api/specs/${encodeURIComponent('../package')}`);
  expect(response.status).toBe(404);
});

it('returns pets through the real MCP server', async () => {
  const result = await tryTool('list_pets', { limit: 2 });
  expect(result).toMatchObject({ requests: ['GET /pets?limit=2'], isError: false });
  expect(JSON.parse(result.text)).toHaveLength(2);
});

it('shows that bad input never reaches the pet shop', async () => {
  expect(await tryTool('list_pets', { limit: 999 })).toMatchObject({ requests: [], isError: true });
});

it('passes on the pet shop error for an unknown pet', async () => {
  const result = await tryTool('get_pet_by_id', { petId: '99' });
  expect(result).toMatchObject({ requests: ['GET /pets/99'], isError: true });
  expect(result.text).toContain('There is no pet with that id');
});
