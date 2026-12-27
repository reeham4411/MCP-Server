import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

export interface PetstoreOptions {
  /** Where the API lives, e.g. http://localhost:4010 (Prism) or https://example.com/v1. */
  baseUrl: string;
}

/** Builds a Petstore MCP server. It does no I/O until a tool is called. */
export function createServer({ baseUrl }: PetstoreOptions): McpServer {
  const server = new McpServer({ name: 'petstore-by-hand', version: '0.0.0' });

  server.registerTool(
    'list_pets',
    {
      description: 'List the pets in the store. Use this to find a pet when you do not know its id.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).optional().describe('How many pets to return, from 1 to 100.'),
      }),
    },
    async ({ limit }) => {
      const query = limit === undefined ? '' : `?limit=${limit}`;
      return callApi(baseUrl, `/pets${query}`);
    },
  );

  server.registerTool(
    'get_pet_by_id',
    {
      description: 'Get one pet by its id. Use list_pets first if you do not know the id.',
      inputSchema: z.object({
        petId: z.string().min(1).describe('The id of the pet, as returned by list_pets.'),
      }),
    },
    // Without encoding, an id such as "a/b" would point at a different endpoint.
    async ({ petId }) => callApi(baseUrl, `/pets/${encodeURIComponent(petId)}`),
  );

  return server;
}

/** Sends a GET request and turns every outcome, including failures, into a tool result. */
async function callApi(baseUrl: string, path: string): Promise<CallToolResult> {
  // Joined as text because new URL('/pets', 'https://example.com/v1') would drop the "/v1".
  const url = baseUrl.replace(/\/+$/, '') + path;

  try {
    const response = await fetch(url);
    const body = await response.text();
    if (!response.ok) return toolError(`The API answered GET ${url} with HTTP ${response.status}: ${body}`);
    return { content: [{ type: 'text', text: body }] };
  } catch (error) {
    // fetch reports only "fetch failed"; the useful reason is in its cause.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    return toolError(`Could not complete GET ${url}: ${String(cause)}`);
  }
}

/** An error the model can read and react to, unlike a thrown protocol error. */
function toolError(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}
