import { describe, expect, it } from "vitest";
import {
  clampGaze,
  combineGaze,
  CONTENT_MS,
  gazeToward,
  IDLE_MS,
  isNight,
  meteringToLevel,
  nextBlinkDelay,
  pickMood,
  smoothLevel,
  tiltGaze,
} from "../lib/mascot";

const NOW = 1_000_000;
const base = { listening: false, thinking: false, lastReplyAt: null, lastActivityAt: NOW, now: NOW, hour: 14 };

describe("pickMood", () => {
  it("est au repos par défaut", () => {
    expect(pickMood(base)).toBe("repos");
  });
  it("écoute quand on lui parle", () => {
    expect(pickMood({ ...base, listening: true })).toBe("ecoute");
  });
  it("réfléchit pendant l'appel, même si le micro est ouvert", () => {
    expect(pickMood({ ...base, thinking: true, listening: true })).toBe("reflechit");
  });
  it("est content juste après une réponse, puis revient au repos", () => {
    expect(pickMood({ ...base, lastReplyAt: NOW - 500 })).toBe("content");
    expect(pickMood({ ...base, lastReplyAt: NOW - CONTENT_MS })).toBe("repos");
  });
  it("dort la nuit et après une longue pause", () => {
    expect(pickMood({ ...base, hour: 23 })).toBe("dort");
    expect(pickMood({ ...base, hour: 3 })).toBe("dort");
    expect(pickMood({ ...base, hour: 6 })).toBe("repos");
    expect(pickMood({ ...base, lastActivityAt: NOW - IDLE_MS })).toBe("dort");
  });
  it("se réveille quand on lui parle la nuit", () => {
    expect(pickMood({ ...base, hour: 2, listening: true })).toBe("ecoute");
    expect(pickMood({ ...base, hour: 2, lastReplyAt: NOW - 100 })).toBe("content");
  });
  it("isNight couvre 23 h à 5 h 59", () => {
    expect([22, 23, 0, 5, 6].map(isNight)).toEqual([false, true, true, true, false]);
  });
});

describe("meteringToLevel", () => {
  it("vaut 0 pour le silence ou une valeur absente", () => {
    expect(meteringToLevel(-160)).toBe(0);
    expect(meteringToLevel(undefined)).toBe(0);
    expect(meteringToLevel(Number.NaN)).toBe(0);
  });
  it("vaut 1 pour une voix forte, sans dépasser", () => {
    expect(meteringToLevel(-12)).toBe(1);
    expect(meteringToLevel(0)).toBe(1);
  });
  it("monte avec le volume", () => {
    const a = meteringToLevel(-45);
    const b = meteringToLevel(-30);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(1);
  });
});

describe("smoothLevel", () => {
  it("monte plus vite qu'il ne redescend", () => {
    const up = smoothLevel(0, 1, 16);
    const down = 1 - smoothLevel(1, 0, 16);
    expect(up).toBeGreaterThan(down);
  });
  it("converge vers la cible et reste entre 0 et 1", () => {
    let v = 0;
    for (let i = 0; i < 120; i++) v = smoothLevel(v, 0.6, 16);
    expect(v).toBeCloseTo(0.6, 3);
    expect(smoothLevel(0.5, 3, 1000)).toBeLessThanOrEqual(1);
    expect(smoothLevel(0.5, 0.5, -10)).toBe(0.5);
  });
});

describe("regard", () => {
  it("clampGaze garde le regard dans le disque unité", () => {
    expect(clampGaze(0.3, 0.4)).toEqual({ x: 0.3, y: 0.4 });
    const g = clampGaze(3, 4);
    expect(g.x).toBeCloseTo(0.6);
    expect(g.y).toBeCloseTo(0.8);
    expect(clampGaze(Number.NaN, 2)).toEqual({ x: 0, y: 1 });
  });
  it("gazeToward s'oriente vers le doigt et sature à la portée", () => {
    expect(gazeToward(0, 0, 100)).toEqual({ x: 0, y: 0 });
    expect(gazeToward(50, 0, 100)).toEqual({ x: 0.5, y: 0 });
    const far = gazeToward(-300, 400, 100);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(1);
    expect(far.x).toBeLessThan(0);
    expect(far.y).toBeGreaterThan(0);
  });
  it("tiltGaze suit l'inclinaison puis revient au centre", () => {
    let state = tiltGaze(null, { pitch: 0.8, roll: 0 });
    expect(state.gaze).toEqual({ x: 0, y: 0 });
    state = tiltGaze(state.base, { pitch: 0.8, roll: 0.2 });
    expect(state.gaze.x).toBeGreaterThan(0.4);
    for (let i = 0; i < 400; i++) state = tiltGaze(state.base, { pitch: 0.8, roll: 0.2 });
    expect(Math.abs(state.gaze.x)).toBeLessThan(0.01);
  });
  it("tiltGaze reste borné même pour une forte inclinaison", () => {
    const s = tiltGaze({ pitch: 0, roll: 0 }, { pitch: 2, roll: 2 });
    expect(Math.hypot(s.gaze.x, s.gaze.y)).toBeLessThanOrEqual(1 + 1e-9);
  });
  it("combineGaze : le doigt prime, le tout reste borné", () => {
    expect(combineGaze({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 0.5, y: 0 })).toEqual(clampGaze(1, 0.5));
    expect(combineGaze(null, { x: 0.2, y: 0 }, { x: 0, y: 0.3 })).toEqual({ x: 0.2, y: 0.3 });
    const g = combineGaze(null, { x: 1, y: 0 }, { x: 1, y: 0 });
    expect(g).toEqual({ x: 1, y: 0 });
  });
});

describe("nextBlinkDelay", () => {
  it("tombe entre 2,4 et 6 s", () => {
    expect(nextBlinkDelay(0)).toBe(2400);
    expect(nextBlinkDelay(1)).toBe(6000);
    expect(nextBlinkDelay(5)).toBe(6000);
  });
});
