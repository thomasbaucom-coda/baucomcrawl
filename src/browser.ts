import { chromium, type Browser } from "playwright";

let browser: Browser | null = null;

export async function ensureBrowser(): Promise<Browser> {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({ headless: true });
  }
  return browser;
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

export async function fetchRenderedHtml(url: string): Promise<string> {
  const b = await ensureBrowser();
  const page = await b.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15_000 });
    // Give JS a moment to render dynamic content
    await page.waitForTimeout(2_000);
    return await page.content();
  } finally {
    await page.close();
  }
}

export async function fetchSitemapUrls(rootUrl: string): Promise<string[]> {
  const base = new URL(rootUrl);
  const sitemapUrl = `${base.origin}/sitemap.xml`;

  try {
    const res = await fetch(sitemapUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const xml = await res.text();

    // Extract <loc> values with regex — good enough for a POC
    const urls: string[] = [];
    const locRegex = /<loc>\s*(.*?)\s*<\/loc>/gi;
    let match: RegExpExecArray | null;
    while ((match = locRegex.exec(xml)) !== null) {
      urls.push(match[1]);
    }
    return urls;
  } catch {
    return [];
  }
}

export function discoverLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const urls = new Set<string>();

  // Extract href values from <a> tags
  const hrefRegex = /<a\s[^>]*href=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(html)) !== null) {
    const normalized = normalizeUrl(match[1], base);
    if (normalized) urls.add(normalized);
  }

  return [...urls];
}

function normalizeUrl(href: string, base: URL): string | null {
  try {
    const url = new URL(href, base.origin);

    // Only http(s)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;

    // Same hostname only
    if (url.hostname !== base.hostname) return null;

    // Strip fragment and trailing slash
    url.hash = "";
    let normalized = url.toString();
    if (normalized.endsWith("/") && normalized !== url.origin + "/") {
      normalized = normalized.slice(0, -1);
    }

    return normalized;
  } catch {
    return null;
  }
}
