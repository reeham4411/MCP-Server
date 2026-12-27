# Milestone 0: MCP basics

Write this in your own words before you write the tools. Half a page is enough.

## Reading

- [MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture)
- [MCP tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
- [SDK v2: Tools](https://ts.sdk.modelcontextprotocol.io/v2/servers/tools)
- [SDK v2: stdio](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio)

## Questions to answer

1. What are the host, the client and the server when you use Claude Desktop with this server?
2. How do tools, resources and prompts differ, and who decides when each is used?
3. What does the client send to call a tool, and what comes back?
4. When would you choose stdio, and when Streamable HTTP?
5. Why does a `console.log` in a stdio server break it?
6. What is the difference between a JSON-RPC error and a tool result with `isError: true`? Which can the model learn from?

## My notes

