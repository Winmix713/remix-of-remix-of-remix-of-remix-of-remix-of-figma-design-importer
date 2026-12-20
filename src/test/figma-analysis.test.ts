import { beforeEach, describe, expect, it, vi } from "vitest";
const { streamResponse } = vi.hoisted(() => ({ streamResponse: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async (original) => ({ ...await original<typeof import("@lovable.dev/ai-gateway")>(), streamResponse }));
import { prepareFigmaAnalysis, readAnalysisResponse, MAX_ANALYSIS_BYTES } from "@/lib/figma-analysis";
import { handleFigmaAnalysis } from "@/lib/figma-analysis.server";

const node = { id: "1:2", name: "Card", type: "COMPONENT", children: [{ id: "1:3", name: "Label", type: "TEXT", characters: "Hello" }] };
function request(input: unknown, origin = "http://localhost:8080") { return new Request("http://localhost:8080/api/analyze-figma", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(input) }); }
async function* events(text = "Rétegszerkezet: Card (1:2). Újrafelhasználható UI-komponensek: Card.", terminal = "response.completed") { yield { type: "response.output_text.delta", delta: text }; yield { type: terminal }; }
beforeEach(() => { streamResponse.mockReset(); });
describe("Figma analysis", () => {
  it("extracts all layers with parent relations and excludes credentials", () => {
    const layers = prepareFigmaAnalysis(JSON.stringify({ apiToken: "never-send", nodes: { "1:2": { document: { ...node, token: "never-send" } } } }));
    expect(layers).toHaveLength(2);
    expect(layers[1]).toMatchObject({ id: "1:3", parentId: "1:2", text: "Hello" });
    expect(JSON.stringify(layers)).not.toContain("never-send");
  });
  it.each(["{", "{}", '{"nodes":{}}', '{"id":"1:2","type":"FRAME","children":{}}'])("rejects invalid or missing node data %s", (text) => { expect(() => prepareFigmaAnalysis(text)).toThrow(); });
  it("streams the workspace default with exactly the structural projection", async () => {
    streamResponse.mockResolvedValue(events());
    const layers = prepareFigmaAnalysis(JSON.stringify(node));
    const received: unknown[] = [];
    await readAnalysisResponse(await handleFigmaAnalysis(request({ layers, consent: true })), (event) => received.push(event));
    expect(received).toContainEqual({ type: "done" });
    expect(streamResponse.mock.calls[0]?.[0]).toMatchObject({ model: "openai/gpt-6-astra", truncation: "disabled", input: [{ role: "user", content: JSON.stringify(layers) }] });
  });
  it("requires consent and rejects foreign callers or extra credential fields", async () => {
    const layers = prepareFigmaAnalysis(JSON.stringify(node));
    expect((await handleFigmaAnalysis(request({ layers, consent: true }, "https://foreign.example"))).status).toBe(403);
    expect((await handleFigmaAnalysis(request({ layers, consent: false }))).status).toBe(400);
    expect((await handleFigmaAnalysis(request({ layers, consent: true, apiToken: "test-only" }))).status).toBe(400);
    expect(streamResponse).not.toHaveBeenCalled();
  });
  it("analyzes every raw fragment and merges references sequentially", async () => {
    const layers = prepareFigmaAnalysis(JSON.stringify({ ...node, children: Array.from({ length: 2500 }, (_, i) => ({ id: `2:${i}`, name: `Label-${i}`, type: "TEXT", characters: `Text-${i}` })) }));
    streamResponse.mockImplementation(async (payload) => events(payload.instructions.includes("Write a Hungarian report") ? "Teljes jelentés" : "R".repeat(1500)));
    await readAnalysisResponse(await handleFigmaAnalysis(request({ layers, consent: true })), () => {});
    const calls = streamResponse.mock.calls.map(([payload]) => payload);
    const fragments = calls.filter((payload) => payload.input[0].content.startsWith("Figma structure part ")).map((payload) => payload.input[0].content.split("\n").slice(1).join("\n"));
    expect(fragments.join("")).toBe(JSON.stringify(layers));
    expect(calls.some((payload) => payload.input[0].content.startsWith("[1]"))).toBe(true);
    expect(calls.every((payload) => payload.input[0].content.length < 17_000)).toBe(true);
  });
  it.each(["response.incomplete", "response.refusal.done"])("does not mark %s complete or replay it", async (terminal) => {
    streamResponse.mockResolvedValue(events("Részleges jelentés", terminal));
    await expect(readAnalysisResponse(await handleFigmaAnalysis(request({ layers: prepareFigmaAnalysis(JSON.stringify(node)), consent: true })), () => {})).rejects.toThrow(/Nem készült teljes/);
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("rejects a streamed input over the byte budget before inference", async () => {
    expect((await handleFigmaAnalysis(request({ padding: "x".repeat(MAX_ANALYSIS_BYTES) }))).status).toBe(413);
    expect(streamResponse).not.toHaveBeenCalled();
  });
  it("rejects an interrupted response without losing delivered text", async () => {
    const seen: unknown[] = [];
    await expect(readAnalysisResponse(new Response(JSON.stringify({ type: "delta", text: "Részlet" }) + "\n"), (event) => seen.push(event))).rejects.toThrow(/félbeszakadt/);
    expect(seen).toContainEqual({ type: "delta", text: "Részlet" });
  });
});