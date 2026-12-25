import { forPeople, plural } from "./compare.ts"
import type { Finding, Result } from "./types.ts"

const safe = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

const picture = (image: Buffer | undefined, caption: string, late: boolean) =>
  image
    ? `<figure${late ? ' class="late"' : ""}><figcaption>${caption}</figcaption><img alt="${caption}" src="data:image/png;base64,${image.toString("base64")}"></figure>`
    : ""

const lines = (title: string, items: string[]) =>
  items.length
    ? `<section><h3>${title}</h3><ul>${forPeople(items).slice(0, 8).map((item) => `<li>${safe(item.slice(0, 200))}</li>`).join("")}</ul>${items.length > 8 ? `<p class="quiet">and ${items.length - 8} more</p>` : ""}</section>`
    : ""

function queue({ schedule }: Finding): string {
  const steps = schedule.afterStep + 1
  const row = 34
  const start = (step: number) => 90 + step * (420 / steps)
  const end = (step: number) => (step === schedule.fromStep ? 600 : start(step) + 70)
  const rows = Array.from({ length: steps }, (_, step) => {
    const late = step === schedule.fromStep
    const y = 22 + step * row
    return `<g class="${late ? "late" : "normal"}"><text x="0" y="${y + 4}">step ${step + 1}</text><line x1="${start(step)}" y1="${y}" x2="${end(step)}" y2="${y}"/><circle cx="${start(step)}" cy="${y}" r="3"/><rect x="${end(step) - 5}" y="${y - 5}" width="10" height="10"/>${late ? `<text x="${end(step) + 14}" y="${y + 4}">late reply</text>` : ""}</g>`
  })
  const label = `The reply to step ${schedule.fromStep + 1} arrived after step ${schedule.afterStep + 1}`
  return `<svg class="queue" viewBox="0 0 740 ${steps * row + 12}" role="img" aria-label="${label}">${rows.join("")}</svg>`
}

function entry(finding: Finding): string {
  const { difference, schedule, request } = finding
  const added = difference.extra.filter((line) => !difference.stale.includes(line))
  return `<article>
<p class="verdict ${finding.verdict}">${finding.verdict === "bug" ? "Bug" : "Unsure"} <span>${finding.repeated} of ${finding.attempts} times</span></p>
<h2>The reply to step ${schedule.fromStep + 1} arrived after step ${schedule.afterStep + 1}</h2>
<p>${safe(finding.reason)}.</p>
${queue(finding)}
<p class="request">${safe(`${request.method} ${request.url}`)}</p>
<div class="pictures">${picture(finding.expected, "Normal order", false)}${picture(finding.screenshot, "Late reply", true)}</div>
<div class="lines">${lines("Old data on the page", difference.stale)}${lines("Missing", difference.missing)}${lines("New", added)}</div>
</article>`
}

const style = `
:root { --sheet: #f7f8f8; --ink: #1b2430; --soft: #66717e; --rule: #d9dee2; --late: #c8401a }
* { box-sizing: border-box }
body { margin: 0; background: var(--sheet); color: var(--ink); font: 15px/1.55 Charter, "Sitka Text", Cambria, serif }
main { max-width: 860px; margin: 0 auto; padding: 56px 24px 96px }
h1 { font-size: 26px; font-weight: 600; margin: 0 0 4px; text-wrap: balance }
h2 { font-size: 20px; font-weight: 600; margin: 4px 0 6px; text-wrap: balance }
h3 { font-size: 14px; font-weight: 600; margin: 0 0 6px }
p { margin: 0 0 12px }
.quiet, figcaption { color: var(--soft); font-size: 13px }
article { border-top: 1px solid var(--rule); margin-top: 40px; padding-top: 28px }
.verdict { margin: 0; font-weight: 600 }
.verdict.bug { color: var(--late) }
.verdict span { color: var(--soft); font-weight: 400 }
.queue { display: block; width: 100%; margin: 24px 0 }
.queue text { font: 13px Charter, "Sitka Text", Cambria, serif; fill: var(--soft) }
@media (max-width: 600px) { .queue text { font-size: 24px } }
.queue line { stroke: var(--ink); stroke-width: 1.5 }
.queue circle, .queue rect { fill: var(--ink) }
.queue .late line { stroke: var(--late) }
.queue .late circle, .queue .late rect, .queue .late text { fill: var(--late) }
.request { font: 12px/1.5 Consolas, Menlo, monospace; overflow-wrap: anywhere; color: var(--soft) }
.pictures, .lines { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 20px; margin-top: 24px }
figure { margin: 0 }
figcaption { margin-bottom: 6px }
.late figcaption { color: var(--late) }
img { display: block; width: 100%; border: 1px solid var(--rule) }
figure.late img { border-color: var(--late) }
ul { margin: 0; padding: 0; list-style: none }
li { padding: 5px 0; border-top: 1px solid var(--rule); font-size: 13px; overflow-wrap: anywhere }
footer { border-top: 1px solid var(--rule); margin-top: 48px; padding-top: 16px }
`

export function renderHtml(result: Result): string {
  const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M1 5h8M1 11h13' stroke='%23c8401a' stroke-width='3'/%3E%3C/svg%3E"
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${safe(result.flow)} | queuejump</title><link rel="icon" href="${icon}"><style>${style}</style></head>
<body><main><h1>${safe(result.flow)}</h1>
<p class="quiet">${plural(result.requests.length, "request", "requests")}, ${plural(result.schedules, "late order", "late orders")} tried, ${(result.milliseconds / 1000).toFixed(1)} seconds, browser ${safe(result.browser)}</p>
${result.findings.map(entry).join("\n")}
<footer class="quiet"><p>One reply was held back and released later. The whole reply was stored first, redirects were already followed, and the HTTP cache and service workers were off, so this is close to a slow network but not identical.</p><p>This file can contain private page content. Check it before you share it.</p></footer>
</main></body></html>`
}
