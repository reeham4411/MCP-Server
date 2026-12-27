# Roadmap

A milestone starts only when the previous one's "done when" is true.

- [ ] **0. Hand-written server.** Two Petstore tools, no generator. Done when both can be called in MCP Inspector and I can explain every message it shows.
- [x] **1. Spec loader (`core`).** Load OpenAPI 3.0 and 3.1, resolve references, build a typed model. Done when tests load Petstore and one large spec and the model lists every operation.
- [ ] **2. Minimal generator (`generator`).** One tool per operation, at runtime. Done when an MCP client can use the generated Petstore server against Prism.
- [ ] **3. Benchmark (`bench`).** Hand-checked tasks, an agent, scores. Done when one command prints a score table and two runs give similar numbers.
- [ ] **4. Spec doctor and repair loop (`doctor`).** Lint, rewrite weak descriptions, save as an overlay. Done when scores on held-out tasks rise after repair.
- [ ] **5. Tool layouts.** Flat, grouped, and search plus call. Done when a chart compares accuracy and tokens on a large spec.
- [ ] **6. Hard cases (stretch).** OAuth2, `oneOf`/`anyOf`, uploads, pagination. Done when the bench reports what still fails.
