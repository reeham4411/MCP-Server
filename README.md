# specbench-mcp

Generate an MCP server from an OpenAPI spec, then measure whether an agent can actually use it.

**Status:** early. It can read an OpenAPI 3.0 or 3.1 file and list everything the API can do. Next is turning that list into MCP tools. See the [roadmap](docs/ROADMAP.md).

## Try it

Requires Node 24.18 or newer.

```sh
npm install
npm run specs:fetch   # optional: download GitHub's spec (14 MB, 1,307 operations)
npm run ui            # open http://localhost:4000
```

## What's inside

| Folder | What it does |
|---|---|
| `packages/core` | Reads an OpenAPI file into a simple list of operations |
| `packages/ui` | The local web page |
| `examples/petstore-by-hand` | A small MCP server written without a generator, for comparison |

## Development

```sh
npm test
npm run typecheck
npm run mock         # mock Petstore API on http://localhost:4010
npm run m0:inspect   # open the example server in MCP Inspector (run the mock in another terminal)
```
