import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { App } from "../app/app.ts";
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
  stillWaitingMs: number;
}

export const roundNumberSchema = z
  .number()
  .int()
  .min(1)
  .describe("1-based round number from the plan");

/** Runs a tool body; returns its value as JSON text, or a fixable error as an `isError` result. */
export async function respond(body: () => unknown): Promise<CallToolResult> {
  try {
    const value = await body();
    return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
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
