# specbench-mcp

Generate an MCP server from an OpenAPI spec, then measure whether an agent can actually use it.

**Status:** early. It can turn an OpenAPI 3.0 or 3.1 file into a working MCP server, with one tool per operation. Next is the benchmark that measures how well an agent uses those tools. See the [roadmap](docs/ROADMAP.md).

**New here?** The [documentation](docs/README.md) explains everything from the start, in plain language.

## Try it

Requires Node 24.18 or newer.

```sh
npm install
npm run specs:fetch   # optional: download GitHub's spec (14 MB, 1,307 operations)
npm run ui            # open http://localhost:4000
```

## Serve any API to an MCP client

```sh
node packages/generator/src/main.ts <spec file or URL> --base-url https://api.example.com
```

`--base-url` is optional when the spec already contains a full web address. For APIs that need credentials, set `SPECBENCH_API_KEY` or `SPECBENCH_BEARER_TOKEN`. They are sent only where the spec asks for them.

The tools make real calls, including ones that create or delete things. To experiment safely, point `--base-url` at a mock.

**Not supported yet:** file uploads, multipart bodies, and basic or OAuth2 sign-in flows (an existing OAuth2 access token works). Operations with an unsupported body are listed as skipped at startup.

## What's inside

| Folder | What it does |
|---|---|
| `packages/core` | Reads an OpenAPI file into a simple list of operations |
| `packages/generator` | Turns that list into MCP tools and calls the API |
| `packages/ui` | The local web page |
| `examples/petstore-by-hand` | A small MCP server written without a generator, for comparison |

## Development

```sh
npm test
npm run typecheck
npm run mock         # mock Petstore API on http://localhost:4010
npm run m0:inspect   # open the example server in MCP Inspector (run the mock in another terminal)
```
