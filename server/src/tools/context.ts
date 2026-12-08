import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { App } from "../app/app.ts";
import type { Challenges } from "../challenge/challenges.ts";
import type { ActiveRounds } from "../engine/active-rounds.ts";
import type { Clock } from "../engine/clock.ts";
import type { Inbox } from "../engine/inbox.ts";
import { KobayashiError } from "../errors.ts";
import type { SessionStore } from "../store/session-store.ts";

/** The simulator page as the tools see it. */
export interface Page {
  url(): Promise<string>;
  readonly clientCount: number;
  open(url: string): Promise<boolean>;
}

export interface ToolDeps {
  store: SessionStore;
  rounds: ActiveRounds;
  inbox: Inbox;
  app: App;
  page: Page;
  clock: Clock;
  challenges: Challenges;
}

export const roundNumberSchema = z
  .number()
  .int()
  .min(1)
  .describe("1-based round number from the plan");

/**
 * Runs a tool body; returns its value as JSON text, or a fixable error as an `isError` result.
 * Board images (`image`, `finalBoard.image`: base64 PNG) go out as image content, not as text.
 */
export async function respond(body: () => unknown): Promise<CallToolResult> {
  try {
    const { value, images } = takeImages(await body());
    return {
      content: [
        { type: "text", text: JSON.stringify(value, null, 2) },
        ...images.map((data) => ({ type: "image" as const, data, mimeType: "image/png" })),
      ],
    };
  } catch (error) {
    if (error instanceof KobayashiError || error instanceof z.ZodError) {
      return { isError: true, content: [{ type: "text", text: error.message }] };
    }
    throw error;
  }
}

/** Makes sure the page is reachable: opens the browser unless a page is already connected. */
export async function ensurePage(
  page: Page,
): Promise<{ url: string; browserOpened: boolean; pagesConnected: number }> {
  const url = await page.url();
  const browserOpened = page.clientCount === 0 ? await page.open(url) : false;
  return { url, browserOpened, pagesConnected: page.clientCount };
}

function takeImages(value: unknown): { value: unknown; images: string[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { value, images: [] };
  }
  const images: string[] = [];
  const copy: Record<string, unknown> = { ...value };
  if (typeof copy.image === "string") {
    images.push(copy.image);
    copy.image = "attached below";
  }
  const final = copy.finalBoard;
  if (
    typeof final === "object" &&
    final !== null &&
    "image" in final &&
    typeof final.image === "string"
  ) {
    images.push(final.image);
    copy.finalBoard = { ...final, image: "attached below" };
  }
  return { value: copy, images };
}
