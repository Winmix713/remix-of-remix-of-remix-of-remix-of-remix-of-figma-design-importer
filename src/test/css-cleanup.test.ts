import { describe, expect, it } from "vitest";
import { cleanFigmaCss } from "@/lib/css-cleanup";

describe("conservative CSS cleanup", () => {
  it("removes empty style blocks and blank lines but retains empty cascade layers", () => {
    const result = cleanFigmaCss("\n\n.empty { }\n\n@layer base;\n\n.a {\n\n color: red;\n\n}\n");
    expect(result.css).not.toContain(".empty");
    expect(result.css).toContain("@layer base;");
    expect(result.css).not.toContain("\n\n");
    expect(result.removedRules).toBe(1);
  });
  it("removes consecutive identical defaults and coordinates only within one layer", () => {
    const result = cleanFigmaCss("/* A */\nbox-sizing: border-box;\nbox-sizing: border-box;\nleft: 2px;\nleft: 2px;\nopacity: 0;\nopacity: 0;\n/* B */\nopacity: 0;");
    expect(result.removedDeclarations).toBe(3);
    expect(result.css.match(/opacity:0/g)).toHaveLength(2);
    expect(result.css).toContain("/* B */");
  });
  it("preserves defaults, distinct coordinates, fallbacks, importance and shorthand order", () => {
    const source = ".a{box-sizing:border-box;opacity:1;left:0;left:2px;display:block;display:grid;left:2px!important;left:2px;margin-left:0;margin:2px;margin-left:0}";
    expect(cleanFigmaCss(source).css).toBe(source);
  });
  it("retains separate identical rules, nesting, comments and layer identities", () => {
    const source = "@media (min-width: 10px){.a{left:0}/* layer */.b{left:0}.a{left:0}}";
    expect(cleanFigmaCss(source).css).toBe(source);
  });
  it("preserves whitespace-sensitive values, data URLs, calc and quoted content", () => {
    const source = '.a {\n\n--x:  ;\ncontent: "a  b; {}";\nwidth: calc(100% - 2px);\nbackground: url("data:image/svg+xml;utf8,<svg>{}</svg>");\n}';
    const result = cleanFigmaCss(source);
    expect(result.css).toContain("--x:  ;");
    expect(result.css).toContain('content:"a  b; {}"');
    expect(result.css).toContain("calc(100% - 2px)");
    expect(result.css).toContain('url("data:image/svg+xml;utf8,<svg>{}</svg>")');
  });
  it("rejects malformed input without returning a partial replacement", () => {
    expect(() => cleanFigmaCss('.a{content:"unfinished}')).toThrow("változatlan maradt");
  });
  it("computes actual UTF-8 byte savings and line counts for large Figma exports", () => {
    const source = Array.from({ length: 2200 }, (_, i) => `/* Réteg ${i} */\n\nposition: absolute;\nleft: ${i}px;\nleft: ${i}px;\n\n`).join("");
    const result = cleanFigmaCss(source);
    expect(result.removedDeclarations).toBe(2200);
    expect(result.beforeBytes).toBe(new TextEncoder().encode(source).byteLength);
    expect(result.afterBytes).toBe(new TextEncoder().encode(result.css).byteLength);
    expect(result.savedPercent).toBeCloseTo((1 - result.afterBytes / result.beforeBytes) * 100);
    expect(result.afterLines).toBe(result.css.split("\n").length);
    expect(result.css).toContain("left:2199px");
    expect(cleanFigmaCss(result.css).css).toBe(result.css);
  });
});