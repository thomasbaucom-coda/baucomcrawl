import {
  ensureBrowser,
  closeBrowser,
  fetchRenderedHtml,
  fetchSitemapUrls,
  discoverLinks,
} from "./browser.js";
import { extractContent } from "./extract.js";
import { type SiteStore, type Page, addPage, createStore } from "./store.js";

export async function mapSite(url: string): Promise<string[]> {
  await ensureBrowser();

  // Discover URLs from sitemap and the seed page in parallel
  const [sitemapUrls, seedHtml] = await Promise.all([
    fetchSitemapUrls(url),
    fetchRenderedHtml(url),
  ]);

  const pageLinks = discoverLinks(seedHtml, url);

  // Merge and deduplicate
  const allUrls = new Set([...sitemapUrls, ...pageLinks]);

  // Ensure the root URL is included
  allUrls.add(url.replace(/\/$/, ""));

  return [...allUrls];
}

export async function scrapePage(url: string): Promise<Page> {
  const html = await fetchRenderedHtml(url);
  const { title, markdown } = extractContent(html, url);

  return {
    url,
    title,
    markdown,
    ingestedAt: new Date().toISOString(),
  };
}

export async function crawlSite(
  url: string,
  options: {
    maxPages?: number;
    onPage?: (page: Page, progress: string) => void;
  } = {}
): Promise<SiteStore> {
  const maxPages = options.maxPages ?? 50;

  try {
    console.log(`\nMapping ${url}...`);
    const urls = await mapSite(url);
    console.log(`Found ${urls.length} pages`);

    const toIngest = urls.slice(0, maxPages);
    const store = createStore(url, urls);

    console.log(`\nIngesting up to ${toIngest.length} pages...\n`);

    for (let i = 0; i < toIngest.length; i++) {
      const pageUrl = toIngest[i];
      try {
        const page = await scrapePage(pageUrl);
        addPage(store, page);
        const progress = `[${i + 1}/${toIngest.length}]`;
        const truncTitle =
          page.title.length > 60 ? page.title.slice(0, 57) + "..." : page.title;
        console.log(`  ${progress} ${truncTitle}`);
        options.onPage?.(page, progress);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(`  [${i + 1}/${toIngest.length}] FAILED: ${pageUrl} — ${msg}`);
      }
    }

    return store;
  } finally {
    await closeBrowser();
  }
}
