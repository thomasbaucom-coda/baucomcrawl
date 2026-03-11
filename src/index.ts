import "dotenv/config";
import * as readline from "node:readline";
import { crawlSite } from "./crawl.js";
import { chat, type ChatMessage } from "./chat.js";
import { loadStore, getStatus, type SiteStore } from "./store.js";

// Parse args: url [maxPages] [--ask "question"]
const args = process.argv.slice(2);
const askIdx = args.indexOf("--ask");
const singleQuestion = askIdx >= 0 ? args.splice(askIdx, 2)[1] : null;
const url = args[0];
const maxPages = parseInt(args[1] ?? "20", 10);

if (!url) {
  console.log("Usage: npm run crawl <url> [maxPages] [--ask 'question']");
  console.log("  e.g. npm run crawl https://docs.example.com 20");
  console.log("  e.g. npm run crawl https://docs.example.com --ask 'What is this?'");
  process.exit(1);
}

// Check for required env vars
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Missing ANTHROPIC_API_KEY — copy .env.example to .env and fill in your key");
  process.exit(1);
}

async function main() {
  // Check if we already have a store for this site
  let store: SiteStore | null = loadStore(url);

  if (store && store.pages.length > 0) {
    console.log(`\nFound existing crawl data for ${url}`);
    console.log(`  ${getStatus(store)}`);
    console.log(`  Last updated: ${store.lastUpdated}`);

    const answer = singleQuestion ? "y" : await ask("\nUse existing data? (y/n/add N more pages): ");
    if (answer.toLowerCase() === "n") {
      store = null;
    } else if (answer.toLowerCase() !== "y") {
      const morePages = parseInt(answer.replace(/\D/g, ""), 10);
      if (morePages > 0) {
        console.log(`\nIngesting ${morePages} more pages...`);
        const alreadyIngested = new Set(store.pages.map((p) => p.url));
        const remaining = store.discoveredUrls.filter((u) => !alreadyIngested.has(u));

        if (remaining.length === 0) {
          console.log("All discovered pages already ingested.");
        } else {
          const { scrapePage } = await import("./crawl.js");
          const { closeBrowser } = await import("./browser.js");
          const { addPage } = await import("./store.js");
          const toIngest = remaining.slice(0, morePages);
          for (let i = 0; i < toIngest.length; i++) {
            try {
              const page = await scrapePage(toIngest[i]);
              addPage(store, page);
              const truncTitle =
                page.title.length > 60 ? page.title.slice(0, 57) + "..." : page.title;
              console.log(`  [${i + 1}/${toIngest.length}] ${truncTitle}`);
            } catch {
              console.log(`  [${i + 1}/${toIngest.length}] FAILED: ${toIngest[i]}`);
            }
          }
          await closeBrowser();
        }
      }
    }
  }

  if (!store || store.pages.length === 0) {
    store = await crawlSite(url, { maxPages });
  }

  console.log(`\n✓ Ready to chat — ${getStatus(store)}`);

  // Single question mode (for non-interactive use)
  if (singleQuestion) {
    const response = await chat(store, [], singleQuestion);
    console.log(`\nAgent: ${response}\n`);
    process.exit(0);
  }

  console.log(`  Type your questions. Commands: /status, /pages, /quit\n`);

  const history: ChatMessage[] = [];

  while (true) {
    const userInput = await ask("You: ");
    if (!userInput.trim()) continue;

    if (userInput.trim() === "/quit") break;

    if (userInput.trim() === "/status") {
      // Reload store in case it was updated
      store = loadStore(url) ?? store;
      console.log(`\n  ${getStatus(store)}`);
      console.log(`  Site: ${store.rootUrl}`);
      console.log(`  Last updated: ${store.lastUpdated}\n`);
      continue;
    }

    if (userInput.trim() === "/pages") {
      store = loadStore(url) ?? store;
      for (const page of store.pages) {
        const truncTitle =
          page.title.length > 50 ? page.title.slice(0, 47) + "..." : page.title;
        console.log(`  ${truncTitle}`);
        console.log(`    ${page.url}`);
      }
      console.log(`\n  Total: ${store.pages.length} pages\n`);
      continue;
    }

    try {
      const response = await chat(store, history, userInput);
      console.log(`\nAgent: ${response}\n`);

      history.push({ role: "user", content: userInput });
      history.push({ role: "assistant", content: response });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`\n  Error: ${msg}\n`);
    }
  }

  console.log("Goodbye!");
  process.exit(0);
}

function ask(prompt: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
