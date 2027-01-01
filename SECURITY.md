# Security Policy

## Supported versions

Only the latest release gets security fixes.

## Report a vulnerability

Report it privately at <https://github.com/ngtrthvu3007/local-console/security/advisories/new>. Do not open a public issue.

## Scope

Local Console is a local development tool with no authentication. It is meant to run on your own machine next to Floci, not to be exposed to a network.

The console must never be less safe than running Floci on its own. A way for another website, another machine or another user to reach Floci or your data through the console is in scope.

The AI service on port `3702` is in scope too. It has no login, the compose file publishes it on `127.0.0.1` only, and it refuses every request with an `Origin` header. A browser sends that header with every POST, so web pages can't use the Bedrock API there. A GET can come without it, and gets no more than the service's version and mode. A way around any of these limits is in scope.

Vulnerabilities in Floci itself go to the [Floci project](https://github.com/floci-io/floci).
