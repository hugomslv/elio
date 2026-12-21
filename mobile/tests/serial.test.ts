import { describe, expect, it } from "vitest";
import { serialize } from "../lib/serial";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("serialize", () => {
  it("ne lance jamais deux tâches en même temps et garde l'ordre", async () => {
    let running = 0;
    let max = 0;
    const order: number[] = [];
    let n = 0;
    const run = serialize(async () => {
      const me = ++n;
      running++;
      max = Math.max(max, running);
      await tick();
      order.push(me);
      running--;
    });
    await Promise.all([run(), run(), run()]);
    expect(max).toBe(1);
    expect(order).toEqual([1, 2, 3]);
  });

  it("continue après une tâche qui échoue", async () => {
    let calls = 0;
    const run = serialize(async () => {
      calls++;
      if (calls === 1) throw new Error("réseau");
    });
    await expect(run()).rejects.toThrow("réseau");
    await expect(run()).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });
});
