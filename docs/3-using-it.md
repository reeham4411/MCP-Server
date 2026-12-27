# Using it

You need [Node.js](https://nodejs.org) 24.18 or newer.

```sh
npm install
```

## The web page

```sh
npm run ui
```

Open http://localhost:4000. Press `Ctrl+C` in the terminal to stop it.

| Tab | What it shows |
|---|---|
| Step 0: Use a tool | Two tools written by hand, and each step of a call |
| Step 1: Read an API | Everything an API can do |
| Step 2: Make the tools | The tools made from it. You can try the Petstore ones on a pretend pet shop |

To add GitHub's API to the list, run `npm run specs:fetch` once (14 MB). To add your own, put its `.yaml` or `.json` file in the `specs` folder and reload the page.

## With an MCP client

The server is started by the client, using this command:

```sh
node packages/generator/src/main.ts specs/petstore.yaml --base-url http://localhost:4010
```

Many clients take a configuration like this one. Use full paths:

```json
{
  "mcpServers": {
    "petstore": {
      "command": "node",
      "args": [
        "C:/path/to/MCP-Server/packages/generator/src/main.ts",
        "C:/path/to/MCP-Server/specs/petstore.yaml",
        "--base-url",
        "http://localhost:4010"
      ]
    }
  }
}
```

This example needs the mock API, which you start with `npm run mock` in another terminal. For a real API, leave out `--base-url` if the spec contains a full web address.

### Credentials for the API

Set these as environment variables for the server:

| Variable | Used for |
|---|---|
| `SPECBENCH_API_KEY` | API keys |
| `SPECBENCH_BEARER_TOKEN` | Bearer tokens, and OAuth2 access tokens you already have |

They are sent only where the spec asks for them. Some specs never do, GitHub's included, and then no credentials are sent.

## Gemini key for the benchmark

The benchmark is not built yet, but the key can be set up now.

1. Create a key in [Google AI Studio](https://aistudio.google.com/api-keys).
2. Copy `.env.example` to a new file called `.env`, and put the key after `GEMINI_API_KEY=`.
3. Run `npm run key:check`.

`.env` is ignored by git. Never put a key in any other file, a commit or a chat.

On the free tier, Google may use what you send to improve its products, so use only test data. Free use is also limited per minute and per day. Your own limits are shown in [AI Studio](https://aistudio.google.com/rate-limit).

## Common problems

| Problem | Fix |
|---|---|
| The terminal seems stuck after `npm run ui` or `npm run mock` | It is running and waiting. Open a second terminal for other commands |
| `Could not start on port 4000` | The page is already running somewhere. Stop it with `Ctrl+C` |
| `is not a full web address` | The spec has no usable address. Add `--base-url` |
| `Vitest failed to find the runner` on Windows | Use `npm test`, not `npx vitest` |
| The mock returns names like `"string"` | Expected. The mock invents values of the right type |
