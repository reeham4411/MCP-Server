# How it works

```mermaid
flowchart LR
  S[OpenAPI spec] --> C[core<br>reads it] --> G[generator<br>makes tools]
  AI[AI or MCP client] <--> G
  G <--> API[The web API]
```

## 1. Reading the spec (`core`)

A spec lists **operations**, such as "GET /pets/{petId}: info for a specific pet". `loadSpec` turns the file into a plain list of them, each with its inputs, body and security rules.

It takes care of the awkward parts:

- **References.** Specs avoid repetition with `$ref`, meaning "see the definition over there". Definitions can refer to themselves, so they are followed only when needed. Expanding everything could go on forever.
- **Several files.** A spec split over many files is combined first.
- **Shared settings.** Inputs, security and servers can be set once for many operations and overridden by one.

## 2. Making the tools (`generator`)

Each operation becomes one tool:

| In the spec | In the tool |
|---|---|
| `operationId`, or method and path when it is missing | Name |
| Summary and description | Description |
| Path, query, header, cookie and body inputs | One flat list of inputs |

If two inputs share a name, the second gets a prefix, such as `body_id`. A body with extra rules, such as "either this or that", stays together as one input called `body`, so the rules are not lost.

An operation that cannot be called yet, such as a file upload, is reported as skipped.

## 3. Using a tool

Example: an AI calls `listPets` with `limit: 5`.

1. **Check.** The input is compared with the spec. `limit: 999` or an invented input is refused here, and the API is never called.
2. **Build the request.** Each input goes where the API expects it: `GET /pets?limit=5`.
3. **Add credentials**, only if the spec asks for them.
4. **Call the API** and return its answer as text.

If something goes wrong, the AI gets a readable error, for example `HTTP 404: no such pet`. It can then correct itself. A crash would teach it nothing.

## Safety

- Credentials are left out of the error messages the server writes, so a key does not reach the AI that way.
- Path inputs are escaped, and `..` is refused, so an input cannot redirect a call to another endpoint.
- Tools are labelled as read-only or destructive, so a client can ask before a risky call.
- Tools make **real** calls. Use a mock API while experimenting.

## Tested on

| Spec | Operations | Tools made |
|---|---|---|
| Petstore (small example) | 3 | 3 |
| GitHub's REST API | 1,307 | 1,306 (one file upload is skipped) |

For GitHub, the tests check that every tool has a valid, unique name. They do not call GitHub itself.
