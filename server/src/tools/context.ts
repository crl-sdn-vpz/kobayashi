import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { ActiveRounds } from "../engine/active-rounds.ts";
import type { Clock } from "../engine/clock.ts";
import { KobayashiError } from "../errors.ts";
import type { SessionStore } from "../store/session-store.ts";

export interface ToolDeps {
  store: SessionStore;
  rounds: ActiveRounds;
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
