import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mockRequests, setMockRoutes } from "kobayashi/test";
import App from "../../src/App";

test("R1: lists name and email of each user", async () => {
  render(<App />);
  const items = await screen.findAllByRole("listitem");
  assert.equal(items.length, 10);
  assert.ok(within(items[0]).getByText("User 1"));
  assert.ok(within(items[0]).getByText("user1@example.com"));
});

test("R2: shows Loading… until the page arrives", async () => {
  render(<App />);
  assert.ok(screen.getByText("Loading…"));
  await screen.findByText("User 1");
  assert.equal(screen.queryByText("Loading…"), null);
});

test("R3: Next and Previous move between pages and are disabled at the ends", async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText("User 1");
  assert.equal(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled"), true);
  await user.click(screen.getByRole("button", { name: "Next" }));
  assert.ok(await screen.findByText("User 11"));
  await user.click(screen.getByRole("button", { name: "Next" }));
  assert.ok(await screen.findByText("User 21"));
  assert.equal(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled"), true);
  await user.click(screen.getByRole("button", { name: "Previous" }));
  assert.ok(await screen.findByText("User 11"));
  assert.deepEqual(
    mockRequests().map((r) => r.query.page),
    ["1", "2", "3", "2"],
  );
});

test("R4: shows Page N of M", async () => {
  const user = userEvent.setup();
  render(<App />);
  assert.ok(await screen.findByText("Page 1 of 3"));
  await user.click(screen.getByRole("button", { name: "Next" }));
  assert.ok(await screen.findByText("Page 2 of 3"));
});

test("R5: a failed request shows an error and Retry loads the page again", async () => {
  const user = userEvent.setup();
  setMockRoutes([{ path: "/api/users", status: 500, body: { error: "down" } }]);
  render(<App />);
  assert.ok(await screen.findByText("Could not load users"));
  setMockRoutes([
    {
      path: "/api/users",
      query: { page: 1 },
      body: { users: [{ id: 1, name: "User 1", email: "user1@example.com" }], totalPages: 1 },
    },
  ]);
  await user.click(screen.getByRole("button", { name: "Retry" }));
  assert.ok(await screen.findByText("User 1"));
  assert.equal(screen.queryByText("Could not load users"), null);
});
