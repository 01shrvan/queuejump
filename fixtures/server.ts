import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import type { Flow } from "../src/index.ts"
import { apps, type App } from "./apps.ts"

export type Variant = "bug" | "fix"

const helpers = `
  const api = async (kind, value, signal) => { const reply = await fetch("/api/" + kind + "?value=" + encodeURIComponent(value), { signal }); if (!reply.ok) throw new Error("failed"); return reply.json() }
  const save = async (value) => (await fetch("/api/save", { method: "POST", body: value })).json()
  const list = (element, items) => element.replaceChildren(...items.map((item) => Object.assign(document.createElement("li"), { textContent: item })))
  const buttons = (work) => { for (const button of document.querySelectorAll("button")) button.onclick = () => work(button.textContent) }
`

const noise = `
  const clock = document.body.appendChild(document.createElement("p"))
  setInterval(() => { clock.textContent = "Time " + Date.now() }, 70)
  document.body.appendChild(document.createElement("p")).textContent = "Visitor " + Math.floor(Math.random() * 1e6)
`

const page = (app: App, variant: Variant) =>
  `<!doctype html><meta charset="utf-8"><title>${app.name}</title>${app.html}<script type="module">${helpers}${app.shared ?? ""}
${app[variant]}
${app.noisy ? noise : ""}</script>`

export async function startServer(port = 0) {
  const writes: string[] = []
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    const value = url.searchParams.get("value") ?? ""
    const json = (body: unknown, status = 200) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body))
    if (url.pathname === "/api/save") {
      let body = ""
      for await (const chunk of request) body += chunk
      writes.push(body)
      return json({ saved: body })
    }
    if (url.pathname === "/api/list") return json({ items: ["one", "two", "three"].map((item) => `${value} ${item}`) })
    if (url.pathname === "/api/count") return json({ count: value.length * 7 })
    if (url.pathname === "/api/one") return json({ name: value, note: `Details for ${value}` })
    if (url.pathname === "/api/fail") return json({}, 500)
    if (url.pathname.startsWith("/picture/")) {
      const colour = url.pathname.slice(9, -4)
      response.writeHead(200, { "content-type": "image/svg+xml" })
      return response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${colour}"/></svg>`)
    }
    const [, index, variant] = url.pathname.split("/")
    const app = apps[Number(index)]
    if (!app || !index || (variant !== "bug" && variant !== "fix")) return response.writeHead(404).end()
    response.writeHead(200, { "content-type": "text/html" }).end(page(app, variant))
  })
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    writes,
    flow: (app: App, variant: Variant): Flow => ({
      name: `${app.name} (${variant})`,
      start: (browserPage) => browserPage.goto(`${origin}/${apps.indexOf(app)}/${variant}`),
      steps: app.steps,
      allowWrites: app.allowWrites,
    }),
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
}
