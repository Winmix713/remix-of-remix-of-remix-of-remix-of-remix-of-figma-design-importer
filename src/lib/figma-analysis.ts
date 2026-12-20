import { z } from "zod";

export const MAX_ANALYSIS_BYTES = 2_000_000;
export const ANALYSIS_PART_CHARS = 16_000;
const layerSchema = z.object({
  id: z.string(), name: z.string(), type: z.string(), parentId: z.string().nullable(),
  text: z.string(), componentId: z.string(), childCount: z.number().int().nonnegative(),
}).strict();
export const analysisInputSchema = z.object({ layers: z.array(layerSchema).min(1).max(30_000), consent: z.literal(true) }).strict();
export type AnalysisInput = z.infer<typeof analysisInputSchema>;
export const analysisEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), message: z.string() }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type AnalysisEvent = z.infer<typeof analysisEventSchema>;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Only structural fields leave the browser. Token fields and file metadata never do. */
export function prepareFigmaAnalysis(text: string): AnalysisInput["layers"] {
  if (new TextEncoder().encode(text).byteLength > 20 * 1024 * 1024) throw new Error("A node-adatok meghaladják a 20 MB-os korlátot. Válassz kisebb keretet; semmit nem csonkítunk.");
  let data: Record<string, unknown> | null;
  try { data = record(JSON.parse(text)); }
  catch { throw new Error("Nem érvényes JSON. Másold be a teljes Figma-node-választ, a nyitó és záró kapcsos zárójellel együtt."); }
  if (!data) throw new Error("Figma-node objektum szükséges.");
  const nodes = record(data["nodes"]);
  const roots = nodes ? Object.values(nodes).map((entry) => record(entry)?.["document"]) : [data["document"] ?? data];
  const stack = roots.map((node) => ({ node, parentId: null as string | null }));
  const layers: AnalysisInput["layers"] = [];
  while (stack.length) {
    const item = stack.pop();
    if (!item) break;
    const node = record(item.node);
    if (!node || typeof node["id"] !== "string" || typeof node["type"] !== "string") throw new Error("Hiányzó rétegazonosító vagy rétegtípus. Ellenőrizd, hogy a teljes document és children adatok szerepelnek-e a JSON-ban.");
    const children = node["children"];
    if (children !== undefined && !Array.isArray(children)) throw new Error("A children mezőnek réteglistának kell lennie.");
    const childList = Array.isArray(children) ? children : [];
    layers.push({ id: node["id"], name: typeof node["name"] === "string" ? node["name"] : "", type: node["type"], parentId: item.parentId, text: typeof node["characters"] === "string" ? node["characters"] : "", componentId: typeof node["componentId"] === "string" ? node["componentId"] : "", childCount: childList.length });
    if (layers.length > 30_000) throw new Error("Legfeljebb 30 000 réteg elemezhető egy kérésben. Válassz kisebb keretet.");
    for (let i = childList.length - 1; i >= 0; i--) stack.push({ node: childList[i], parentId: node["id"] });
  }
  if (!layers.length) throw new Error("Nincs elemezhető réteg. A nodes mezőből hiányzik a document.");
  const input = analysisInputSchema.parse({ layers, consent: true });
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > MAX_ANALYSIS_BYTES) throw new Error("A rétegek szerkezeti adatai meghaladják a 2 MB-os elemzési korlátot. Válassz kisebb keretet; semmit nem vágunk le.");
  return input.layers;
}

export async function readAnalysisResponse(response: Response, onEvent: (event: AnalysisEvent) => void) {
  if (!response.ok || !response.body) {
    const data: unknown = await response.json().catch(() => null);
    const error = z.object({ message: z.string() }).safeParse(data);
    throw new Error(error.success ? error.data.message : "Az elemzés nem indult el. A bemenet megmaradt.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = false;
  let outputChars = 0;
  const consume = (line: string) => {
    if (!line.trim()) return;
    if (done) throw new Error("Érvénytelen elemzési válasz.");
    const event = analysisEventSchema.parse(JSON.parse(line));
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "delta") outputChars += event.text.length;
    if (outputChars > 64_000) throw new Error("Az elemzés válasza túl nagy. A részleges eredmény megmaradt.");
    if (event.type === "done") done = true;
    onEvent(event);
  };
  try {
    for (;;) {
      const next = await reader.read();
      buffer += next.done ? decoder.decode() : decoder.decode(next.value, { stream: true });
      if (buffer.length > 128_000) throw new Error("Túl nagy elemzési válasz.");
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        consume(buffer.slice(0, newline)); buffer = buffer.slice(newline + 1);
      }
      if (next.done) break;
    }
    consume(buffer);
    if (!done) throw new Error("Az elemzés félbeszakadt. A részleges szöveg megmaradt; új kérés újabb költséggel járhat.");
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}