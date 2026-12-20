import { describe, expect, it, vi } from "vitest";
import { buildFigmaDesignFile, importFigmaDesign } from "@/lib/figma-import";
import { checkFigmaIntegrity, readExportedFigmaData } from "@/lib/figma-integrity";

const data = { nodes: { "1:2": { document: { id: "1:2", type: "FRAME", name: "Frame", children: [{ id: "1:3", type: "TEXT", characters: "Teljes szöveg 🌿" }] } } } };
const build = (value: unknown) => buildFigmaDesignFile({ data: value, nodeName: "Frame", fileKey: "abc", nodeId: "1:2", sourceUrl: "https://www.figma.com/design/abc/F?node-id=1-2", importedAt: new Date(0) });
describe("Figma export integrity", () => {
  it("compares all values and counts layers, preserving Unicode", () => {
    expect(readExportedFigmaData(build(data))).toEqual(data);
    expect(checkFigmaIntegrity(data, build(data))).toMatchObject({ ok: true, sourceNodes: 2, exportedNodes: 2, missingValues: 0, changedValues: 0 });
  });
  it("warns for a missing child without accepting a lower node count", () => {
    const reduced = structuredClone(data);
    reduced.nodes["1:2"].document.children = [];
    expect(checkFigmaIntegrity(data, build(reduced))).toMatchObject({ ok: false, exportedNodes: 1, missingValues: 1 });
  });
  it("detects truncated text even when IDs and layer counts match", () => {
    const changed = structuredClone(data);
    changed.nodes["1:2"].document.children[0]!.characters = "Teljes";
    expect(checkFigmaIntegrity(data, build(changed))).toMatchObject({ ok: false, sourceNodes: 2, exportedNodes: 2, changedValues: 1 });
  });
  it("rejects truncated JavaScript and never executes it", () => {
    expect(checkFigmaIntegrity(data, build(data).slice(0, -30)).ok).toBe(false);
    expect(() => readExportedFigmaData(build(data).replace(JSON.stringify(data, null, 2), "alert('executed')"))).toThrow();
  });
  it("checks nested metadata, extra fields and type changes", () => {
    expect(checkFigmaIntegrity({ value: [1, null, false], style: { opacity: 1 } }, build({ value: [1, null, false], style: { opacity: 0.5 }, extra: true }))).toMatchObject({ ok: false, changedValues: 2 });
  });
  it("reports verification after building and returns the check", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
    try {
      const stages: string[] = [];
      const result = await importFigmaDesign({ figmaUrl: "https://www.figma.com/design/abc/F?node-id=1-2", apiToken: "test-only" }, (progress) => stages.push(progress.stage));
      expect(stages.slice(-2)).toEqual(["build", "verify"]);
      expect(result.integrity.ok).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });
});