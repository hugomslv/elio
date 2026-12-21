import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/health", () => {
  it("renvoie seulement ok, la version et des booléens, jamais une valeur", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-TOPSECRET");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_TOPSECRET");
    const res = GET();
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["config", "ok", "version"]);
    expect(typeof body.ok).toBe("boolean");
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(Object.values(body.config).every((v) => typeof v === "boolean")).toBe(true);
    expect(body.config.claude).toBe(true);
    expect(JSON.stringify(body)).not.toContain("TOPSECRET");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
