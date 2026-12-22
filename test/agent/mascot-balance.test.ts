import { expect, it } from "vitest";
import { createBalance } from "@/components/agent/mascot/engine/balance";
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
