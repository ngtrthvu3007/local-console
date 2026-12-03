---
title: "Versioning & releases"
description: "How Local Console numbers its versions, what each kind of release means for your setup, which Floci versions are supported and which image tags to use."
---

# Versioning & releases

Local Console follows [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`. The rule we use is simple: **will you have to change your setup to keep things working?**

| Release               | What changes                                                                                                                                       | What you need to do                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Patch** (1.0.**1**) | Bug fixes, security fixes, dependency updates                                                                                                      | Nothing. Pull the new image.                                                    |
| **Minor** (1.**1**.0) | New services, new MCP tools, support for a newer Floci, new optional settings                                                                      | Nothing. Read the [announcement](./announcements) to see what's new.            |
| **Major** (**2**.0.0) | Something you rely on changes: a renamed or removed setting, a new default port, a removed or renamed MCP tool, dropped support for an older Floci | Read the announcement before upgrading. It lists every change and how to adapt. |

## When we release

- **Patch** releases go out as soon as a fix is ready, especially for security issues.
- **Minor** and **major** releases go out when a set of features is done. There's no fixed schedule.
- Every release passes the full test suite against a real Floci first.
- Docs-only changes don't need a release: the site updates on its own.

Before a bigger release we may publish a release candidate, such as `1.2.0-rc.1`, for early testing. Release candidates never move the `latest` tag.

## Image tags

| Tag      | Moves when         | Use it if                                               |
| -------- | ------------------ | ------------------------------------------------------- |
| `1.0.0`  | Never              | You want an exact version that never changes under you. |
| `1.0`    | Every patch of 1.0 | You want fixes but no new features.                     |
| `latest` | Every release      | You're happy to always run the newest version.          |

All tags are published for `linux/amd64` and `linux/arm64`.

## Supported Floci versions

Each release is tested against one Floci version, the one in the [Quick start](./guide/getting-started#run-with-docker-compose) compose file. Other versions often work too, but that's the one we guarantee. Any change to the supported Floci version is called out in the [announcements](./announcements).

## Deprecations

If something is going away, we say so in the announcements at least one minor release before it's removed. It's only removed in a major release.
