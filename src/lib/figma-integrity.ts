export type FigmaIntegrity = {
  ok: boolean;
  sourceNodes: number;
  exportedNodes: number;
  missingValues: number;
  changedValues: number;
  warnings: string[];
};

/** Parse only the JSON literal; never evaluate uploaded JavaScript. */
export function readExportedFigmaData(source: string): unknown {
  const marker = "const figmaData = ";
  const start = source.indexOf(marker);
  const end = source.indexOf("\n\n// Helper function to extract styles and properties", start);
  if (start < 0 || end < 0 || !source.trimEnd().endsWith("export { figmaData, figmaStyles };")) {
    throw new Error("A figma-design.js hiányos vagy nem támogatott formátumú. Nem futtatjuk a fájl kódját.");
  }
  const literal = source.slice(start + marker.length, end).trim();
  if (!literal.endsWith(";")) throw new Error("A Figma-adatok vége hiányzik az exportból.");
  return JSON.parse(literal.slice(0, -1));
}

function nodeCount(data: unknown): number {
  let count = 0;
  const stack = [data];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== "object") continue;
    if (!Array.isArray(value) && "id" in value && "type" in value) count++;
    for (const child of Object.values(value)) stack.push(child);
  }
  return count;
}

/** Compare every JSON value, not only layer IDs or source length. */
export function checkFigmaIntegrity(data: unknown, source: string): FigmaIntegrity {
  const result: FigmaIntegrity = { ok: false, sourceNodes: nodeCount(data), exportedNodes: 0, missingValues: 0, changedValues: 0, warnings: [] };
  let exported: unknown;
  try { exported = readExportedFigmaData(source); }
  catch {
    result.warnings.push("Az export csonka vagy nem olvasható: nem készült ellenőrzött figma-design.js. Importáld újra a keretet.");
    return result;
  }
  result.exportedNodes = nodeCount(exported);
  const stack: { expected: unknown; actual: unknown; path: string }[] = [{ expected: data, actual: exported, path: "$" }];
  while (stack.length) {
    const pair = stack.pop();
    if (!pair) break;
    const { expected, actual, path } = pair;
    if (expected && typeof expected === "object") {
      if (!actual || typeof actual !== "object" || Array.isArray(expected) !== Array.isArray(actual)) {
        result.changedValues++;
        if (result.warnings.length < 8) result.warnings.push(`Eltérő vagy csonka tartalom: ${path}`);
        continue;
      }
      const e = Object.entries(expected);
      for (const [key, value] of e) {
        if (!Object.hasOwn(actual, key)) {
          result.missingValues++;
          if (result.warnings.length < 8) result.warnings.push(`Hiányzó tartalom: ${path}.${key}`);
        } else stack.push({ expected: value, actual: Reflect.get(actual, key), path: `${path}.${key}` });
      }
      result.changedValues += Object.keys(actual).filter((key) => !Object.hasOwn(expected, key)).length;
    } else if (expected !== actual) {
      result.changedValues++;
      if (result.warnings.length < 8) result.warnings.push(`Eltérő vagy csonka érték: ${path}`);
    }
  }
  result.ok = result.missingValues === 0 && result.changedValues === 0;
  if (!result.ok && !result.warnings.length) result.warnings.push("Az export nem egyezik a lekért adatokkal.");
  return result;
}