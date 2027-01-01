# Contributing

Thanks for taking the time to look at this. Local Console is a small project, and every bit helps: a bug report, an idea, a 👍, a typo fix, a translation. Nothing is too small to send.

- [Found a bug or have an idea?](#found-a-bug-or-have-an-idea)
- [How we decide](#how-we-decide)
- [Want to send code?](#want-to-send-code)
- [Want to translate the docs?](#want-to-translate-the-docs)
- [Run it on your machine](#run-it-on-your-machine)
- [Test your change](#test-your-change)
- [Add a service](#add-a-service)
- [Thank you](#thank-you)

We use English for issues, PRs and code, so more people can follow along. We'd like this to be a friendly place for everyone, and our short [Code of Conduct](CODE_OF_CONDUCT.md) says how we try to keep it that way.

If you found a security problem, [SECURITY.md](SECURITY.md) has a private way to reach us, so it can be fixed before it's public.

## Found a bug or have an idea?

A quick look at these first may save you some time:

1. [Troubleshooting](https://ngtrthvu3007.github.io/local-console/guide/troubleshooting) and [Known limitations](https://ngtrthvu3007.github.io/local-console/guide/limitations) may already have the answer.
2. Someone may have [opened the same issue](https://github.com/ngtrthvu3007/local-console/issues?q=is%3Aissue). If so, a 👍 on it is all we need: it shows us how many people are waiting, and helps us decide what to do first. If your case is a bit different, a comment there helps too.

Nothing there? [Open an issue](https://github.com/ngtrthvu3007/local-console/issues/new/choose) and tell us about it. You don't need to know the cause or the fix, that part is on us.

- **A bug:** some bugs come from [Floci](https://github.com/floci-io/floci) itself. If you're not sure which one it is, open it here and we'll help find out.
- **An idea:** it helps us a lot to know what you're trying to do and when you'd use it, especially with an example from a real project. You don't need to know how to build it, or whether Floci supports it.
- **A change to how something looks:** we usually keep things as they are, so people find them where they expect. If something is hard to use, tell us what gets in your way. It's easier for us to say yes when the change follows [Cloudscape](https://cloudscape.design) and works the same on every page.
- **Anything else,** like a question or some feedback: open a blank issue and write it your way.

We try to answer as fast as we can, often the same day, or in 2 to 3 days.

## How we decide

For a new idea, we ask one thing: **does it help someone build or test with AWS on their own machine?** If it does, we'd like to find a way to make it happen. How to build it is something we work out together in the issue, so you don't need a plan or a design.

We decide in the issue itself, so anyone can read why. If it's a yes, we write down what to change and add the `accepted` label. If it's a no, or not now, we say why. Sometimes the reason is only that we're two people and couldn't look after it well. You're welcome to disagree: we can miss things too, and a real use case can change our mind.

## Want to send code?

### Do I need an issue first?

| What you're doing                                          | Issue first?               |
| ---------------------------------------------------------- | -------------------------- |
| Fixing a bug, a typo or the docs, or translating them      | No, a PR is fine           |
| Adding something, or changing how something works or looks | Yes, one that's `accepted` |
| Adding a dependency                                        | Yes, one that's `accepted` |

The issue comes first so nobody spends a weekend on something we can't take. An `accepted` issue that nobody is assigned to is open to everyone, not only the person who opened it. Leave a comment and we'll assign it to you, so two people don't end up doing the same work. Life gets busy, so after 14 quiet days we'll check in, and if we don't hear back we may let someone else try.

### Send your PR

1. Fork the repo and make a branch from `dev`. GitHub only copies `main` by default, so untick **Copy the `main` branch only** when you fork.
2. Make your change and add a test. Small PRs about one thing are the easiest for us to review.
3. If people will use the console differently, change the [docs](#which-docs-to-update) in the same PR.
4. Open the PR to **`dev`**, not `main`, and fill in the template.

On your first PR, GitHub waits for one of us to start the checks. We also run the integration tests for you. Once everything passes and one of us has reviewed it, we merge it. Before that, we look at a few things:

- **The checks are green.** You can [run them yourself](#test-your-change) before you push.
- **It follows the [conventions](CLAUDE.md#conventions).** We can help with those. Anything else we say about style is a suggestion.
- **It has a test** that fails without your change. For a bug, one is enough.
- **It works,** with no bug we know of.
- **A new feature comes with its docs.** For a bug fix, we can add them for you.

If something is missing, we'll tell you and help you get there. Can't finish it? That's fine. If it's a good start, we may finish it ourselves and keep your commits in it.

If a PR does more than its issue, or changes how something works without one, we may ask you to split it or open an issue before we review the code.

**A bot reviews your PR too.** It looks for missing tests, docs or issues, and for code that doesn't follow the conventions. It can be wrong, so it only warns and never blocks a merge. If a warning doesn't fit, just say why. The same goes for our comments, and a maintainer makes the final call.

If you like one of its suggestions, make the change yourself: its commit button adds the bot as an author, and a check turns red.

**Using AI to write code?** So do we. We only ask that you've tried the change yourself and can talk about it with us. One rule we keep for ourselves too: AI tools don't commit and aren't contributors here, people are. So the commits and the PR come from you, in your name, without lines like `Co-Authored-By: Claude`.

You may see us merge our own PRs without an issue or a review. We plan that work together, and every release is tested in full before it goes out.

### Which docs to update

| You changed                              | Update                        |
| ---------------------------------------- | ----------------------------- |
| A service page                           | `docs/services/<service>.md`  |
| An MCP tool                              | `docs/guide/mcp.md`           |
| A setting                                | `docs/guide/configuration.md` |
| The search, the sidebar, tables          | `docs/guide/console.md`       |
| Something that can't be done, or now can | `docs/guide/limitations.md`   |
| Nothing, it now works like the docs say  | No docs needed                |

Not sure what to write? Send the PR anyway and we'll help.

A few files speak for the project as a whole, so we look after them ourselves: `README.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `ROADMAP.md`, `LICENSE`, `docs/announcements.md`, `docs/contributing.md`, `.coderabbit.yaml` and everything in `.github/`. Spotted something wrong in one of them? Tell us in an issue and we'll fix it, with thanks. If a PR changes one by accident, a check turns red. Take that change out and you're good to go.

## Want to translate the docs?

We'd be grateful, since we can't do this well on our own. Send a PR whenever you like, no issue needed. Even one page helps, and Getting started is a good one to begin with. For a new language, put the pages in `docs/<language>/`, like `docs/vi/`, and we'll set up the rest of the site.

We write in English first, so a translation can fall a bit behind. Fixes and updates are welcome too.

## Run it on your machine

You need [Docker](https://docs.docker.com/get-started/get-docker/) and Node.js 26 or newer.

```bash
npm ci
docker compose up -d floci
```

Start the server:

```bash
npm run dev:server
```

And in another terminal, the UI:

```bash
npm run dev:web
```

Open <http://localhost:5173>. Save a file and the page updates by itself.

Working on the AI service too? Start it in a third terminal:

```bash
npm run dev:ai
```

It listens on port 3702, only on your machine, and `dev:server` sends `/api/ai` to it.

**npm says your version is too old?** Versions before 11.6.1 drop lines from `package-lock.json` that other computers need, so we stop those. The npm that comes with Node.js 26 is fine.

Where things are:

| Folder    | What's inside                                                |
| --------- | ------------------------------------------------------------ |
| `core/`   | All the calls to AWS. The UI and the MCP server both use it  |
| `server/` | A small Node server, with the MCP server in it               |
| `web/`    | The UI, in React and [Cloudscape](https://cloudscape.design) |
| `ai/`     | The AI service: answers Amazon Bedrock calls on port 3702    |
| `tests/`  | Tests that run on a real console and a real Floci            |
| `docs/`   | The docs site. See it with `npm run docs:dev`                |

[CLAUDE.md](CLAUDE.md) has the bigger picture, for people as much as for AI tools.

## Test your change

These run on every PR. Running them first can save you a round trip:

```bash
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
npm run bundle -w tests
npm run docs:build
```

Format check is red? `npm run format` fixes it for you.

Changed something that talks to Floci? Run the tests for that service too. Stop `dev:server` first, because they need the whole thing running on port 3701:

```bash
docker compose up --build -d
npm run test:it -w tests -- sqs
```

Swap `sqs` for your service. The tests clean up after themselves. To go back to `dev:server`, free the port with `docker compose stop console`.

Changed the AI service? Its integration tests need the compose profile `ai`. Stop `dev:server` and `dev:ai` first, and add this line to `.env`, so that Lambda functions in Floci call the AI service:

```sh
AI_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702
```

Then run:

```bash
docker compose --profile ai up --build -d
npm run test:it -w tests
```

To go back, `docker compose stop console ai` frees both ports. Then remove that line from `.env` and run `docker compose up -d floci`, or Lambda functions in Floci keep calling the stopped AI service.

For a UI change, a screenshot in the PR helps us a lot.

## Add a service

This one starts from an `accepted` issue. The easiest way is to follow how another service does it, and SNS is a good example.

1. **The AWS calls:** `core/src/services/<id>/`, and their tests in `core/test/services/<id>/`.
2. **The pages:** `web/src/services/<id>/`. Add the service to `web/src/registry.ts` and it shows up in the sidebar and the search.
3. **The MCP tools:** `server/src/mcp/tools/<id>.ts`. Add them to `registry.ts` and `services.ts` in `server/src/mcp/`.
4. **Tests on a real Floci:** `tests/it/<id>.test.ts`.
5. **The docs:** `docs/services/<id>.md`, a row in `docs/services/index.md`, a line in `docs/.vitepress/config.mts`, and the tools in `docs/guide/mcp.md`. We add it to the README.

That's a lot for one PR, so feel free to split it, for example the AWS calls and the pages first. If you get stuck, ask in the issue.

## Thank you

Your work stays yours: we keep your name on your commits when we merge them. The release notes also thank everyone who helped with that release by name, for code, docs and translations, and for the reports and ideas that led to a change. Prefer not to be named? Tell us and we'll leave it out.

## License

Local Console uses the [MIT License](LICENSE). The code you send uses it too.
