import type { Page } from "playwright-core"
import type { Step } from "../src/index.ts"

export interface App {
  name: string
  html: string
  shared?: string
  bug: string
  fix: string
  steps: Step[]
  noisy?: boolean
  allowWrites?: boolean
}

const click = (name: string): Step => (page: Page) => page.getByRole("button", { name, exact: true }).click()
const type = (text: string): Step => (page: Page) => page.getByRole("textbox").fill(text)

export const apps: App[] = [
  {
    name: "search",
    html: `<input id="q" type="text"><ul id="out"></ul>`,
    bug: `q.oninput = async () => list(out, (await api("list", q.value)).items)`,
    fix: `let turn = 0
      q.oninput = async () => { const mine = ++turn; const data = await api("list", q.value); if (mine === turn) list(out, data.items) }`,
    steps: [type("sqlite"), type("postgres")],
  },
  {
    name: "debounced search",
    html: `<input id="q" type="text"><ul id="out"></ul>`,
    shared: `let timer; const later = (work) => { clearTimeout(timer); timer = setTimeout(work, 200) }`,
    bug: `q.oninput = () => later(async () => list(out, (await api("list", q.value)).items))`,
    fix: `q.oninput = () => later(async () => { const asked = q.value; const data = await api("list", asked); if (asked === q.value) list(out, data.items) })`,
    steps: [type("cats"), type("dogs")],
    noisy: true,
  },
  {
    name: "tabs",
    html: `<button>Orders</button><button>Refunds</button><h2 id="title"></h2><ul id="out"></ul>`,
    bug: `buttons((name) => { title.textContent = name; api("list", name).then((data) => list(out, data.items)) })`,
    fix: `let control
      buttons((name) => { control?.abort(); control = new AbortController(); title.textContent = name
        api("list", name, control.signal).then((data) => list(out, data.items)).catch(() => {}) })`,
    steps: [click("Orders"), click("Refunds")],
  },
  {
    name: "customer page",
    html: `<button>Asha</button><button>Ravi</button><h1 id="who"></h1><p id="out"></p>`,
    bug: `buttons((name) => { history.pushState({}, "", "?id=" + name); api("one", name).then((data) => { who.textContent = data.name; out.textContent = data.note }) })`,
    fix: `buttons((name) => { history.pushState({}, "", "?id=" + name); api("one", name).then((data) => {
        if (new URLSearchParams(location.search).get("id") !== name) return
        who.textContent = data.name; out.textContent = data.note }) })`,
    steps: [click("Asha"), click("Ravi")],
    noisy: true,
  },
  {
    name: "filter and page",
    html: `<button>Next page</button><button>Only paid</button><p id="state"></p><ul id="out"></ul>`,
    shared: `const view = { page: 1, filter: "all" }; const change = (name) => { if (name === "Next page") view.page++; else { view.filter = "paid"; view.page = 1 } state.textContent = view.filter + " page " + view.page }`,
    bug: `buttons(async (name) => { change(name); list(out, (await api("list", view.filter + view.page)).items) })`,
    fix: `let turn = 0
      buttons(async (name) => { change(name); const mine = ++turn; const data = await api("list", view.filter + view.page); if (mine === turn) list(out, data.items) })`,
    steps: [click("Next page"), click("Only paid")],
  },
  {
    name: "old error on new result",
    html: `<button>Broken report</button><button>Good report</button><p id="out"></p>`,
    bug: `buttons((name) => api(name === "Broken report" ? "fail" : "one", name).then((data) => { out.textContent = data.note }).catch(() => { out.textContent = "Could not load the report" }))`,
    fix: `let last
      buttons((name) => { last = name; api(name === "Broken report" ? "fail" : "one", name).then((data) => { if (last === name) out.textContent = data.note }).catch(() => { if (last === name) out.textContent = "Could not load the report" }) })`,
    steps: [click("Broken report"), click("Good report")],
  },
  {
    name: "result count",
    html: `<button>Shoes</button><button>Bags</button><p id="total"></p><ul id="out"></ul>`,
    shared: `let turn = 0`,
    bug: `buttons((name) => { const mine = ++turn; api("list", name).then((data) => { if (mine === turn) list(out, data.items) }); api("count", name).then((data) => { total.textContent = data.count + " in " + name }) })`,
    fix: `buttons((name) => { const mine = ++turn; api("list", name).then((data) => { if (mine === turn) list(out, data.items) }); api("count", name).then((data) => { if (mine === turn) total.textContent = data.count + " in " + name }) })`,
    steps: [click("Shoes"), click("Bags")],
  },
  {
    name: "cache under the wrong key",
    html: `<button>Delhi</button><button>Pune</button><button>Show</button><ul id="out"></ul>`,
    shared: `const cache = {}; let current`,
    bug: `buttons(async (name) => { if (name === "Show") return list(out, cache[current] ?? []); current = name; const data = await api("list", name); cache[current] = data.items })`,
    fix: `buttons(async (name) => { if (name === "Show") return list(out, cache[current] ?? []); current = name; const data = await api("list", name); cache[name] = data.items })`,
    steps: [click("Delhi"), click("Pune"), click("Show")],
  },
  {
    name: "load more after changing list",
    html: `<button>Load more</button><button>Archive</button><ul id="out"><li>inbox first</li></ul>`,
    shared: `let folder = "inbox"; const add = (items) => { for (const item of items) out.append(Object.assign(document.createElement("li"), { textContent: item })) }`,
    bug: `buttons(async (name) => { if (name === "Archive") { folder = "archive"; list(out, []) } add((await api("list", folder)).items) })`,
    fix: `buttons(async (name) => { if (name === "Archive") { folder = "archive"; list(out, []) } const asked = folder; const data = await api("list", asked); if (asked === folder) add(data.items) })`,
    steps: [click("Load more"), click("Archive")],
  },
  {
    name: "autosave",
    html: `<input id="note" type="text"><p id="status"></p>`,
    bug: `note.oninput = async () => { const data = await save(note.value); note.value = data.saved; status.textContent = "Saved" }`,
    fix: `note.oninput = async () => { await save(note.value); status.textContent = "Saved" }`,
    steps: [type("first draft"), type("second draft")],
    allowWrites: true,
  },
  {
    name: "like button",
    html: `<button id="like">Toggle</button><p id="out">not liked</p>`,
    shared: `let liked = false`,
    bug: `like.onclick = async () => { liked = !liked; const data = await save(liked ? "liked" : "not liked"); out.textContent = data.saved }`,
    fix: `let turn = 0
      like.onclick = async () => { liked = !liked; const mine = ++turn; const data = await save(liked ? "liked" : "not liked"); if (mine === turn) out.textContent = data.saved }`,
    steps: [click("Toggle"), click("Toggle"), click("Toggle")],
    allowWrites: true,
  },
  {
    name: "reply that asks for more",
    html: `<button>Team A</button><button>Team B</button><p id="out"></p>`,
    bug: `buttons(async (name) => { const team = await api("one", name); const detail = await api("one", team.name + " captain"); out.textContent = detail.note })`,
    fix: `let turn = 0
      buttons(async (name) => { const mine = ++turn; const team = await api("one", name); if (mine !== turn) return; const detail = await api("one", team.name + " captain"); if (mine === turn) out.textContent = detail.note })`,
    steps: [click("Team A"), click("Team B")],
    noisy: true,
  },
  {
    name: "slow request that retries",
    html: `<button>North</button><button>South</button><ul id="out"></ul>`,
    shared: `const retrying = async (name) => { try { return await api("list", name, AbortSignal.timeout(500)) } catch { return api("list", name) } }`,
    bug: `buttons(async (name) => list(out, (await retrying(name)).items))`,
    fix: `let turn = 0
      buttons(async (name) => { const mine = ++turn; const data = await retrying(name); if (mine === turn) list(out, data.items) })`,
    steps: [click("North"), click("South")],
  },
  {
    name: "sort order",
    html: `<button>Cheapest</button><button>Newest</button><ul id="out"></ul>`,
    shared: `const show = (name, data) => list(out, (name === "Cheapest" ? data.items : data.items.toReversed()).map((item) => item.split(" ").at(-1)))`,
    bug: `buttons(async (name) => show(name, await api("list", name)))`,
    fix: `let turn = 0
      buttons(async (name) => { const mine = ++turn; const data = await api("list", name); if (mine === turn) show(name, data) })`,
    steps: [click("Cheapest"), click("Newest")],
  },
  {
    name: "pay button state",
    html: `<button>Unpaid order</button><button>Paid order</button><input id="pay" type="button" value="Pay now" disabled>`,
    bug: `buttons(async (name) => { pay.disabled = (await api("one", name)).name !== "Unpaid order" })`,
    fix: `let turn = 0
      buttons(async (name) => { const mine = ++turn; const data = await api("one", name); if (mine === turn) pay.disabled = data.name !== "Unpaid order" })`,
    steps: [click("Unpaid order"), click("Paid order")],
  },
  {
    name: "product picture",
    html: `<button>Red shirt</button><button>Blue shirt</button><h2 id="title"></h2><img id="photo" alt="product" width="40" height="40">`,
    shared: `const draw = (name) => "/picture/" + name.split(" ")[0].toLowerCase() + ".svg"`,
    bug: `buttons(async (name) => { title.textContent = name; photo.src = draw((await api("one", name)).name) })`,
    fix: `let turn = 0
      buttons(async (name) => { const mine = ++turn; title.textContent = name; const data = await api("one", name); if (mine === turn) photo.src = draw(data.name) })`,
    steps: [click("Red shirt"), click("Blue shirt")],
  },
  {
    name: "back button",
    html: `<button>Inbox</button><button>Sent</button><ul id="out"></ul>`,
    shared: `const folder = () => new URLSearchParams(location.search).get("folder"); buttons((name) => { history.pushState({}, "", "?folder=" + name); open() }); onpopstate = () => open()`,
    bug: `async function open() { list(out, (await api("list", folder())).items) }`,
    fix: `async function open() { const asked = folder(); const data = await api("list", asked); if (asked === folder()) list(out, data.items) }`,
    steps: [click("Inbox"), click("Sent"), (page) => page.goBack()],
  },
  {
    name: "closed panel opens again",
    html: `<button>Open details</button><button>Close</button><section id="panel" hidden></section>`,
    bug: `buttons(async (name) => { if (name === "Close") { panel.hidden = true; return api("one", "closed") } panel.textContent = (await api("one", "order 12")).note; panel.hidden = false })`,
    fix: `let wanted = false
      buttons(async (name) => { wanted = name !== "Close"; if (!wanted) { panel.hidden = true; return api("one", "closed") } const data = await api("one", "order 12"); if (!wanted) return; panel.textContent = data.note; panel.hidden = false })`,
    steps: [click("Open details"), click("Close")],
  },
  {
    name: "signed out user comes back",
    html: `<button>Sign in</button><button>Sign out</button><p id="out">Guest</p>`,
    bug: `buttons(async (name) => { if (name === "Sign out") { out.textContent = "Guest"; return } out.textContent = "Hello " + (await api("one", "Meera")).name })`,
    fix: `let signedIn = false
      buttons(async (name) => { signedIn = name === "Sign in"; if (!signedIn) { out.textContent = "Guest"; return } const data = await api("one", "Meera"); if (signedIn) out.textContent = "Hello " + data.name })`,
    steps: [click("Sign in"), click("Sign out")],
  },
  {
    name: "dropdown",
    html: `<select id="city" aria-label="City"><option>Choose</option><option>Mumbai</option><option>Chennai</option></select><p id="out"></p>`,
    bug: `city.onchange = async () => { out.textContent = (await api("one", city.value)).note }`,
    fix: `city.onchange = async () => { const asked = city.value; const data = await api("one", asked); if (asked === city.value) out.textContent = data.note }`,
    steps: [(page) => page.getByLabel("City").selectOption("Mumbai"), (page) => page.getByLabel("City").selectOption("Chennai")],
    noisy: true,
  },
]
