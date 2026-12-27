# Decision log

One short entry per real choice: what I chose, what I turned down, and why.

## Milestone 1

- **Keep `$ref`s instead of expanding them.** Schemas can refer to themselves, so full expansion may never end. We resolve one level when we need it.
- **Pin the GitHub spec to one version and keep it out of git.** It is 14 MB, and results stay comparable only if the file does not change.

## Milestone 2

- **Build tools while running, not as generated code files.** It is easier to debug, and one fix reaches every API.
- **One flat list of inputs per tool.** An agent should not need to know what a path or query parameter is. If two inputs share a name, the second gets a prefix, such as `body_id`.
- **Keep a body whole when it has extra rules**, such as `oneOf`. Flattening it would lose those rules.
- **Refuse inputs that do not exist.** An agent that invents an input gets told, instead of being silently ignored.
- **Send credentials only where the spec asks for them.** GitHub's spec never asks, so its tools run without a token for now. Spotting that kind of gap is a job for the spec doctor in milestone 4.
