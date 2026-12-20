import { describe, expect, it } from "vitest";
import { generationPlan, PART_CHARS, splitSource } from "@/lib/generation-pipeline";

describe("large source planning", () => {
  it("partitions every character exactly once without breaking Unicode pairs", () => {
    const source = "x".repeat(PART_CHARS - 1) + "😀" + "y".repeat(50_000);
    const parts = splitSource(source);
    expect(parts.join("")).toBe(source);
    expect(parts.every((part) => part.length <= PART_CHARS)).toBe(true);
    expect(parts[0]).toHaveLength(PART_CHARS - 1);
  });
  it("keeps small requests direct and reports analysis calls for large sources", () => {
    const sources = { figmaDesign: "data", jsx: "<main/>", jsxCss: "main{}", figmaCss: "main{}" };
    expect(generationPlan(sources)).toEqual({ multipass: false, analysisCalls: 0, mergeCalls: 0, maxCalls: 1, blocked: false });
    expect(generationPlan({ ...sources, figmaCss: "x".repeat(60_000) })).toEqual({ multipass: true, analysisCalls: 1, mergeCalls: 0, maxCalls: 2, blocked: false });
  });
  it("includes hierarchical merges and blocks expensive jobs before inference", () => {
    const sources = { figmaDesign: "x".repeat(PART_CHARS * 271), jsx: "jsx", jsxCss: "css", figmaCss: "css" };
    expect(generationPlan(sources)).toEqual({ multipass: true, analysisCalls: 271, mergeCalls: 40, maxCalls: 312, blocked: true });
  });
  it("allows exactly 40 calls and blocks the next analysis part", () => {
    const sources = { figmaDesign: "x".repeat(PART_CHARS * 33), jsx: "jsx", jsxCss: "css", figmaCss: "css" };
    expect(generationPlan(sources)).toMatchObject({ maxCalls: 40, blocked: false });
    expect(generationPlan({ ...sources, figmaDesign: sources.figmaDesign + "x" })).toMatchObject({ maxCalls: 41, blocked: true });
  });
  it("reduces a 4.3-million-character file from 135 analyses to 23 without raising the call ceiling", () => {
    const sources = { figmaDesign: "x".repeat(4_300_000), jsx: "jsx", jsxCss: "css", figmaCss: "css" };
    expect(splitSource(sources.figmaDesign).join("")).toBe(sources.figmaDesign);
    expect(generationPlan(sources)).toMatchObject({ analysisCalls: 23, maxCalls: 28, blocked: false });
  });
});