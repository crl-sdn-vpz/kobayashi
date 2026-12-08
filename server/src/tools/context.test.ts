import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { respond } from "./context.ts";

describe("respond", () => {
  it("sends board images as image content, not inside the JSON", async () => {
    const result = await respond(() => ({
      type: "checkpoint",
      image: "UE5H",
      finalBoard: { board: "(empty board)", image: "QUJD" },
    }));
    const [text, ...images] = result.content;
    assert.ok(text?.type === "text");
    assert.deepEqual(JSON.parse(text.text), {
      type: "checkpoint",
      image: "attached below",
      finalBoard: { board: "(empty board)", image: "attached below" },
    });
    assert.deepEqual(images, [
      { type: "image", data: "UE5H", mimeType: "image/png" },
      { type: "image", data: "QUJD", mimeType: "image/png" },
    ]);
  });
});
