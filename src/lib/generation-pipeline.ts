import type { GenerationSources } from "./html-generation";

// Conservative character budgets, not claims about the model's token window.
export const DIRECT_SOURCE_CHARS = 48_000;
export const PART_CHARS = 16_000;
export const REFERENCE_CHARS = 10_000;
export const NOTE_CHARS = 2_000;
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
  return { multipass, analysisCalls };
}