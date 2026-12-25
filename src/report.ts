import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { forPeople, plural } from "./compare.ts"
import { renderHtml } from "./html.ts"
import type { Difference, Result } from "./types.ts"

const slug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "flow"

const short = (lines: string[]) => forPeople(lines).slice(0, 3).map((line) => line.slice(0, 100))

export function details({ stale, missing, extra }: Difference): string[] {
  const added = extra.filter((line) => !stale.includes(line))
  return [
    ...short(stale).map((line) => `    old data: ${line}`),
    ...short(added).map((line) => `    new:      ${line}`),
    ...short(missing).map((line) => `    missing:  ${line}`),
  ]
}

export async function writeReport(result: Result, folder: string): Promise<string[]> {
  if (result.findings.length === 0) return []
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, `${slug(result.flow)}.html`), renderHtml(result))
  return Promise.all(
    result.findings.map(async (finding, index) => {
      const base = join(folder, `${slug(result.flow)}-${index + 1}`)
      const { screenshot, expected, ...rest } = finding
      await writeFile(
        `${base}.json`,
        JSON.stringify({ flow: result.flow, browser: result.browser, settle: result.settle, platform: process.platform, ...rest }, null, 2),
      )
      return `${base}.json`
    }),
  )
}

export function describe(result: Result, files: string[] = []): string {
  const seconds = (result.milliseconds / 1000).toFixed(1)
  const writes = result.blockedWrites.map((write) => `\n  blocked before it was sent: ${write.slice(0, 120)}`).join("")
  const summary = `${plural(result.requests.length, "request", "requests")}, ${plural(result.schedules, "late order", "late orders")} tried, ${seconds}s${writes}`
  if (result.findings.length === 0) {
    const cancelled = result.skipped.filter((skip) => skip.why === "cancelled").length
    const blocked = result.skipped.length - cancelled
    const notes = [
      cancelled ? `${plural(cancelled, "late reply was", "late replies were")} cancelled by the app` : "",
      blocked ? `${plural(blocked, "order", "orders")} could not happen` : "",
      result.schedules === 0 ? "no replies could be late, so nothing was tested" : "",
    ].filter(Boolean)
    return [`NONE FOUND  ${result.flow}`, `  ${summary}`, ...notes.map((note) => `  ${note}`)].join("\n")
  }
  const blocks = result.findings.map((finding, index) =>
    [
      `${finding.verdict === "bug" ? "BUG" : "UNSURE"}  ${result.flow}`,
      `  The reply to step ${finding.schedule.fromStep + 1} arrived after step ${finding.schedule.afterStep + 1}`,
      `  ${finding.request.method} ${finding.request.url.slice(0, 120)}`,
      `  ${finding.reason}`,
      ...details(finding.difference),
      `  Repeated ${finding.repeated} of ${finding.attempts} times`,
      ...(files[index] ? [`  Saved to ${files[index]}`] : []),
    ].join("\n"),
  )
  const page = files[0]?.replace(/-\d+\.json$/, ".html")
  return [...blocks, `  ${summary}`, ...(page ? [`  Open ${page}`] : [])].join("\n\n")
}
