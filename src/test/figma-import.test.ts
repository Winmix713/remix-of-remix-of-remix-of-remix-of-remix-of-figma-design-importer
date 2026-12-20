import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_FIGMA_RESPONSE_BYTES,
  buildFigmaDesignFile,
  checkFigmaUrl,
  describeFigmaFailure,
  importFigmaDesign,
  parseFigmaUrl,
  readFigmaFramePreview,
  verifyFigmaFrame,
  type FigmaNodesResponse,
} from "@/lib/figma-import";

const EXAMPLE_URL =
  "https://www.figma.com/design/orn6QTb7yriiUdj5Jj2FMG/Untitled?node-id=1-44&t=XwjxuLeZKCVxByZ2-4";

function readExampleData(): FigmaNodesResponse {
  const example = readFileSync(path.resolve(__dirname, "fixtures/figma-design.example.js"), "utf8");
  const start = example.indexOf("const figmaData = ") + "const figmaData = ".length;
  const end = example.indexOf("\n};\n", start) + 2;
  return JSON.parse(example.slice(start, end)) as FigmaNodesResponse;
}

afterEach(() => vi.unstubAllGlobals());

describe("figma import", () => {
  it("reads the file key and node ID from a Figma link", () => {
    expect(parseFigmaUrl(EXAMPLE_URL)).toEqual({
      fileKey: "orn6QTb7yriiUdj5Jj2FMG",
      nodeId: "1:44",
    });
  });

  it("rejects a link with no frame selected", () => {
    expect(() =>
      parseFigmaUrl("https://www.figma.com/design/orn6QTb7yriiUdj5Jj2FMG/Untitled"),
    ).toThrow(/not a specific frame/);
  });

  it.each([
    ["not a link", /not a complete link/],
    ["https://example.com/design/abc/Untitled?node-id=1-44", /does not point to figma\.com/],
    [
      "https://www.figma.com/board/abc/Untitled?node-id=1-44",
      /Only Figma design, file and prototype links/,
    ],
    ["https://www.figma.com/design/?node-id=1-44", /missing its file key/],
    ["https://www.figma.com/design/abc/Untitled?node-id=banana", /frame ID "banana"/],
  ])("catches the malformed link %s before any import", (link, message) => {
    const check = checkFigmaUrl(link);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.message).toMatch(message);
  });

  it("tells permission, token, scope and rate-limit failures apart", () => {
    const fail = (status: number, detail: string, retryAfterSeconds: number | null = null) =>
      describeFigmaFailure({ status, detail, retryAfterSeconds, rateLimitType: null });

    expect(fail(403, "Invalid token").kind).toBe("token");
    expect(fail(403, "Invalid scope(s): this endpoint requires file_content:read").kind).toBe(
      "scope",
    );
    expect(fail(403, "Forbidden").kind).toBe("permission");
    expect(fail(404, "Not found").kind).toBe("not-found");

    const limited = fail(429, "Rate limit exceeded", 30);
    expect(limited.kind).toBe("rate-limit");
    expect(limited.steps[0]).toBe("Wait 30 seconds, then check access again.");
  });

  it("generates the same figma-design.js as the reference example", () => {
    const example = readFileSync(
      path.resolve(__dirname, "fixtures/figma-design.example.js"),
      "utf8",
    );
    const data: unknown = readExampleData();

    const generated = buildFigmaDesignFile({
      data,
      nodeName: "Frame 2121452782",
      fileKey: "orn6QTb7yriiUdj5Jj2FMG",
      nodeId: "1:44",
      sourceUrl: EXAMPLE_URL,
      importedAt: new Date("2026-12-19T19:39:59.925Z"),
    });

    expect(generated).toBe(example);
  });

  it("distinguishes empty, file-only and ambiguous frame links", () => {
    expect(checkFigmaUrl("")).toMatchObject({ ok: false, code: "empty" });
    expect(checkFigmaUrl("https://www.figma.com/design/abc/Untitled")).toMatchObject({
      ok: false,
      code: "frame-required",
    });
    expect(
      checkFigmaUrl("https://www.figma.com/design/abc/Untitled?node-id=1-2&node-id=3-4"),
    ).toMatchObject({
      ok: false,
      code: "ambiguous-frame",
    });
  });

  it("rejects credentials and custom ports instead of sending them to Figma", () => {
    expect(checkFigmaUrl("https://user@figma.com/design/abc/Untitled?node-id=1-2")).toMatchObject({
      ok: false,
      code: "credentials",
    });
    expect(
      checkFigmaUrl("https://www.figma.com:444/design/abc/Untitled?node-id=1-2"),
    ).toMatchObject({
      ok: false,
      code: "port",
    });
  });

  it("normalizes branch and instance node identifiers", () => {
    expect(
      parseFigmaUrl(
        "https://www.figma.com/design/main/branch/branchKey/Untitled?node-id=I1-44;2-3",
      ),
    ).toEqual({ fileKey: "branchKey", nodeId: "I1:44;2:3" });
  });

  it("verifies the selected frame and returns only safe metadata", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(readExampleData()), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const preview = await verifyFigmaFrame({ figmaUrl: EXAMPLE_URL, apiToken: "test-token" });

    expect(preview).toEqual({
      fileKey: "orn6QTb7yriiUdj5Jj2FMG",
      nodeId: "1:44",
      nodeName: "Frame 2121452782",
      width: 558,
      height: 558,
      sourceVersion: "2434757097420715528",
      lastModified: "2026-12-19T19:35:22Z",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/v1/files/orn6QTb7yriiUdj5Jj2FMG/nodes?ids=1%3A44",
    );
  });

  it("makes no provider request for a rejected link or an already-cancelled request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      verifyFigmaFrame({ figmaUrl: "not a link", apiToken: "test-token" }),
    ).rejects.toThrow(/not a complete link/);
    await expect(
      verifyFigmaFrame({ figmaUrl: EXAMPLE_URL, apiToken: "test-token" }, () => {}, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a selected layer that is not a frame", () => {
    const data = readExampleData();
    const document = data.nodes?.["1:44"]?.document;
    if (!document) throw new Error("Fixture frame is missing");
    document.type = "TEXT";

    expect(() =>
      readFigmaFramePreview(data, { fileKey: "orn6QTb7yriiUdj5Jj2FMG", nodeId: "1:44" }),
    ).toThrow(/selects a text, not a frame/);
  });

  it("requires a fresh verification when the source version changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify(readExampleData()), { status: 200 })),
    );

    await expect(
      importFigmaDesign({ figmaUrl: EXAMPLE_URL, apiToken: "test-token" }, () => {}, {
        expectedSourceVersion: "an-older-version",
      }),
    ).rejects.toMatchObject({ kind: "source-changed" });
  });

  it("rejects an oversized response before downloading its body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("{}", {
          status: 200,
          headers: { "Content-Length": String(MAX_FIGMA_RESPONSE_BYTES + 1) },
        }),
      ),
    );

    await expect(
      verifyFigmaFrame({ figmaUrl: EXAMPLE_URL, apiToken: "test-token" }),
    ).rejects.toMatchObject({ kind: "oversized" });
  });
});
