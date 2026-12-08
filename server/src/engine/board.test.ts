import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BoardElement } from "@kobayashi/protocol";
import { describeBoard, regionLabels } from "./board.ts";

const box = (id: string, x: number, label?: string): BoardElement[] => [
  { id, type: "rectangle", x, y: 0, width: 100, height: 60 },
  ...(label
    ? [
        {
          id: `${id}-t`,
          type: "text",
          x,
          y: 0,
          width: 80,
          height: 20,
          text: label,
          containerId: id,
        },
      ]
    : []),
];
const arrow = (id: string, from: string, to: string, label?: string): BoardElement[] => [
  {
    id,
    type: "arrow",
    x: 0,
    y: 0,
    width: 50,
    height: 0,
    startBinding: { elementId: from },
    endBinding: { elementId: to },
  },
  ...(label
    ? [
        {
          id: `${id}-t`,
          type: "text",
          x: 0,
          y: 0,
          width: 40,
          height: 20,
          text: label,
          containerId: id,
        },
      ]
    : []),
];

const scene: BoardElement[] = [
  ...box("c", 0, "Client"),
  ...box("lb", 300, "Load balancer"),
  ...box("db", 600),
  ...arrow("a1", "c", "lb", "HTTPS"),
  ...arrow("a2", "lb", "db"),
  { id: "n", type: "text", x: 620, y: 70, width: 120, height: 20, text: "read-through\ncache" },
  { id: "s", type: "freedraw", x: 900, y: 900, width: 10, height: 10 },
  { id: "gone", type: "rectangle", x: 0, y: 0, width: 1, height: 1, isDeleted: true },
];

describe("describeBoard", () => {
  it("lists boxes, labelled connections, notes near boxes and sketches, ignoring deleted ones", () => {
    assert.equal(
      describeBoard(scene),
      [
        "Boxes (3):",
        '- "Client" (rectangle)',
        '- "Load balancer" (rectangle)',
        "- (unlabelled rectangle) (rectangle)",
        "Connections (2):",
        '- "Client" → "Load balancer" "HTTPS"',
        '- "Load balancer" → (unlabelled rectangle)',
        "Notes (1):",
        '- "read-through cache" near (unlabelled rectangle)',
        "Freehand sketches: 1",
      ].join("\n"),
    );
  });

  it("describes a selection with the connections that touch it", () => {
    assert.equal(
      describeBoard(scene, new Set(["lb"])),
      [
        "Boxes (1):",
        '- "Load balancer" (rectangle)',
        "Connections (2):",
        '- "Client" → "Load balancer" "HTTPS"',
        '- "Load balancer" → (unlabelled rectangle)',
      ].join("\n"),
    );
    assert.deepEqual(regionLabels(scene, new Set(["lb", "db", "a1"])), [
      "Load balancer",
      "unlabelled rectangle",
    ]);
  });

  it("does not change when boxes only move", () => {
    const moved = scene.map((e) => (e.id === "c" ? { ...e, x: e.x + 40, y: e.y + 30 } : e));
    assert.equal(describeBoard(moved), describeBoard(scene));
    assert.equal(describeBoard([]), "(empty board)");
  });
});
