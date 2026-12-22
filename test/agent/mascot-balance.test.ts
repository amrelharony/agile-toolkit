import { expect, it } from "vitest";
import { createBalance } from "@/components/agent/mascot/engine/balance";

it("holds a gentle posture after the angular pulse has passed, with a dead zone and a reset", () => {
  const rig = createBalance();
  for (let i = 0; i < 40; i++) rig.tick(null, 0.04, { roll: 2, pitch: 1 });
  expect(rig.head.z).toBe(0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 40; i++) rig.tick(null, 0.04, { roll: side * 22, pitch: -10 });
    expect(side * rig.head.z).toBeLessThan(-0.5);
    expect(rig.head.y).toBeGreaterThan(0.15);
    expect(Math.abs(rig.feet.x)).toBeLessThan(0.4);
  }
  rig.reset();
  expect(rig.tick(null, 0.04)).toBe(0);
});

it("coordinates both eyes, arms and feet on independent axes and returns to rest", () => {
  const rig = createBalance();
  const v = { x: 0.5, y: -0.8, z: 0.25 };
  for (let i = 0; i < 5; i++) rig.tick(v, 0.034);
  expect(rig.eyes.x).toBeGreaterThan(rig.head.x);
  expect(rig.head.x).toBeGreaterThan(rig.hands.x);
  expect(rig.hands.x).toBeGreaterThan(rig.feet.x);
  expect(rig.eyes.y).toBeLessThan(-rig.eyes.x);
  expect(rig.eyes.z).toBeGreaterThan(0);
  for (let i = 0; i < 9; i++) rig.tick(null, 0.034);
  expect(rig.head.x).toBeGreaterThan(0.25);
  for (let i = 0; i < 50; i++) rig.tick(null, 0.034);
  expect(rig.tick(null, 0.034)).toBeLessThan(0.01);
  rig.tick(v, 0.04);
  rig.reset();
  expect(rig.tick(null, 0.04)).toBe(0);
});
