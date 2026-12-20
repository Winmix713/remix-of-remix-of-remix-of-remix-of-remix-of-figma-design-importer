import { describe, expect, it } from "vitest";
import { MAX_GENERATION_BYTES, readGenerationResponse, validateGeneratedFiles, validateSources } from "@/lib/html-generation";

const sources = { figmaDesign: "const figmaData = {};", jsx: "<main>Hello</main>", jsxCss: "main{display:block}", figmaCss: "main{color:red}" };
const files = { html: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body>Hello</body></html>', css: "body{color:red}", warnings: [] };

describe("four-source generation validation", () => {
  it.each(Object.keys(sources))("requires %s", (key) => {
    expect(() => validateSources({ ...sources, [key]: "  " })).toThrow();
  });
  it("preserves 5000 CSS lines without truncation", () => {
    const figmaCss = Array.from({ length: 5000 }, (_, i) => `.item${i}{color:red}`).join("\n");
    expect(validateSources({ ...sources, figmaCss }).figmaCss).toBe(figmaCss);
  });
  it("rejects oversized UTF-8 input", () => {
    expect(() => validateSources({ ...sources, figmaCss: "á".repeat(MAX_GENERATION_BYTES) })).toThrow(/8 MB/);
  });
  it("preserves multi-megabyte sources including Unicode and escaped characters", () => {
    const figmaCss = '/* Árvíztűrő "\\ */\n.x{color:red}\n'.repeat(80_000);
    expect(new TextEncoder().encode(figmaCss).byteLength).toBeGreaterThan(750_000);
    expect(validateSources({ ...sources, figmaCss }).figmaCss).toBe(figmaCss);
  });
  it("accepts the exact serialized byte limit and rejects one byte more", () => {
    const base = { ...sources, figmaCss: "x" };
    const overhead = new TextEncoder().encode(JSON.stringify(base)).byteLength - 1;
    const figmaCss = "x".repeat(MAX_GENERATION_BYTES - overhead);
    expect(validateSources({ ...sources, figmaCss }).figmaCss).toBe(figmaCss);
    expect(() => validateSources({ ...sources, figmaCss: figmaCss + "x" })).toThrow(/8 MB/);
  });
  it("rejects credentials and other extra fields", () => {
    expect(() => validateSources({ ...sources, apiToken: "test-only" })).toThrow();
  });
  it("requires complete HTML linked to the separate stylesheet", () => {
    expect(validateGeneratedFiles(files)).toEqual(files);
    expect(() => validateGeneratedFiles({ ...files, html: files.html.replace("styles.css", "other.css") })).toThrow(/styles.css/);
    expect(() => validateGeneratedFiles({ ...files, html: files.html.replace("</html>", "") })).toThrow();
    expect(() => validateGeneratedFiles({ ...files, css: "" })).toThrow();
  });
  it("reads chunked UTF-8 progress and complete results", async () => {
    const event = { type: "result", files: { ...files, warnings: ["Árvíztűrő"] } };
    const bytes = new TextEncoder().encode(JSON.stringify({ type: "progress", characters: 2 }) + "\n" + JSON.stringify(event) + "\n");
    const response = new Response(new ReadableStream({ start(c) { for (const byte of bytes) c.enqueue(Uint8Array.of(byte)); c.close(); } }));
    const received: unknown[] = [];
    await readGenerationResponse(response, (value) => received.push(value));
    expect(received).toEqual([{ type: "progress", characters: 2 }, event]);
  });
  it("never accepts an incomplete stream as a finished export", async () => {
    await expect(readGenerationResponse(new Response('{"type":"progress","characters":3}\n'), () => {})).rejects.toThrow(/félbeszakadt/);
    await expect(readGenerationResponse(new Response('{bad json}\n'), () => {})).rejects.toThrow();
    await expect(readGenerationResponse(new Response('{"type":"error","message":"Test failure"}\n'), () => {})).rejects.toThrow("Test failure");
  });
});