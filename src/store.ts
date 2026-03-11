import { readFileSync, writeFileSync, existsSync } from "node:fs";

export interface Page {
  url: string;
  title: string;
  markdown: string;
  metadata?: Record<string, unknown>;
  ingestedAt: string;
}

export interface SiteStore {
  rootUrl: string;
  discoveredUrls: string[];
  pages: Page[];
  crawlStarted: string;
  lastUpdated: string;
}

function storePathFor(rootUrl: string): string {
  const slug = new URL(rootUrl).hostname.replace(/\./g, "_");
  return `${slug}.store.json`;
}

export function loadStore(rootUrl: string): SiteStore | null {
  const path = storePathFor(rootUrl);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf-8"));
}

export function createStore(rootUrl: string, discoveredUrls: string[]): SiteStore {
  const store: SiteStore = {
    rootUrl,
    discoveredUrls,
    pages: [],
    crawlStarted: new Date().toISOString(),
    lastUpdated: new Date().toISOString(),
  };
  saveStore(store);
  return store;
}

export function addPage(store: SiteStore, page: Page): void {
  const existing = store.pages.findIndex((p) => p.url === page.url);
  if (existing >= 0) {
    store.pages[existing] = page;
  } else {
    store.pages.push(page);
  }
  store.lastUpdated = new Date().toISOString();
  saveStore(store);
}

export function saveStore(store: SiteStore): void {
  const path = storePathFor(store.rootUrl);
  writeFileSync(path, JSON.stringify(store, null, 2));
}

export function getStatus(store: SiteStore): string {
  return `${store.pages.length}/${store.discoveredUrls.length} pages ingested`;
}
