# specbench-mcp

Generate an MCP server from an OpenAPI spec, then measure whether an agent can actually use it.

**Status:** early. Milestone 0, a hand-written Petstore server, is in progress. See the [roadmap](docs/ROADMAP.md).

## Setup

Requires Node 24.18 or newer.

```sh
npm install
npm test             # acceptance tests
npm run typecheck
npm run mock         # mock Petstore API on http://localhost:4010
npm run m0:inspect   # open the hand-written server in MCP Inspector (run the mock in another terminal)
```
