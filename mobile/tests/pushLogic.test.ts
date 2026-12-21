import { describe, expect, it } from "vitest";
import { ASK_AGAIN_AFTER_MS, pushAvailable, pushStep, resolveProjectId, routeForUrl, type PermissionState } from "../lib/pushLogic";

const undetermined: PermissionState = { status: "undetermined", granted: false, canAskAgain: true };
const now = 1_800_000_000_000;

describe("pushStep", () => {
  it("inscrit l'appareil quand c'est autorisé, même provisoirement", () => {
    expect(pushStep({ status: "granted", granted: true, canAskAgain: true }, null, now)).toBe("register");
    expect(pushStep({ ...undetermined, provisional: true }, now, now)).toBe("register");
  });

  it("propose l'écran explicatif si on n'a jamais demandé", () => {
    expect(pushStep(undetermined, null, now)).toBe("ask");
  });

  it("attend 14 jours après « Plus tard »", () => {
    expect(pushStep(undetermined, now - 1000, now)).toBe("wait");
    expect(pushStep(undetermined, now - ASK_AGAIN_AFTER_MS + 1, now)).toBe("wait");
    expect(pushStep(undetermined, now - ASK_AGAIN_AFTER_MS, now)).toBe("ask");
    expect(pushStep(undetermined, Number.NaN, now)).toBe("ask");
  });

  it("ne redemande jamais après un refus", () => {
    expect(pushStep({ status: "denied", granted: false, canAskAgain: false }, null, now)).toBe("wait");
    expect(pushStep({ status: "denied", granted: false, canAskAgain: true }, null, now)).toBe("wait");
    expect(pushStep({ ...undetermined, canAskAgain: false }, null, now)).toBe("wait");
  });
});

describe("routeForUrl", () => {
  it("ouvre Aujourd'hui ou Personnes", () => {
    expect(routeForUrl("/")).toBe("/");
    expect(routeForUrl("/people")).toBe("/people");
    expect(routeForUrl("/people/")).toBe("/people");
    expect(routeForUrl("/people?from=push")).toBe("/people");
    expect(routeForUrl("/mail")).toBe("/mail");
  });

  it("ignore le reste", () => {
    for (const v of ["/settings", "people", "https://evil.example/", "", "/constructor", "/__proto__", 3, null, undefined]) {
      expect(routeForUrl(v)).toBeNull();
    }
  });
});

describe("resolveProjectId", () => {
  it("lit l'identifiant EAS, d'abord dans easConfig", () => {
    expect(resolveProjectId({ easConfig: { projectId: "abc" }, expoConfig: { extra: { eas: { projectId: "def" } } } })).toBe("abc");
    expect(resolveProjectId({ expoConfig: { extra: { eas: { projectId: " def " } } } })).toBe("def");
  });

  it("renvoie null tant que `eas init` n'a pas été lancé", () => {
    expect(resolveProjectId({})).toBeNull();
    expect(resolveProjectId({ easConfig: null, expoConfig: { extra: null } })).toBeNull();
    expect(resolveProjectId({ expoConfig: { extra: { eas: { projectId: "  " } } } })).toBeNull();
    expect(resolveProjectId({ expoConfig: { extra: { eas: { projectId: 42 } } } })).toBeNull();
  });
});

describe("pushAvailable", () => {
  const iphone = { os: "ios", isDevice: true, expoGo: true, projectId: "abc" };

  it("accepte un vrai téléphone, Expo Go compris sur iPhone", () => {
    expect(pushAvailable(iphone)).toBe(true);
    expect(pushAvailable({ ...iphone, os: "android", expoGo: false })).toBe(true);
  });

  it("refuse simulateur, web, Expo Go Android et projet sans projectId", () => {
    expect(pushAvailable({ ...iphone, isDevice: false })).toBe(false);
    expect(pushAvailable({ ...iphone, os: "web" })).toBe(false);
    expect(pushAvailable({ ...iphone, os: "android" })).toBe(false);
    expect(pushAvailable({ ...iphone, projectId: null })).toBe(false);
  });
});
