import { chromium, type Browser } from "playwright-core"

export async function openBrowser(): Promise<Browser> {
  try {
    return await chromium.launch()
  } catch {
    return chromium.launch({ channel: "chrome" })
  }
}
