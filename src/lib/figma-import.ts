// Figma import: URL + personal access token -> figma-design.js source.
// The token is only ever sent to api.figma.com in the X-Figma-Token header.
// It is never logged, stored or written into the generated file.

import { checkFigmaIntegrity, type FigmaIntegrity } from "./figma-integrity";

export type FigmaTarget = { fileKey: string; nodeId: string };

export type FigmaImportResult = FigmaTarget & {
  filename: string;
  nodeName: string;
  source: string;
  integrity: FigmaIntegrity;
};

export type FigmaFramePreview = FigmaTarget & {
  nodeName: string;
  width: number | null;
  height: number | null;
  sourceVersion: string | null;
  lastModified: string | null;
};

export type FigmaNodeDocument = {
  id?: string;
  name?: string;
  type?: string;
  absoluteBoundingBox?: { width?: unknown; height?: unknown };
};

export type FigmaNodesResponse = {
  nodes?: Record<string, { document?: FigmaNodeDocument } | null>;
  version?: unknown;
  lastModified?: unknown;
};

export const FIGMA_OUTPUT_FILENAME = "figma-design.js";
export const MAX_FIGMA_RESPONSE_BYTES = 20 * 1024 * 1024;
export const FIGMA_REQUEST_TIMEOUT_MS = 30_000;

export type FigmaLinkErrorCode =
  | "empty"
  | "invalid-url"
  | "host"
  | "credentials"
  | "port"
  | "unsupported-route"
  | "file-key"
  | "frame-required"
  | "ambiguous-frame"
  | "frame-id";

export type FigmaLinkCheck =
  { ok: true; target: FigmaTarget } | { ok: false; code: FigmaLinkErrorCode; message: string };

const bad = (code: FigmaLinkErrorCode, message: string): FigmaLinkCheck => ({
  ok: false,
  code,
  message,
});

/** Checks a pasted Figma link and reads its file key and frame ID, without any network call. */
export function checkFigmaUrl(value: string): FigmaLinkCheck {
  if (!value.trim()) {
    return bad("empty", "Paste a Figma frame link to continue.");
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return bad(
      "invalid-url",
      "This is not a complete link. Paste the link copied from Figma, starting with https://www.figma.com/.",
    );
  }
  if (url.protocol !== "https:" || !["figma.com", "www.figma.com"].includes(url.hostname)) {
    return bad("host", "This link does not point to figma.com. Paste the link copied from Figma.");
  }
  if (url.username || url.password) {
    return bad(
      "credentials",
      "Remove the account details before the @ sign, then paste the Figma link again.",
    );
  }
  if (url.port) {
    return bad(
      "port",
      "This Figma link uses a custom port. Copy the standard link to the selected frame again.",
    );
  }

  const segments = url.pathname.split("/").filter(Boolean);
  const kind = segments[0];
  if (!kind || !["design", "file", "proto"].includes(kind)) {
    return bad(
      "unsupported-route",
      "Only Figma design, file and prototype links can be imported. This link opens something else.",
    );
  }
  let fileKey = segments[1];
  // Branch links carry the branch's own file key after /branch/.
  if (segments[2] === "branch" && segments[3]) fileKey = segments[3];
  if (!fileKey || !/^[A-Za-z0-9]+$/.test(fileKey)) {
    return bad(
      "file-key",
      `The link is missing its file key, the code that follows /${kind}/ in a Figma link.`,
    );
  }

  const selectors = url.searchParams.getAll("node-id");
  if (selectors.length > 1) {
    return bad(
      "ambiguous-frame",
      "This link contains more than one frame selector. In Figma, copy the link to one selected frame again.",
    );
  }
  const rawNodeId = selectors[0];
  if (!rawNodeId) {
    return bad(
      "frame-required",
      "This link opens a file, not a specific frame. In Figma, right-click the frame and choose Copy/Paste as → Copy link to selection.",
    );
  }
  const nodeId = rawNodeId.replace(/-/g, ":");
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(nodeId)) {
    return bad(
      "frame-id",
      `The frame ID "${rawNodeId}" in this link is not valid. Copy the link to the frame again.`,
    );
  }
  return { ok: true, target: { fileKey, nodeId } };
}

export function parseFigmaUrl(value: string): FigmaTarget {
  const check = checkFigmaUrl(value);
  if (!check.ok) throw new Error(check.message);
  return check.target;
}

function singleLine(value: string) {
  return value.replace(/[\r\n\u2028\u2029]+/g, " ");
}

export function buildFigmaDesignFile(input: {
  data: unknown;
  nodeName: string;
  fileKey: string;
  nodeId: string;
  sourceUrl: string;
  importedAt: Date;
}): string {
  const { data, nodeName, fileKey, nodeId, sourceUrl, importedAt } = input;
  const id = JSON.stringify(nodeId);
  return `// Figma Node: ${singleLine(nodeName)}
// File Key: ${singleLine(fileKey)}
// Node ID: ${singleLine(nodeId)}
// Imported: ${importedAt.toISOString()}

// Raw Figma data - can be used with Figma API
const figmaData = ${JSON.stringify(data, null, 2)};

// Helper function to extract styles and properties
function extractFigmaStyles(data) {
  // This is a placeholder for more sophisticated extraction
  // You can expand this to extract colors, typography, components, etc.
  
  const result = {
    nodeName: ${JSON.stringify(nodeName)},
    fileKey: ${JSON.stringify(fileKey)},
    nodeID: ${id},
    sourceURL: ${JSON.stringify(sourceUrl)},
    components: [],
    styles: {},
  };

  // Try to extract node details if available
  if (data.nodes && data.nodes[${id}]) {
    const node = data.nodes[${id}];
    if (node.document) {
      // Extract basic properties
      result.type = node.document.type;
      if (node.document.style) {
        result.styles = node.document.style;
      }

      // Extract children
      if (node.document.children) {
        result.childrenCount = node.document.children.length;
      }
    }
  }

  return result;
}

// Extract useful information from the Figma data
const figmaStyles = extractFigmaStyles(figmaData);

export { figmaData, figmaStyles };
`;
}

export type FigmaErrorKind =
  | "token"
  | "scope"
  | "permission"
  | "not-found"
  | "rate-limit"
  | "network"
  | "missing-frame"
  | "non-frame"
  | "source-changed"
  | "timeout"
  | "oversized"
  | "server";

/** An import failure with the steps the user can take to recover. */
export class FigmaImportError extends Error {
  readonly kind: FigmaErrorKind;
  readonly steps: string[];

  constructor(kind: FigmaErrorKind, message: string, steps: string[]) {
    super(message);
    this.name = "FigmaImportError";
    this.kind = kind;
    this.steps = steps;
  }
}

export function formatWait(seconds: number) {
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (seconds < 60) return plural(Math.max(1, Math.ceil(seconds)), "second");
  if (seconds < 3600) return plural(Math.ceil(seconds / 60), "minute");
  if (seconds < 86400) return plural(Math.ceil(seconds / 3600), "hour");
  return plural(Math.ceil(seconds / 86400), "day");
}

/** Turns a failed Figma response into a message and recovery steps. */
export function describeFigmaFailure(input: {
  status: number;
  detail: string;
  retryAfterSeconds: number | null;
  rateLimitType: string | null;
}): FigmaImportError {
  const { status, detail, retryAfterSeconds, rateLimitType } = input;

  if (status === 403 && /scope/i.test(detail)) {
    return new FigmaImportError("scope", "This token is not allowed to read file contents.", [
      "In Figma, open Settings → Security → Personal access tokens and generate a new token.",
      "Under File content, choose Read only so the token gets the file_content:read scope.",
      "Paste the new token here and check access again.",
    ]);
  }
  if (status === 401 || (status === 403 && /token/i.test(detail))) {
    return new FigmaImportError("token", "Figma rejected this token.", [
      "Check that the whole token was pasted, with no spaces or missing characters.",
      "Tokens expire: in Figma, open Settings → Security → Personal access tokens and check it is still listed.",
      "If it is missing or expired, generate a new token with file_content:read and paste it here.",
    ]);
  }
  if (status === 403) {
    return new FigmaImportError("permission", "This token's Figma account cannot open this file.", [
      "Open the link in Figma while signed in to the account that created the token.",
      "If Figma asks for access, ask the file's owner to share it with that account (view access is enough).",
      "If the file belongs to another team or organisation, create the token from an account in it.",
    ]);
  }
  if (status === 404) {
    return new FigmaImportError("not-found", "Figma could not find this file for this token.", [
      "Figma answers this way when the file does not exist or the token's account cannot see it.",
      "Open the link in Figma with the account that created the token; if it does not open, ask the owner to share the file.",
      "If it opens, copy the link to the frame again and paste it here.",
    ]);
  }
  if (status === 429) {
    const steps = [
      retryAfterSeconds !== null
        ? `Wait ${formatWait(retryAfterSeconds)}, then check access again.`
        : "Wait a minute, then check access again.",
      "Avoid repeated attempts: each request counts against the limit.",
    ];
    if (rateLimitType === "low") {
      steps.push(
        "Figma applies its lowest limit to View and Collab seats. A token from an account with a Full or Dev seat in this file's team can import more often.",
      );
    } else {
      steps.push(
        "Other tools using the same token share this limit; pause them or use a separate token.",
      );
    }
    return new FigmaImportError("rate-limit", "Figma is limiting requests from this token.", steps);
  }
  return new FigmaImportError("server", `Figma returned an error (${status}).`, [
    "Wait a minute and try again.",
    "If it keeps failing, check status.figma.com for an ongoing incident.",
  ]);
}

function networkFailure() {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return new FigmaImportError(
    "network",
    offline ? "You are offline, so Figma could not be reached." : "Figma could not be reached.",
    [
      "Check your internet connection.",
      "An ad blocker, VPN or company firewall may be blocking api.figma.com: allow it or switch network.",
      "Try again once the connection is back.",
    ],
  );
}

function timeoutFailure() {
  return new FigmaImportError("timeout", "Figma took too long to respond.", [
    "Check your connection and try again.",
    "If the frame is very large, try a smaller frame or wait before retrying.",
  ]);
}

function oversizedFailure() {
  return new FigmaImportError("oversized", "This frame's data is too large to import safely.", [
    "Choose a smaller frame with fewer nested layers.",
    "The response limit is 20 MB; no partial file was created.",
  ]);
}

export type FigmaImportStage = "link" | "request" | "download" | "build" | "verify";
export type FigmaImportProgress = { stage: FigmaImportStage; bytes: number };
export type FigmaImportOptions = {
  signal?: AbortSignal;
  expectedSourceVersion?: string;
};

export const FIGMA_IMPORT_STAGES: { id: FigmaImportStage; label: string }[] = [
  { id: "link", label: "Checking the link" },
  { id: "request", label: "Contacting Figma" },
  { id: "download", label: "Receiving frame data" },
  { id: "build", label: "Preparing the frame" },
  { id: "verify", label: "Export teljességének ellenőrzése" },
];

async function readBody(response: Response, onBytes: (bytes: number) => void) {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_FIGMA_RESPONSE_BYTES)
      throw oversizedFailure();
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_FIGMA_RESPONSE_BYTES) {
      await reader.cancel();
      throw oversizedFailure();
    }
    text += decoder.decode(value, { stream: true });
    onBytes(bytes);
  }
  return text + decoder.decode();
}

async function failureDetail(response: Response) {
  try {
    const body = (await response.json()) as { err?: unknown; message?: unknown };
    const detail = body.err ?? body.message;
    return typeof detail === "string" ? detail : "";
  } catch {
    return "";
  }
}

function dimension(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Reads only safe frame metadata; raw node data stays inside the generated export. */
export function readFigmaFramePreview(
  data: FigmaNodesResponse,
  target: FigmaTarget,
): FigmaFramePreview {
  const { fileKey, nodeId } = target;
  const node = data.nodes?.[nodeId];
  if (!node?.document) {
    throw new FigmaImportError("missing-frame", `This file has no frame with ID ${nodeId}.`, [
      "The frame may have been deleted, or the link may come from another branch of the file.",
      "In Figma, right-click the frame, choose Copy/Paste as → Copy link to selection, and paste the new link here.",
    ]);
  }

  const document = node.document;
  if (document.id && document.id !== nodeId) {
    throw new FigmaImportError(
      "server",
      "Figma returned a different node than the one requested.",
      ["Copy the link to the selected frame again and retry."],
    );
  }
  if (document.type !== "FRAME") {
    const nodeType = document.type?.toLowerCase().replace(/_/g, " ") ?? "node";
    throw new FigmaImportError("non-frame", `This link selects a ${nodeType}, not a frame.`, [
      "In Figma, select the frame itself rather than a layer inside it.",
      "Right-click the frame and choose Copy/Paste as → Copy link to selection.",
    ]);
  }

  return {
    fileKey,
    nodeId,
    nodeName: singleLine(document.name?.trim() || nodeId),
    width: dimension(document.absoluteBoundingBox?.width),
    height: dimension(document.absoluteBoundingBox?.height),
    sourceVersion: typeof data.version === "string" ? data.version : null,
    lastModified: typeof data.lastModified === "string" ? data.lastModified : null,
  };
}

function cancelledError() {
  return new DOMException("The Figma request was cancelled.", "AbortError");
}

function requestFailure(cause: unknown, signal: AbortSignal | undefined, timedOut: boolean): Error {
  if (signal?.aborted) return cause instanceof Error ? cause : cancelledError();
  if (timedOut) return timeoutFailure();
  if (cause instanceof FigmaImportError) return cause;
  return networkFailure();
}

async function fetchFigmaNodes(
  input: { figmaUrl: string; apiToken: string },
  onProgress: (progress: FigmaImportProgress) => void,
  options: FigmaImportOptions,
): Promise<{ data: FigmaNodesResponse; target: FigmaTarget }> {
  onProgress({ stage: "link", bytes: 0 });
  const target = parseFigmaUrl(input.figmaUrl);
  const endpoint = `https://api.figma.com/v1/files/${encodeURIComponent(target.fileKey)}/nodes?ids=${encodeURIComponent(target.nodeId)}`;

  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  const callerSignal = options.signal;
  if (callerSignal?.aborted) throw cancelledError();
  callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, FIGMA_REQUEST_TIMEOUT_MS);

  try {
    onProgress({ stage: "request", bytes: 0 });
    let response: Response;
    try {
      response = await fetch(endpoint, {
        headers: { "X-Figma-Token": input.apiToken },
        signal: controller.signal,
      });
    } catch (cause) {
      throw requestFailure(cause, callerSignal, timedOut);
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      throw describeFigmaFailure({
        status: response.status,
        detail: await failureDetail(response),
        retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
        rateLimitType: response.headers.get("X-Figma-Rate-Limit-Type"),
      });
    }

    onProgress({ stage: "download", bytes: 0 });
    let text: string;
    try {
      const declaredBytes = Number(response.headers.get("Content-Length"));
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_FIGMA_RESPONSE_BYTES) {
        throw oversizedFailure();
      }
      text = await readBody(response, (bytes) => onProgress({ stage: "download", bytes }));
    } catch (cause) {
      throw requestFailure(cause, callerSignal, timedOut);
    }

    if (callerSignal?.aborted) throw cancelledError();
    onProgress({ stage: "build", bytes: 0 });
    let data: FigmaNodesResponse;
    try {
      data = JSON.parse(text) as FigmaNodesResponse;
    } catch {
      throw new FigmaImportError("server", "Figma sent a reply that could not be read.", [
        "Try again: the download may have been cut short.",
        "If it keeps failing, check status.figma.com for an ongoing incident.",
      ]);
    }
    return { data, target };
  } finally {
    clearTimeout(timeout);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}

export async function verifyFigmaFrame(
  input: { figmaUrl: string; apiToken: string },
  onProgress: (progress: FigmaImportProgress) => void = () => {},
  options: FigmaImportOptions = {},
): Promise<FigmaFramePreview> {
  const { data, target } = await fetchFigmaNodes(input, onProgress, options);
  return readFigmaFramePreview(data, target);
}

export async function importFigmaDesign(
  input: { figmaUrl: string; apiToken: string },
  onProgress: (progress: FigmaImportProgress) => void = () => {},
  options: FigmaImportOptions = {},
): Promise<FigmaImportResult> {
  const { data, target } = await fetchFigmaNodes(input, onProgress, options);
  const preview = readFigmaFramePreview(data, target);
  if (options.expectedSourceVersion && preview.sourceVersion !== options.expectedSourceVersion) {
    throw new FigmaImportError("source-changed", "This frame changed after access was verified.", [
      "Check access again to verify the latest version before importing.",
    ]);
  }

  onProgress({ stage: "build", bytes: 0 });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  options.signal?.throwIfAborted();
  const source = buildFigmaDesignFile({
      data,
      nodeName: preview.nodeName,
      fileKey: target.fileKey,
      nodeId: target.nodeId,
      sourceUrl: input.figmaUrl,
      importedAt: new Date(),
    });
  onProgress({ stage: "verify", bytes: new TextEncoder().encode(source).byteLength });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  options.signal?.throwIfAborted();
  const integrity = checkFigmaIntegrity(data, source);
  return {
    ...target,
    nodeName: preview.nodeName,
    filename: FIGMA_OUTPUT_FILENAME,
    source,
    integrity,
  };
}
