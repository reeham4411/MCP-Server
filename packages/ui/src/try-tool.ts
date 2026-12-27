import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { fileURLToPath } from 'node:url';
import { loadSpec } from '@specbench/core';
import { createServer as createHandWrittenServer } from '@specbench/example-petstore-by-hand';
import { createServerFromSpec } from '@specbench/generator';

const petstoreSpec = fileURLToPath(new URL('../../../specs/petstore.yaml', import.meta.url));

const PETS = [
  { id: 1, name: 'Rex', tag: 'dog' },
  { id: 2, name: 'Tom', tag: 'cat' },
  { id: 3, name: 'Bubbles', tag: 'fish' },
  { id: 4, name: 'Kiwi', tag: 'parrot' },
];

export interface TryResult {
  /** Requests that reached the pet shop. Empty when our server refused the input. */
  requests: string[];
  text: string;
  isError: boolean;
}

/** Calls a tool on a real MCP server, hand-written or generated, connected to a pretend pet shop. */
export async function tryTool(server: 'hand-written' | 'generated', tool: string, args: Record<string, unknown>): Promise<TryResult> {
  const requests: string[] = [];
  const shop = createHttpServer(async (req, res) => {
    let sent = '';
    for await (const chunk of req) sent += String(chunk);
    requests.push(`${req.method} ${req.url}`);
    const [status, body] = req.method === 'POST' ? [201, JSON.parse(sent)] : answer(req.url ?? '/');
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => shop.listen(0, '127.0.0.1', resolve));
  const client = new Client({ name: 'specbench-ui', version: '0.0.0' });

  try {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const baseUrl = `http://127.0.0.1:${(shop.address() as AddressInfo).port}`;
    const mcpServer =
      server === 'generated' ? createServerFromSpec(await loadSpec(petstoreSpec), { baseUrl }) : createHandWrittenServer({ baseUrl });
    await mcpServer.connect(serverSide);
    await client.connect(clientSide);
    const result = await client.callTool({ name: tool, arguments: args });
    const text = result.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
    return { requests, text, isError: result.isError === true };
  } finally {
    await client.close();
    shop.closeAllConnections();
    shop.close();
  }
}

function answer(url: string): [status: number, body: unknown] {
  const { pathname, searchParams } = new URL(url, 'http://shop');
  if (pathname === '/pets') return [200, PETS.slice(0, Number(searchParams.get('limit') ?? PETS.length))];
  const pet = PETS.find(({ id }) => pathname === `/pets/${id}`);
  return pet ? [200, pet] : [404, { code: 404, message: 'There is no pet with that id' }];
}
