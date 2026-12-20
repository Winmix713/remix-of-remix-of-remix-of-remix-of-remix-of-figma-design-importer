import { parse, type Container, type Declaration } from "postcss";

export type CssCleanupResult = {
  css: string;
  beforeLines: number;
  afterLines: number;
  beforeBytes: number;
  afterBytes: number;
  savedPercent: number;
  removedDeclarations: number;
  removedRules: number;
};

/** Conservative cleanup: comments delimit Figma layers, even without selectors.
 * Never discard defaults, hidden layers, coordinates, fallbacks or cascade order.
 */
export function cleanFigmaCss(source: string): CssCleanupResult {
  let root;
  try { root = parse(source, { from: undefined }); }
  catch { throw new Error("A CSS nem értelmezhető biztonságosan. Az eredeti kód változatlan maradt; ellenőrizd a zárójeleket és az idézőjeleket."); }
  let removedDeclarations = 0;
  let removedRules = 0;
  const cleanContainer = (container: Container) => {
    let previous: Declaration | undefined;
    for (const node of [...(container.nodes ?? [])]) {
      if (node.type === "decl") {
        // Only adjacent exact duplicates: intervening declarations may be
        // shorthands, browser fallbacks or another layer's defaults.
        if (previous && previous.prop === node.prop && previous.value === node.value && previous.important === node.important && JSON.stringify(previous.raws.value) === JSON.stringify(node.raws.value) && previous.raws.important === node.raws.important) {
          node.remove();
          removedDeclarations++;
          continue;
        }
        previous = node;
        node.raws.between = ":";
      } else {
        previous = undefined;
        if (node.type === "rule" || node.type === "atrule") {
          cleanContainer(node);
          // Empty at-rules can declare cascade layers; do not remove those.
          if (node.type === "rule" && node.nodes.length === 0) {
            node.remove();
            removedRules++;
            continue;
          }
          node.raws.between = "";
          node.raws.after = "\n";
        }
      }
      // Values, selectors and comments are untouched, including calc spacing,
      // quoted content, URLs and whitespace-sensitive custom properties.
      node.raws.before = "\n";
    }
    container.raws.after = "";
    container.raws.semicolon = true;
  };
  cleanContainer(root);
  const compact = root.toString().trim();
  const beforeBytes = new TextEncoder().encode(source).byteLength;
  const compactBytes = new TextEncoder().encode(compact).byteLength;
  // Never replace the input with a larger serialization.
  const css = compactBytes <= beforeBytes ? compact : source;
  const afterBytes = new TextEncoder().encode(css).byteLength;
  return {
    css,
    beforeLines: source ? source.split(/\r\n|\r|\n/).length : 0,
    afterLines: css ? css.split(/\r\n|\r|\n/).length : 0,
    beforeBytes, afterBytes,
    savedPercent: beforeBytes ? (beforeBytes - afterBytes) / beforeBytes * 100 : 0,
    removedDeclarations: css === source ? 0 : removedDeclarations,
    removedRules: css === source ? 0 : removedRules,
  };
}