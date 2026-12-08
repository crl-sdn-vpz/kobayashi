import { render, screen } from "@testing-library/react";
import assert from "node:assert/strict";
import { test } from "node:test";
import App from "../../src/App";

test("R1: shows the users of page 1", async () => {
  render(<App />);
  assert.ok(await screen.findByText("User 1"));
  assert.equal(screen.getAllByRole("listitem").length, 10);
});
