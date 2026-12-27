import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSpec, resolveRef } from '../src/index.ts';

const specs = fileURLToPath(new URL('../../../specs/', import.meta.url));
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'specbench-'));
});
afterEach(() => rm(folder, { recursive: true }));

/** Writes a spec with the given parts and loads it. */
async function load(parts: object, openapi = '3.1.0') {
  const file = join(folder, 'spec.json');
  await writeFile(file, JSON.stringify({ openapi, info: { title: 'Test', version: '1' }, ...parts }));
  return loadSpec(file);
}

describe('Petstore', () => {
  it('lists every operation', async () => {
    const api = await loadSpec(join(specs, 'petstore.yaml'));
    expect(api).toMatchObject({ title: 'Swagger Petstore', openapiVersion: '3.0.0', servers: ['http://petstore.swagger.io/v1'] });
    expect(api.operations.map((o) => `${o.method} ${o.path} ${o.operationId}`)).toEqual([
      'get /pets listPets',
      'post /pets createPets',
      'get /pets/{petId} showPetById',
    ]);
  });

  it('reads parameters and the request body', async () => {
    const api = await loadSpec(join(specs, 'petstore.yaml'));
    const [list, create, show] = api.operations;
    expect(list?.parameters).toMatchObject([{ name: 'limit', location: 'query', required: false, schema: { maximum: 100 } }]);
    expect(show?.parameters).toMatchObject([{ name: 'petId', location: 'path', required: true }]);
    expect(create?.requestBody?.required).toBe(true);
    const pet = resolveRef(api.document, create?.requestBody?.content['application/json']);
    expect(pet.required).toEqual(['id', 'name']);
  });
});

// Not stored in git because it is 14 MB. Get it with: npm run specs:fetch
const github = join(specs, 'large/github.json');
describe.skipIf(!existsSync(github))('GitHub (large real spec)', () => {
  it('lists every operation, each with readable inputs', async () => {
    const api = await loadSpec(github);
    // Counted separately with a Python script on the pinned version of the file.
    expect(api.operations).toHaveLength(1307);
    for (const operation of api.operations) {
      for (const parameter of operation.parameters) expect(parameter.name).not.toBe('undefined');
      for (const schema of Object.values(operation.requestBody?.content ?? {})) resolveRef(api.document, schema);
    }
  });
});

describe('spec features', () => {
  it('lets an operation override a parameter shared by its path', async () => {
    const api = await load({
      paths: {
        '/a/{id}': {
          parameters: [
            { name: 'id', in: 'path', description: 'shared', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer' } },
          ],
          get: { parameters: [{ name: 'id', in: 'path', description: 'own', schema: { type: 'integer' } }] },
        },
      },
    });
    expect(api.operations[0]?.parameters).toMatchObject([{ name: 'id', description: 'own', required: true }, { name: 'page' }]);
  });

  it('adds a path input the spec forgot to declare, and drops one the path does not use', async () => {
    const parameters = [{ name: 'cert_id', in: 'path', required: true, schema: { type: 'string' } }];
    const api = await load({ paths: { '/certs/{certificate_id}': { get: { parameters }, delete: {} } } });
    for (const operation of api.operations) {
      expect(operation.parameters).toMatchObject([{ name: 'certificate_id', location: 'path', required: true }]);
    }
  });

  it('uses API-wide security unless the operation sets its own', async () => {
    const api = await load({ security: [{ key: [] }], paths: { '/a': { get: {}, post: { security: [] } } } });
    expect(api.operations.map((o) => o.security)).toEqual([[{ key: [] }], []]);
  });

  it('picks the most specific servers', async () => {
    const api = await load({
      servers: [{ url: 'https://root' }],
      paths: { '/a': { get: {} }, '/b': { servers: [{ url: 'https://path' }], get: {}, post: { servers: [{ url: 'https://op' }] } } },
    });
    expect(api.operations.map((o) => o.servers)).toEqual([['https://root'], ['https://path'], ['https://op']]);
  });

  it('handles a schema that refers to itself', async () => {
    const api = await load({
      paths: { '/a': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Node' } } } } } } },
      components: { schemas: { Node: { type: 'object', properties: { child: { $ref: '#/components/schemas/Node' } } } } },
    });
    const node = resolveRef(api.document, api.operations[0]?.requestBody?.content['application/json']);
    expect(node.properties).toEqual({ child: { $ref: '#/components/schemas/Node' } });
  });

  it('follows $refs into another file', async () => {
    await writeFile(join(folder, 'shared.json'), JSON.stringify({ limit: { name: 'limit', in: 'query', schema: { type: 'integer' } } }));
    const api = await load({ paths: { '/a': { get: { parameters: [{ $ref: 'shared.json#/limit' }] } } } });
    expect(api.operations[0]?.parameters).toMatchObject([{ name: 'limit', schema: { type: 'integer' } }]);
  });
});

describe('bad specs', () => {
  it('rejects versions it does not support', async () => {
    await expect(load({ paths: {} }, '2.0')).rejects.toThrow('only OpenAPI 3.0 and 3.1 are supported, found 2.0');
  });

  it('names the $ref that is broken', async () => {
    await expect(load({ paths: { '/a': { get: { parameters: [{ $ref: '#/components/parameters/Nope' }] } } } })).rejects.toThrow('Nope');
  });
});

describe('resolveRef', () => {
  it('decodes "/" and "~" in names', () => {
    expect(resolveRef({ 'a/b~c': { ok: true } }, { $ref: '#/a~1b~0c' })).toEqual({ ok: true });
  });

  it('stops on a $ref that only points to itself', () => {
    const loop = { $ref: '#/loop' };
    expect(() => resolveRef({ loop }, loop)).toThrow('points back to itself');
  });
});
