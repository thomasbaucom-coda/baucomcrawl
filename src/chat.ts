import Anthropic from "@anthropic-ai/sdk";
import { type SiteStore, getStatus } from "./store.js";

let client: Anthropic;

function getClient(): Anthropic {
  if (!client) {
    client = new Anthropic();
  }
  return client;
}

function buildContext(store: SiteStore): string {
  if (store.pages.length === 0) {
    return "No pages have been ingested yet.";
  }

  // Build a context document from ingested pages
  // For large sites, we'll truncate to fit in context
  const maxChars = 150_000; // ~37K tokens, leaves room for conversation
  let totalChars = 0;
  const sections: string[] = [];

  for (const page of store.pages) {
    const section = `## ${page.title}\nSource: ${page.url}\n\n${page.markdown}`;
    if (totalChars + section.length > maxChars) {
      sections.push(
        `\n[... ${store.pages.length - sections.length} more pages available but truncated for context limit]`
      );
      break;
    }
    sections.push(section);
    totalChars += section.length;
  }

  return sections.join("\n\n---\n\n");
}

const SYSTEM_PROMPT = `You are a helpful assistant that answers questions based on ingested website content.

RULES:
- Answer ONLY from the provided website content. If the answer isn't in the content, say so clearly.
- Always cite which page(s) your answer comes from by mentioning the source URL.
- If the content seems incomplete (the crawl may still be in progress), mention that the answer might be on a page that hasn't been ingested yet.
- Be concise and direct.
- If the user asks about the crawl status, report it from the status line.`;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export async function chat(
  store: SiteStore,
  history: ChatMessage[],
  userMessage: string
): Promise<string> {
  const context = buildContext(store);
  const status = getStatus(store);

  const systemMessage = `${SYSTEM_PROMPT}

CRAWL STATUS: ${status}
SITE: ${store.rootUrl}

--- INGESTED CONTENT ---

${context}`;

  const messages = [
    ...history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    { role: "user" as const, content: userMessage },
  ];

  const response = await getClient().messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2048,
    system: systemMessage,
    messages,
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  return text;
}
