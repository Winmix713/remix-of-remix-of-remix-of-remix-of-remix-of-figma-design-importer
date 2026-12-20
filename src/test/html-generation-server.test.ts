import { beforeEach, describe, expect, it, vi } from "vitest";

const { streamResponse } = vi.hoisted(() => ({ streamResponse: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async (original) => ({ ...await original<typeof import("@lovable.dev/ai-gateway")>(), streamResponse }));
import { handleGeneration } from "@/lib/html-generation.server";
import { MAX_GENERATION_BYTES, readGenerationResponse } from "@/lib/html-generation";
import { PaymentRequiredError, RequestRejectedError } from "@lovable.dev/ai-gateway";
import { generationPlan, MAX_NOTE_CHARS, MULTIPASS_WARNING, PART_CHARS, SOURCE_KEYS } from "@/lib/generation-pipeline";

const sources = { figmaDesign: "const data={};", jsx: "<main>Hello</main>", jsxCss: "main{}", figmaCss: "main{color:red}" };
const files = { html: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body>Hello</body></html>', css: "main{color:red}", warnings: [] };
function request(body: unknown = sources, origin = "http://localhost:8080") {
  return new Request("http://localhost:8080/api/generate-html", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function* events(output = JSON.stringify(files), terminal = "response.completed") {
  yield { type: "response.output_text.delta", delta: output };
  yield { type: terminal };
}
beforeEach(() => { streamResponse.mockReset(); });
describe("generation server", () => {
  it("sends exactly the four sources to the original model and returns complete files", async () => {
    streamResponse.mockResolvedValue(events());
    const received: unknown[] = [];
    await readGenerationResponse(await handleGeneration(request()), (event) => received.push(event));
    expect(received).toContainEqual({ type: "result", files });
    const payload = streamResponse.mock.calls[0]?.[0];
    expect(payload.model).toBe("openai/gpt-6.1-sol");
    expect(payload.input[0].content).toContain(JSON.stringify(sources));
    expect(payload).not.toHaveProperty("apiToken");
  });
  it("rejects foreign origin and token-bearing input before inference", async () => {
    expect((await handleGeneration(request(sources, "https://foreign.example"))).status).toBe(403);
    expect((await handleGeneration(request({ ...sources, apiToken: "test-only" }))).status).toBe(400);
    expect(streamResponse).not.toHaveBeenCalled();
  });
  it("analyzes all 5000 CSS lines in bounded parts before generating", async () => {
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference: "All styles analyzed; main is red." } : files)));
    const large = { ...sources, figmaCss: Array.from({ length: 5000 }, (_, i) => `.x${i}{color:red}`).join("\n") };
    const received: unknown[] = [];
    await readGenerationResponse(await handleGeneration(request(large)), (event) => received.push(event));
    const parts = streamResponse.mock.calls.filter(([payload]) => payload.text.format.name === "source_reference").map(([payload]) => payload.input[0].content.split("\n").slice(1).join("\n"));
    expect(parts.join("")).toBe(large.figmaCss);
    expect(received).toContainEqual({ type: "result", files: { ...files, warnings: [MULTIPASS_WARNING] } });
  });
  it.each(["response.incomplete", "response.refusal.done"])("does not export %s", async (terminal) => {
    streamResponse.mockResolvedValue(events(JSON.stringify(files), terminal));
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow(/Nem készült teljes/);
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("handles SDK-thrown failures without replaying inference", async () => {
    streamResponse.mockResolvedValue((async function* () { yield { type: "response.output_text.delta", delta: "{" }; throw new Error("SDK failure"); })());
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow();
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("rejects malformed model output", async () => {
    streamResponse.mockResolvedValue(events("{}"));
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow();
  });
  it("rejects oversized request bodies without trusting declared content length", async () => {
    const response = await handleGeneration(request({ ...sources, figmaCss: "x".repeat(MAX_GENERATION_BYTES + 1) }));
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("8 MB") });
    expect(streamResponse).not.toHaveBeenCalled();
  });
  it("processes large allowed sources without sending the full context to one call", async () => {
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference: "main color:red" } : files)));
    const large = { ...sources, figmaCss: '.x{color:red}\n'.repeat(60_000) };
    await readGenerationResponse(await handleGeneration(request(large)), () => {});
    const analysis = streamResponse.mock.calls.filter(([payload]) => payload.text.format.name === "source_reference");
    expect(analysis.map(([payload]) => payload.input[0].content.split("\n").slice(1).join("\n")).join("")).toBe(large.figmaCss);
    expect(streamResponse.mock.calls.every(([payload]) => payload.truncation === "disabled" && payload.input[0].content.length < PART_CHARS + 1000)).toBe(true);
    expect(streamResponse.mock.calls.at(-1)?.[0].text.format.name).toBe("generated_files");
  });
  it("covers a 4.3-million-character file with 23 sequential analyses and one final call", async () => {
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference: "Main layout reference" } : files)));
    const figmaDesign = "x".repeat(4_300_000);
    await readGenerationResponse(await handleGeneration(request({ ...sources, figmaDesign })), () => {});
    const parts = streamResponse.mock.calls.filter(([payload]) => payload.text.format.name === "source_reference");
    expect(parts).toHaveLength(23);
    expect(parts.map(([payload]) => payload.input[0].content.split("\n").slice(1).join("\n")).join("")).toBe(figmaDesign);
    expect(streamResponse).toHaveBeenCalledTimes(24);
    expect(parts.every(([payload]) => payload.truncation === "disabled")).toBe(true);
  });
  it("merges long references hierarchically and includes all four source families", async () => {
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference: "R".repeat(1900) } : files)));
    const large = Object.fromEntries(SOURCE_KEYS.map((key) => [key, `${key}:` + "x".repeat(1_000_000)]));
    const received: unknown[] = [];
    await readGenerationResponse(await handleGeneration(request(large)), (event) => received.push(event));
    const calls = streamResponse.mock.calls.map(([payload]) => payload);
    expect(calls.some((payload) => payload.input[0].content.includes("merge level"))).toBe(true);
    const final = calls.at(-1);
    for (const key of SOURCE_KEYS) expect(final?.input[0].content).toContain(`AI-REFERENCE for ${key}`);
    expect(final?.input[0].content.length).toBeLessThan(48_000);
    expect(received).toContainEqual({ type: "stage", message: expect.stringContaining("Referenciák összehangolása") });
  });
  it("does not generate final files when an analysis is invalid or interrupted", async () => {
    streamResponse.mockResolvedValue(events(JSON.stringify({ reference: "x".repeat(MAX_NOTE_CHARS + 1) })));
    await expect(readGenerationResponse(await handleGeneration(request({ ...sources, figmaCss: "x".repeat(60_000) })), () => {})).rejects.toThrow();
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it.each([2259, MAX_NOTE_CHARS])("preserves a %i-character reference without truncation or retry", async (length) => {
    const reference = "R".repeat(length - 8) + "END-MARK";
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference } : files)));
    const received: unknown[] = [];
    await readGenerationResponse(await handleGeneration(request({ ...sources, figmaCss: "x".repeat(60_000) })), (event) => received.push(event));
    expect(streamResponse).toHaveBeenCalledTimes(2);
    expect(streamResponse.mock.calls.at(-1)?.[0].input[0].content).toContain(reference);
    expect(streamResponse.mock.calls[0]?.[0].text.format.schema.properties.reference.maxLength).toBe(MAX_NOTE_CHARS);
    expect(received).toContainEqual({ type: "result", files: { ...files, warnings: [MULTIPASS_WARNING] } });
  });
  it("merges maximum-length notes within the conservative call estimate", async () => {
    const large = { ...sources, figmaDesign: "x".repeat(4_300_000) };
    streamResponse.mockImplementation(async (payload) => events(JSON.stringify(payload.text.format.name === "source_reference" ? { reference: "R".repeat(MAX_NOTE_CHARS) } : files)));
    await readGenerationResponse(await handleGeneration(request(large)), () => {});
    expect(streamResponse).toHaveBeenCalledTimes(28);
    expect(streamResponse.mock.calls.length).toBeLessThanOrEqual(generationPlan(large).maxCalls);
    expect(streamResponse.mock.calls.at(-1)?.[0].input[0].content.length).toBeLessThan(48_000);
  });
  it.each([
    ["{", "JSON"],
    [JSON.stringify({ reference: " " }), "üres"],
    [JSON.stringify({ reference: "x".repeat(MAX_NOTE_CHARS + 1) }), "4000 karakteres"],
  ])("explains invalid analysis without replaying inference", async (output, reason) => {
    streamResponse.mockResolvedValue(events(output));
    await expect(readGenerationResponse(await handleGeneration(request({ ...sources, figmaCss: "x".repeat(60_000) })), () => {})).rejects.toThrow(reason);
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("identifies final file validation failures without exposing source content", async () => {
    streamResponse.mockResolvedValue(events(JSON.stringify({ ...files, html: "PRIVATE-SOURCE" })));
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow("nem teljes HTML-dokumentumot");
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("stops between source parts when the caller cancels", async () => {
    const controller = new AbortController();
    streamResponse.mockImplementation(async () => (async function* () {
      yield { type: "response.output_text.delta", delta: JSON.stringify({ reference: "red" }) };
      controller.abort();
      yield { type: "response.completed" };
    })());
    const req = new Request(request({ ...sources, figmaCss: "x".repeat(60_000) }), { signal: controller.signal });
    await expect(readGenerationResponse(await handleGeneration(req), () => {})).rejects.toThrow();
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("explains model context limits without truncating or retrying", async () => {
    streamResponse.mockResolvedValue((async function* () {
      yield { type: "response.output_text.delta", delta: "{" };
      throw new RequestRejectedError("context_length_exceeded");
    })());
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow(/AI egyszerre feldolgozható szöveghosszát/);
    expect(streamResponse).toHaveBeenCalledOnce();
  });
  it("rejects a stream with valid files but no completed event", async () => {
    streamResponse.mockResolvedValue((async function* () { yield { type: "response.output_text.delta", delta: JSON.stringify(files) }; })());
    await expect(readGenerationResponse(await handleGeneration(request()), () => {})).rejects.toThrow();
  });
  it("rejects high-call input before spending any AI credits", async () => {
    const response = await handleGeneration(request({ ...sources, figmaDesign: "x".repeat(7_000_000) }));
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("Nem indult AI-hívás") });
    expect(streamResponse).not.toHaveBeenCalled();
  });
  it("stops on payment failure without retrying or generating final files", async () => {
    streamResponse.mockImplementationOnce(async () => events(JSON.stringify({ reference: "First part" })))
      .mockRejectedValueOnce(new PaymentRequiredError("Payment required"));
    await expect(readGenerationResponse(await handleGeneration(request({ ...sources, figmaCss: "x".repeat(300_000) })), () => {})).rejects.toThrow(/új próbálkozás elölről indul/);
    expect(streamResponse).toHaveBeenCalledTimes(2);
  });
});