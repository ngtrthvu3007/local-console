# Local Console

Local Console is a web console for [Floci](https://github.com/floci-io/floci), the local AWS emulator.
It lets developers see and change the AWS resources their app uses while coding, without touching a real AWS account.

This project is built with the help of AI coding assistants. This file tells them, and anyone else
working on the project, what it is for and how decisions are made. Every change is reviewed and
tested by the maintainers before it ships.

## Direction

- **Built on Floci.** The console shows what Floci emulates. When Floci doesn't support something,
  we say so clearly instead of faking it in the UI.
- **Local development first.** Features are chosen by how often developers need them while coding
  and testing locally, not by how complete they look next to the AWS console.
- **Main flows always work.** For every service, creating, viewing, editing and deleting its main
  resources comes first. The links between services (S3 → SNS → SQS → Lambda) matter as much as
  each service on its own.
- **Simple over complete.** A small feature that works every time beats a large one full of corner
  cases. We lean on what Floci already provides.
- **Real-world edge cases only.** We handle what affects normal use; for the rest, a clear error is enough.
- **Safe by default.** It's a local tool, so convenience matters, but the console must never be less
  safe than running Floci on its own.

## Under the hood

```mermaid
flowchart TD
  browser["Browser (React UI)"]
  assistant["Coding assistant"]
  subgraph server["Local Console server"]
    aws["/aws<br/>proxy to Floci"]
    api["/api<br/>Redis keys, RabbitMQ, health, config"]
    mcp["/mcp<br/>MCP server"]
  end
  floci["Floci<br/>AWS APIs on :4566"]

  browser --> aws
  browser --> api
  assistant --> mcp
  aws --> floci
  api --> floci
  mcp --> floci
```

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

## How we work

- The roadmap shows direction, not promises.
- Ideas and bug reports come in through issues; we don't take pull requests yet.
- Documentation and user-facing text are written in English.
