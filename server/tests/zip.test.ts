import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { zip } from "@/lib/zip";

/** Relit une archive avec le répertoire central, comme le ferait unzip. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const buf = Buffer.from(bytes);
  const end = buf.length - 22;
  expect(buf.readUInt32LE(end)).toBe(0x06054b50);
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    expect(buf.readUInt16LE(p + 8) & 0x0800).toBe(0x0800); // noms en UTF-8
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    expect(buf.readUInt32LE(offset)).toBe(0x04034b50);
    const dataStart = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    out.set(name, inflateRawSync(buf.subarray(dataStart, dataStart + size)).toString("utf8"));
    p += 46 + nameLen;
  }
  return out;
}

describe("zip", () => {
  it("écrit une archive relisible, noms accentués compris", () => {
    const files = [
      { path: "Elio/Aujourd'hui.md", content: "# Aujourd'hui\n- [ ] Réviser" },
      { path: "Elio/Personnes/Léa Müller.md", content: "---\nnom: \"Léa\"\n---\n" + "x".repeat(10_000) },
      { path: "Elio/vide.md", content: "" },
    ];
    const read = unzip(zip(files, new Date("2026-12-21T08:00:00Z")));
    expect([...read.keys()]).toEqual(files.map((f) => f.path));
    for (const f of files) expect(read.get(f.path)).toBe(f.content);
  });

  it("une archive vide reste valide", () => {
    expect(unzip(zip([]))).toEqual(new Map());
  });
});
