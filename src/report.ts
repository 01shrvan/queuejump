import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Difference, Result } from "./types.ts"

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

const short = (lines: string[]) => lines.slice(0, 3).map((line) => line.slice(0, 100))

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
  return Promise.all(
    result.findings.map(async (finding, index) => {
      const base = join(folder, `${slug(result.flow)}-${index + 1}`)
      const { screenshot, ...rest } = finding
      if (screenshot) await writeFile(`${base}.png`, screenshot)
      await writeFile(
        `${base}.json`,
        JSON.stringify({ flow: result.flow, browser: result.browser, platform: process.platform, ...rest }, null, 2),
      )
      return `${base}.json`
    }),
  )
}

export function describe(result: Result, files: string[]): string {
  const seconds = (result.milliseconds / 1000).toFixed(1)
  const summary = `${result.requests.length} requests, ${result.schedules} late orders tried, ${seconds}s`
  if (result.findings.length === 0) {
    const cancelled = result.skipped.filter((skip) => skip.why === "cancelled").length
    const blocked = result.skipped.length - cancelled
    const notes = [
      cancelled ? `${cancelled} late replies were cancelled by the app` : "",
      blocked ? `${blocked} orders could not happen` : "",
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
      `  Saved to ${files[index] ?? "nowhere"}`,
    ].join("\n"),
  )
  return [...blocks, `  ${summary}`].join("\n\n")
}
