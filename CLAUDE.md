# Local Console

Local Console helps developers and their coding assistants build and test with AWS on their own machine.
It's a web console and an MCP server for the AWS resources an app uses, with no real AWS account needed.
Today it runs on [Floci](https://github.com/floci-io/floci), an open-source local AWS emulator.

We build it with the help of AI coding assistants. This file is for them, and for anyone else working on
the project. The maintainers review and test every change before it ships.

## Direction

- **Local AWS work comes first.** We ask of every idea: does it help someone build or test with AWS on
  their own machine? Matching the AWS Console page by page matters less.
- **Floci today, maybe others later.** When Floci doesn't support something, we say so instead of faking
  it in the UI, and look for another way together.
- **Main flows always work.** Creating, viewing, editing and deleting come first in every service. The
  links between services (S3 → SNS → SQS → Lambda) matter just as much.
- **Simple over complete.** A small feature that works every time beats a large one full of corner cases.
- **Real-world edge cases only.** We handle what affects normal use. For the rest, a clear error is enough.
- **Safe by default.** The console must never be less safe than running Floci on its own.

## Under the hood

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/images/under-the-hood-dark.svg">
  <img alt="The browser runs the React UI and core/, and calls /aws and /api on the Local Console server. A coding assistant calls /mcp, the MCP server, which uses core/ too. All three reach Floci, which has the AWS APIs on port 4566 and holds all the data." src="docs/public/images/under-the-hood-light.svg">
</picture>

- **The browser speaks AWS.** The UI calls Floci with the regular AWS SDK for JavaScript, through the
  server's `/aws` proxy. One origin means no CORS, and the console sees exactly what your app sees.
- **The server stays thin.** It forwards AWS calls untouched and only adds what AWS has no API for,
  plus the health check that Floci's console contract expects.
- **One core, two front doors.** Every service operation lives in a shared core with no UI code.
  The web UI and the MCP server both call it, so a feature behaves the same whether a person clicks
  it or an assistant calls it.
- **One folder per service.** Each service has its own folder in the core and in the UI; a single
  registry drives the sidebar, the routes and the search.
- **No state of its own.** All data lives in Floci. The console can be stopped, recreated or run as
  Floci's sidecar at any time.
- **Tested against the real thing.** Integration, end-to-end and UI tests drive a running console
  backed by a real Floci, not mocks.

```text
local-console/
├── core/     service operations shared by the UI and the MCP server
├── server/   Node server: /aws proxy, /api extras, /mcp
├── web/      React + Cloudscape UI
├── tests/    suites that run against a running console and Floci
└── docs/     the documentation site
```

## Conventions

This is what we look at in a review. If something isn't on the list, it's only a suggestion.

**Structure**

- AWS operations live in `core/`, with no UI code. The UI and the MCP server both call them.
- The server stays thin and keeps no state.
- Every service has the same layout, in `core/src/services/<id>/` and `web/src/services/<id>/`.
- The rules for an input live in the service's `schemas.ts`, so a form and an MCP tool check the same things.
- A new dependency needs an issue with the `accepted` label.

**UI**

- It's Cloudscape, not restyled. A shared component in `web/src/shared/components/` wins over the plain one.
- CSS is only for what Cloudscape can't do, with the variables in `web/src/shared/Layout.css`.
- Every service has a help panel.
- Deleting a resource or its data asks people to type `delete`, the same word everywhere.
- When we can tell that a linked resource is gone, the link says "(not found)" instead of failing.
- When Floci does something differently from AWS, the page says so.

**MCP tools**

- A tool says it worked only when the change is in Floci. An error says how to fix the call.
- New results use camelCase and come with a `consoleUrl`.
- Secret values only come from the method that asks for them.

**Code and tests**

- Code, comments and the interface are in English.
- Comments use `//`, not `/* */` or `/** */`. Only CSS and JSX (`{/* */}`) are different, since `//` doesn't work there.
- Comments are few, and say why, not what.
- A change comes with a test that fails without it. For a bug, one unit or integration test is enough.
- Integration tests run against a real Floci, and clean up what they create.

**Commits and pull requests**

- One pull request, one thing, with the docs in it when people will use the console differently.
- People commit and contribute, AI tools don't. Using one to write code is fine, but the commits and the
  pull request are yours: no `Co-Authored-By` or "Generated with" lines for a tool.

These make the code easier to look after, but don't hold back a pull request:

- Name your numbers, strings, URLs and paths instead of writing them inside the logic.
- Follow the code around you: its names, its layout, and the helpers that are already there.
- Start a commit title with its type and part, like `fix(sqs): keep the filter after a reload`.

## How we work

- The roadmap shows direction, not promises.
- [CONTRIBUTING.md](CONTRIBUTING.md) has the rest: how to report a bug, run the project, test a change and
  send a pull request.
- The docs are written in English first, and translations are welcome.
