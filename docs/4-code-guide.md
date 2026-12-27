# Code guide

```
packages/core        reads a spec
packages/generator   makes the tools and calls the API
packages/ui          the local web page
examples/            a server written by hand, for comparison
specs/               the API descriptions used here
notes/               learning notes and the decision log
```

`ui` uses `generator`, and `generator` uses `core`. Never the other way round.

## Where to look

| File | Job |
|---|---|
| [core/src/model.ts](../packages/core/src/model.ts) | The shape of an API after reading. **Start here** |
| [core/src/load-spec.ts](../packages/core/src/load-spec.ts) | Reads a file into that shape |
| [core/src/resolve-ref.ts](../packages/core/src/resolve-ref.ts) | Follows `$ref`s |
| [generator/src/build-tools.ts](../packages/generator/src/build-tools.ts) | Names, descriptions and inputs of each tool |
| [generator/src/input-schema.ts](../packages/generator/src/input-schema.ts) | Turns the spec's schemas into standard JSON Schema |
| [generator/src/build-request.ts](../packages/generator/src/build-request.ts) | Turns tool inputs into a web request |
| [generator/src/auth.ts](../packages/generator/src/auth.ts) | Adds credentials |
| [generator/src/server.ts](../packages/generator/src/server.ts) | The MCP server: receives calls and returns answers |
| [generator/src/main.ts](../packages/generator/src/main.ts) | The command that starts it |
| [ui/src/server.ts](../packages/ui/src/server.ts) | Serves the page |
| [ui/public/app.js](../packages/ui/public/app.js) | What happens in the browser |

## Following one call

An AI calls `showPetById` with `petId: "3"`:

1. `server.ts`: the MCP library checks the input, then `callOperation` runs.
2. `build-request.ts`: `buildRequest` produces `GET /pets/3`.
3. `auth.ts`: `addAuth` adds credentials if the spec asks for them.
4. `server.ts`: sends the request, and returns the answer or a readable error.

## Making a change

```sh
npm test             # all tests
npm run typecheck    # finds type mistakes
```

Tests sit next to the code, in each package's `test` folder. They use small stand-in APIs on your own computer, so they need no internet or keys. The GitHub tests run only after `npm run specs:fetch`, and show as skipped otherwise.

Commit messages start with the kind of change: `feat`, `fix`, `docs`, `test` or `chore`.
