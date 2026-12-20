import { z } from "zod";

// Transport/memory budget, not a token limit. The model validates its own context;
// truncation stays disabled so an accepted request never silently loses sources.
export const MAX_GENERATION_BYTES = 8_000_000;
export class GenerationSizeError extends Error {
  constructor() {
    super("A négy forrás együtt meghaladja a 8 MB-os méretkorlátot. A bemenetek megmaradtak; semmit nem vágtunk le.");
  }
}
export const MAX_OUTPUT_BYTES = 2_000_000;
const code = z.string().refine((value) => value.trim().length > 0, "Minden kódforrás kitöltése szükséges.");
export const generationSourcesSchema = z.object({
  figmaDesign: code,
  jsx: code,
  jsxCss: code,
  figmaCss: code,
}).strict();
export type GenerationSources = z.infer<typeof generationSourcesSchema>;
export const generatedFilesSchema = z.object({
  html: code,
  css: code,
  warnings: z.array(z.string()),
}).strict();
export type GeneratedFiles = z.infer<typeof generatedFilesSchema>;
export const generationEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), characters: z.number() }),
  z.object({ type: z.literal("stage"), message: z.string() }),
  z.object({ type: z.literal("result"), files: generatedFilesSchema }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type GenerationEvent = z.infer<typeof generationEventSchema>;

export function validateSources(input: unknown): GenerationSources {
  const sources = generationSourcesSchema.parse(input);
  if (new TextEncoder().encode(JSON.stringify(sources)).byteLength > MAX_GENERATION_BYTES) {
    throw new GenerationSizeError();
  }
  return sources;
}

export function validateGeneratedFiles(input: unknown): GeneratedFiles {
  const files = generatedFilesSchema.parse(input);
  if (!/^\s*<!doctype html>/i.test(files.html) || !/<html\b/i.test(files.html) || !/<\/html>\s*$/i.test(files.html)) {
    throw new Error("Az AI nem teljes HTML-dokumentumot adott vissza. Próbáld újra.");
  }
  const linked = [...files.html.matchAll(/<link\b[^>]*>/gi)].some(([tag]) =>
    /\brel\s*=\s*["']stylesheet["']/i.test(tag) && /\bhref\s*=\s*["'](?:\.\/)?styles\.css["']/i.test(tag));
  if (!linked) throw new Error("A HTML nem hivatkozik a styles.css fájlra. Próbáld újra.");
  return files;
}

/** Read our validated NDJSON protocol, never raw HTML or executable source. */
export async function readGenerationResponse(response: Response, onEvent: (event: GenerationEvent) => void) {
  if (!response.ok || !response.body) {
    const detail: unknown = await response.json().catch(() => null);
    const parsed = z.object({ message: z.string() }).safeParse(detail);
    throw new Error(parsed.success ? parsed.data.message : "A generálás nem indult el. Próbáld újra.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const consume = (line: string) => {
    if (!line.trim()) return;
    const event = generationEventSchema.parse(JSON.parse(line));
    if (finished) throw new Error("Érvénytelen válasz a generálástól.");
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "result") {
      validateGeneratedFiles(event.files);
      finished = true;
    }
    onEvent(event);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      if (new TextEncoder().encode(buffer).byteLength > MAX_OUTPUT_BYTES) throw new Error("Az AI válasza túl nagy.");
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        consume(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
      if (done) break;
    }
    consume(buffer);
    if (!finished) throw new Error("A válasz félbeszakadt. Nem készült letölthető eredmény; újrapróbálás használati költséggel járhat.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}