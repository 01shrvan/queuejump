# queuejump

Finds web app bugs that only appear when server replies arrive late.

A user searches "sqlite", then changes it to "postgres". If the sqlite reply arrives last, some apps show SQLite results under the word postgres. No error appears, and most tests still pass.

queuejump runs your steps in a real browser, holds back one reply until a later step is done, then checks whether the page went wrong.

## Try it

Not on npm yet. For now, pack it from this repo:

```sh
pnpm install
pnpm pack
```

Then, in your own project:

```sh
pnpm add -D ../queuejump/queuejump-0.1.0.tgz
```

You need Node 22.18 or newer, and Chrome or Playwright's Chromium.

Write the steps in a file, for example `search.flow.ts`:

```ts
import { defineFlow } from "queuejump"

export default defineFlow({
  name: "search",
  start: (page) => page.goto("http://localhost:3000/search"),
  steps: [
    (page) => page.getByRole("searchbox").fill("sqlite"),
    (page) => page.getByRole("searchbox").fill("postgres"),
  ],
})
```

Check it:

```sh
pnpm exec queuejump check search.flow.ts
```

If it finds a bug it exits with code 1 and writes a report page and a JSON file to `queuejump-report`. After you fix the bug, try the same order again:

```sh
pnpm exec queuejump replay queuejump-report/search-1.json search.flow.ts
```

## Inside Playwright tests

```ts
import { test } from "queuejump/playwright"

test("search survives late replies", async ({ queuejump }) => {
  await queuejump.check({
    start: (page) => page.goto("/search"),
    steps: [
      (page) => page.getByRole("searchbox").fill("sqlite"),
      (page) => page.getByRole("searchbox").fill("postgres"),
    ],
  })
})
```

A bug fails the test. An unsure result adds a note and does not fail it.

## Options

| Option | What it does |
|---|---|
| `expect` | Your own rule for a correct page. Return false or throw to fail. When it is set, only this rule decides |
| `allowHosts` | Sites it may open besides localhost. Use only sites you have permission to test |
| `allowWrites` | Lets POST, PUT, PATCH and DELETE requests through. They are blocked before sending by default, including a login in `start` |
| `reads` | Patterns for POST requests that only read data, such as search |
| `ignore` | Patterns for requests to block quietly, such as analytics |
| `settle` | How long the page must stay quiet between steps, in milliseconds. Default 300. If no request is seen, it tries again with 1200, so setting 1200 yourself saves time on apps that wait before they search |

## How it decides

It runs your steps in the normal order three times and ignores whatever changes by itself. Then it tries each late order.

- **Bug:** the page ended with old data, or your rule failed, 3 out of 3 times.
- **Unsure:** the page ended up different, but not clearly wrong.
- **None found:** nothing went wrong in the orders it tried. This is not proof that there are no bugs.

## Limits

- It holds back one reply at a time. Bugs that need two late replies can be missed.
- It changes when replies reach the page, not the order in which the server does the work.
- WebSockets, streamed replies and service workers are not covered.
- A read request that changes data on the server cannot be detected. Use a test database.
- Reports can contain private page content. Check them before sharing.

## Earlier work

The idea comes from research. [AjaxRacer](https://github.com/cs-au-dk/ajaxracer) (2018) found this kind of bug by testing pairs of user actions, and it finds the pairs by itself, which queuejump does not.

## License

MIT
