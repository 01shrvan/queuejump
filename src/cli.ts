#!/usr/bin/env node
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { openBrowser } from "./browser.ts"
import { attempt, check, recordBaseline } from "./check.ts"
import { describe, details, writeReport } from "./report.ts"
import type { Flow, Schedule } from "./types.ts"

const usage = `queuejump check <flow file>
queuejump replay <report file> <flow file>`

async function loadFlow(file: string): Promise<Flow> {
  const module = (await import(pathToFileURL(resolve(file)).href)) as { default?: Flow }
  if (!module.default?.steps) throw new Error(`${file} must export a flow as default`)
  return module.default
}

async function main(args: string[]): Promise<number> {
  const [command, first, second] = args
  if (!first || (command !== "check" && !(command === "replay" && second))) {
    console.log(usage)
    return 2
  }
  const flow = await loadFlow(command === "check" ? first : (second ?? ""))
  const browser = await openBrowser()
  try {
    if (command === "check") {
      const result = await check(browser, flow)
      console.log(describe(result, await writeReport(result, "queuejump-report")))
      return result.findings.some((finding) => finding.verdict === "bug") ? 1 : 0
    }
    const saved = JSON.parse(await readFile(first, "utf8")) as { schedule: Schedule; settle?: number }
    const same = { ...flow, settle: saved.settle ?? flow.settle }
    const replayed = await attempt(browser, same, await recordBaseline(browser, same), saved.schedule)
    if (replayed.outcome === "broken") {
      console.log([`STILL BROKEN  ${flow.name}`, `  ${replayed.reason}`, ...details(replayed.difference)].join("\n"))
      return 1
    }
    if (replayed.outcome === "blocked") {
      console.log(`COULD NOT REPLAY  ${flow.name}\n  The same request did not happen, or a step could not run`)
      return 2
    }
    if (replayed.outcome === "changed") {
      console.log([`UNSURE  ${flow.name}`, `  ${replayed.reason}`, ...details(replayed.difference)].join("\n"))
      return 2
    }
    console.log(`GONE  ${flow.name}\n  ${replayed.outcome === "cancelled" ? "The app now cancels the late request" : "The page is correct in this order"}`)
    return 0
  } finally {
    await browser.close()
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  },
)
