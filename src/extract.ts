import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";

export interface ExtractedContent {
  title: string;
  markdown: string;
}

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

export function extractContent(html: string, url: string): ExtractedContent {
  const { document } = parseHTML(html);

  // Try Readability first (strips nav, ads, footer — keeps main content)
  const reader = new Readability(document as unknown as Document);
  const article = reader.parse();

  if (article?.content) {
    return {
      title: article.title ?? new URL(url).pathname,
      markdown: turndown.turndown(article.content),
    };
  }

  // Fallback: use the full body
  const title =
    document.querySelector("title")?.textContent?.trim() ?? new URL(url).pathname;
  const body = document.querySelector("body")?.innerHTML ?? html;

  return {
    title,
    markdown: turndown.turndown(body),
  };
}
