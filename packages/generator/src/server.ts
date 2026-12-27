import { fromJsonSchema, McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import type { ApiModel } from '@specbench/core';
import { addAuth, type Credentials } from './auth.ts';
import { buildRequest } from './build-request.ts';
import { buildTools, type GeneratedTool } from './build-tools.ts';

export interface ServerOptions {
  /** Used instead of the servers in the spec, for example to call a mock. */
  baseUrl?: string;
  credentials?: Credentials;
}

const TIMEOUT_MS = 30_000;

/** Builds an MCP server with one tool for each operation in the API. */
export function createServerFromSpec(api: ApiModel, options: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: api.title, version: api.version || '0.0.0' });

  for (const tool of buildTools(api).tools) {
    const { method } = tool.operation;
    const baseUrl = chooseBaseUrl(tool, options.baseUrl);
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: fromJsonSchema<Record<string, unknown>>(tool.inputSchema),
        annotations: { readOnlyHint: method === 'get' || method === 'head', destructiveHint: method === 'delete' },
      },
      (args) => callOperation(api, tool, baseUrl, args, options.credentials ?? {}),
    );
  }
  return server;
}

function chooseBaseUrl({ operation }: GeneratedTool, override: string | undefined): string {
  const url = override ?? operation.servers[0] ?? '/';
  if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) {
    throw new Error(`"${url}" is not a full web address, so the API cannot be reached. Set a base URL such as https://api.example.com.`);
  }
  return url;
}

/** Calls the API and turns every outcome, including failures, into a result the agent can read. */
async function callOperation(
  api: ApiModel,
  tool: GeneratedTool,
  baseUrl: string,
  args: Record<string, unknown>,
  credentials: Credentials,
): Promise<CallToolResult> {
  let label = tool.name;
  try {
    const { method, url, headers, body } = buildRequest(tool, baseUrl, args);
    label = `${method} ${url.href}`; // taken before credentials are added, so a key never reaches the agent
    const authHint = addAuth(api, tool.operation, credentials, { url, headers });

    const response = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await readText(response);
    if (response.ok) return { content: [{ type: 'text', text: text || `Done (HTTP ${response.status}, no content).` }] };

    const hint = authHint && (response.status === 401 || response.status === 403) ? ` ${authHint}` : '';
    return toolError(`The API answered ${label} with HTTP ${response.status}: ${text || response.statusText}${hint}`);
  } catch (error) {
    // fetch reports only "fetch failed"; the useful reason is in its cause.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    return toolError(`Could not complete ${label}: ${cause instanceof Error ? cause.message || cause.name : String(cause)}`);
  }
}

async function readText(response: Response): Promise<string> {
  const type = response.headers.get('content-type') ?? '';
  if (type === '' || /json|text|xml|yaml|javascript|urlencoded/i.test(type)) return response.text();
  const { byteLength } = await response.arrayBuffer();
  return `[${byteLength} bytes of ${type}, not shown]`;
}

function toolError(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}
