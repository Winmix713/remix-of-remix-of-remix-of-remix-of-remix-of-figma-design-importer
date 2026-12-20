import type { GenerationSources } from "./html-generation";

// Conservative character budgets, not token counts. The existing model supports
// 1,050,000 context tokens; 192k characters leaves ample space for instructions/output.
export const DIRECT_SOURCE_CHARS = 48_000;
export const PART_CHARS = 192_000;
export const MERGE_BATCH = 8;
export const MAX_PIPELINE_CALLS = 40;
export const REFERENCE_CHARS = 10_000;
// Prompt target and accepted hard limit are separate; never slice an AI reference.
export const NOTE_CHARS = 2_000;
export const MAX_NOTE_CHARS = 4_000;
export const SOURCE_KEYS = ["figmaDesign", "jsx", "jsxCss", "figmaCss"] as const;
export const MULTIPASS_WARNING = "Többlépcsős generálás: minden forrásrész elemzésre került, de a végső kód összevont AI-referenciákból készült. Ez nem veszteségmentes átalakítás: apró részletek, ismétlődő animációs állapotok és dinamikus működés egyszerűsödhetnek. Ellenőrizd az eredményt a Figmához képest.";

/** Exact partition, including Unicode surrogate pairs; fragments are data, not runnable code. */
export function splitSource(source: string, limit = PART_CHARS): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < source.length) {
    let end = Math.min(start + limit, source.length);
    const last = source.charCodeAt(end - 1);
    if (end < source.length && last >= 0xd800 && last <= 0xdbff) end--;
    parts.push(source.slice(start, end));
    start = end;
  }
  return parts;
}

export function generationPlan(sources: GenerationSources) {
  const multipass = JSON.stringify(sources).length > DIRECT_SOURCE_CHARS;
  const analysisCalls = multipass ? SOURCE_KEYS.reduce((sum, key) => sum + (sources[key].length > REFERENCE_CHARS ? splitSource(sources[key]).length : 0), 0) : 0;
  // Include numbered-reference overhead; this is an upper bound, not a price quote.
  let mergeCalls = 0;
  if (multipass) for (const key of SOURCE_KEYS) {
    if (sources[key].length <= REFERENCE_CHARS) continue;
    let notes = splitSource(sources[key]).length;
    while (notes * (MAX_NOTE_CHARS + 100) > REFERENCE_CHARS) {
      notes = Math.ceil(notes / MERGE_BATCH);
      mergeCalls += notes;
    }
  }
  const maxCalls = analysisCalls + mergeCalls + 1;
  return { multipass, analysisCalls, mergeCalls, maxCalls, blocked: maxCalls > MAX_PIPELINE_CALLS };
}

export function pipelineBudgetMessage(maxCalls: number) {
  return `Ez a feladat legfeljebb ${maxCalls} AI-hívást igényelne, ami meghaladja a ${MAX_PIPELINE_CALLS} hívásos biztonsági korlátot. Nem indult AI-hívás, így ez a próbálkozás nem használ AI-keretet. Csökkentsd a forrásokat, vagy használd a CSS tisztítását. A 8 MB befogadóképesség nem jelent ugyanekkora AI-feldolgozási keretet.`;
}