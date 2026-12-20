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
    expect(generationPlan(sources)).toEqual({ multipass: false, analysisCalls: 0 });
    expect(generationPlan({ ...sources, figmaCss: "x".repeat(60_000) })).toEqual({ multipass: true, analysisCalls: 4 });
  });
});