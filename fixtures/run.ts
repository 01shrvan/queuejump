import { check, openBrowser, type Result } from "../src/index.ts"
import { apps } from "./apps.ts"
import { startServer, type Variant } from "./server.ts"

const server = await startServer()
const browser = await openBrowser()
const wanted = process.argv.slice(2)
const chosen = apps.filter((app) => wanted.length === 0 || wanted.includes(app.name))
const jobs = chosen.flatMap((app) => (["bug", "fix"] as Variant[]).map((variant) => ({ app, variant })))
const rows: { name: string; variant: Variant; answer: string; result?: Result }[] = []

const worker = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const name = job.app.name
    try {
      const result = await check(browser, server.flow(job.app, job.variant))
      const answer = result.findings.some((finding) => finding.verdict === "bug") ? "bug" : result.findings.length ? "unsure" : "none"
      rows.push({ name, variant: job.variant, answer, result })
    } catch (error) {
      rows.push({ name, variant: job.variant, answer: `error: ${error instanceof Error ? error.message : error}` })
    }
  }
}
await Promise.all([worker(), worker(), worker()])
await browser.close()
await server.close()

rows.sort((a, b) => a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant))
for (const row of rows) {
  const detail = row.result ? `${row.result.schedules} orders, ${row.result.skipped.length} skipped, ${(row.result.milliseconds / 1000).toFixed(1)}s` : ""
  console.log(`${row.name.padEnd(30)} ${row.variant}  ${row.answer.padEnd(7)} ${detail}`)
}
const total = (variant: Variant, answer: string) => rows.filter((row) => row.variant === variant && row.answer === answer).length
const found = total("bug", "bug")
const alarms = total("fix", "bug")
console.log(`\nfound ${found} of ${chosen.length} planted bugs, ${alarms} false alarms on ${chosen.length} correct apps`)
console.log(`unsure: ${total("bug", "unsure")} planted, ${total("fix", "unsure")} correct`)
process.exitCode = found === chosen.length && alarms === 0 ? 0 : 1
