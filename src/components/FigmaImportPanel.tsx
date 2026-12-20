import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Frame,
  KeyRound,
  Link2,
  LoaderCircle,
  X,
} from "lucide-react";
import {
  FIGMA_IMPORT_STAGES,
  FigmaImportError,
  checkFigmaUrl,
  verifyFigmaFrame,
  type FigmaFramePreview,
  type FigmaImportProgress,
  type FigmaLinkCheck,
} from "@/lib/figma-import";

export type FigmaImportPayload = {
  figmaUrl: string;
  apiToken: string;
  expectedSourceVersion?: string;
};

type FigmaImportPanelProps = {
  onImport?: (
    payload: FigmaImportPayload,
    onProgress: (progress: FigmaImportProgress) => void,
    signal: AbortSignal,
  ) => void | Promise<void>;
  onCancel?: () => void;
  onVerifiedChange?: (verified: boolean) => void;
  className?: string;
};

type Phase = "editing" | "checking" | "verified" | "importing" | "imported";
type PanelError = { origin: "verification" | "import"; message: string; steps: string[] };

function InputShell({
  id,
  icon,
  value,
  onChange,
  placeholder,
  type = "text",
  invalid,
  describedBy,
  trailing,
}: {
  id: string;
  icon: ReactNode;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  type?: "text" | "password";
  invalid?: boolean;
  describedBy: string;
  trailing?: ReactNode;
}) {
  return (
    <div
      className={[
        "flex h-12 items-center gap-3 rounded-[10px] border bg-[#080d0e] px-3.5",
        "shadow-[inset_0_2px_5px_rgba(0,0,0,0.5)] transition-all duration-200",
        "focus-within:border-emerald-300/45 focus-within:ring-2 focus-within:ring-emerald-400/10",
        invalid ? "border-red-400/55" : "border-white/[0.13] hover:border-white/[0.22]",
      ].join(" ")}
    >
      <span className="shrink-0 text-slate-500" aria-hidden="true">
        {icon}
      </span>
      <input
        id={id}
        value={value}
        onChange={onChange}
        type={type}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        required
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="mono h-full min-w-0 flex-1 bg-transparent text-[12px] text-slate-100 outline-hidden placeholder:font-sans placeholder:text-slate-600"
      />
      {trailing}
    </div>
  );
}

function failureFrom(cause: unknown, origin: PanelError["origin"]): PanelError {
  return {
    origin,
    message: cause instanceof Error ? cause.message : "The Figma request failed. Please try again.",
    steps: cause instanceof FigmaImportError ? cause.steps : [],
  };
}

export function FigmaImportPanel({
  onImport,
  onCancel,
  onVerifiedChange,
  className = "",
}: FigmaImportPanelProps) {
  const [figmaUrl, setFigmaUrl] = useState("");
  const [link, setLink] = useState<FigmaLinkCheck>(() => checkFigmaUrl(""));
  const [apiToken, setApiToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [phase, setPhase] = useState<Phase>("editing");
  const [preview, setPreview] = useState<FigmaFramePreview | null>(null);
  const [error, setError] = useState<PanelError | null>(null);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<FigmaImportProgress | null>(null);
  const operationRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);

  const pending = phase === "checking" || phase === "importing";
  const canSubmit = link.ok && apiToken.trim().length > 0 && !pending && Boolean(onImport);

  useEffect(() => {
    const timer = setTimeout(() => setLink(checkFigmaUrl(figmaUrl)), 250);
    return () => clearTimeout(timer);
  }, [figmaUrl]);

  useEffect(() => () => operationRef.current?.abort(), []);

  const invalidateVerification = () => {
    generationRef.current += 1;
    operationRef.current?.abort();
    operationRef.current = null;
    setPreview(null);
    setPhase("editing");
    setProgress(null);
    setError(null);
    setNotice("");
    onVerifiedChange?.(false);
  };

  const changeUrl = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    invalidateVerification();
    setFigmaUrl(value);
    if ((event.nativeEvent as InputEvent).inputType === "insertFromPaste") {
      setLink(checkFigmaUrl(value));
    }
  };

  const changeToken = (event: ChangeEvent<HTMLInputElement>) => {
    invalidateVerification();
    setApiToken(event.target.value);
  };

  const checkAccess = async () => {
    if (!link.ok || !apiToken.trim()) return;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const controller = new AbortController();
    operationRef.current = controller;
    setPhase("checking");
    setError(null);
    setNotice("");
    setProgress({ stage: "link", bytes: 0 });

    try {
      const verified = await verifyFigmaFrame(
        { figmaUrl: figmaUrl.trim(), apiToken: apiToken.trim() },
        setProgress,
        { signal: controller.signal },
      );
      if (generationRef.current !== generation || operationRef.current !== controller) return;
      setPreview(verified);
      setPhase("verified");
      onVerifiedChange?.(true);
    } catch (cause) {
      if (generationRef.current !== generation || controller.signal.aborted) return;
      setPhase("editing");
      setPreview(null);
      setError(failureFrom(cause, "verification"));
      onVerifiedChange?.(false);
    } finally {
      if (generationRef.current === generation && operationRef.current === controller) {
        operationRef.current = null;
        setProgress(null);
      }
    }
  };

  const importFrame = async (verified: FigmaFramePreview) => {
    if (!onImport) return;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const controller = new AbortController();
    operationRef.current = controller;
    setPhase("importing");
    setError(null);
    setNotice("");
    setProgress({ stage: "link", bytes: 0 });

    try {
      await onImport(
        {
          figmaUrl: figmaUrl.trim(),
          apiToken: apiToken.trim(),
          ...(verified.sourceVersion ? { expectedSourceVersion: verified.sourceVersion } : {}),
        },
        setProgress,
        controller.signal,
      );
      if (generationRef.current !== generation || operationRef.current !== controller) return;
      setPhase("imported");
    } catch (cause) {
      if (generationRef.current !== generation || controller.signal.aborted) return;
      const sourceChanged = cause instanceof FigmaImportError && cause.kind === "source-changed";
      if (sourceChanged) {
        setPreview(null);
        setPhase("editing");
        onVerifiedChange?.(false);
      } else {
        setPhase("verified");
      }
      setError(failureFrom(cause, sourceChanged ? "verification" : "import"));
    } finally {
      if (generationRef.current === generation && operationRef.current === controller) {
        operationRef.current = null;
        setProgress(null);
      }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    if (preview) void importFrame(preview);
    else void checkAccess();
  };

  const cancelPending = () => {
    const wasImporting = phase === "importing";
    generationRef.current += 1;
    operationRef.current?.abort();
    operationRef.current = null;
    setProgress(null);
    setError(null);
    setPhase(preview ? "verified" : "editing");
    setNotice(
      wasImporting
        ? "Import cancelled. Your verified frame is still ready when you want to retry."
        : "Access check cancelled. Your link and token are still here.",
    );
  };

  const closePanel = () => {
    generationRef.current += 1;
    operationRef.current?.abort();
    operationRef.current = null;
    onCancel?.();
  };

  const currentStage = progress
    ? FIGMA_IMPORT_STAGES.find((stage) => stage.id === progress.stage)
    : undefined;
  const progressLabel =
    progress?.stage === "build"
      ? phase === "checking"
        ? "Verifying frame access"
        : "Building figma-design.js"
      : currentStage?.label;

  const footerMessage = pending
    ? phase === "checking"
      ? "Checking this frame and your access…"
      : "Creating your figma-design.js file…"
    : preview
      ? "Frame verified. The source is checked again on import."
      : "Add a frame link and token to check access.";

  const submitLabel = pending
    ? phase === "checking"
      ? "Checking…"
      : "Importing…"
    : error?.origin === "import"
      ? "Retry import"
      : preview
        ? phase === "imported"
          ? "Import again"
          : "Import frame"
        : error?.origin === "verification"
          ? "Check access again"
          : "Check access";

  return (
    <section
      className={`relative isolate w-full max-w-[608px] ${className}`}
      aria-label="Figma import"
    >
      <div className="pointer-events-none absolute -inset-x-5 bottom-[-30px] h-28 rounded-full bg-emerald-500/20 blur-[48px]" />
      <div
        className="relative rounded-[25px] p-px shadow-[0_36px_90px_-42px_rgba(0,0,0,0.95),0_24px_65px_-38px_rgba(16,185,129,0.32)]"
        style={{
          background:
            "linear-gradient(145deg,rgba(226,232,240,.42),rgba(148,163,184,.1) 35%,rgba(52,211,153,.25) 82%,rgba(110,231,183,.55))",
        }}
      >
        <div className="relative overflow-hidden rounded-[24px] border border-white/[0.035] bg-[radial-gradient(ellipse_90%_35%_at_50%_0%,rgba(203,213,225,.11),transparent_75%),radial-gradient(ellipse_80%_35%_at_50%_100%,rgba(16,185,129,.09),transparent_80%),linear-gradient(155deg,#171f21_0%,#101617_42%,#0b1111_100%)] px-5 pb-5 pt-5 backdrop-blur-2xl sm:px-7 sm:pb-6 sm:pt-6">
          <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-white/45 to-transparent" />
          <div className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-emerald-300/[0.045] blur-[70px]" />

          <header className="relative mb-6 flex items-start gap-3.5">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] border border-emerald-200/25 bg-linear-to-br from-emerald-300/[0.17] to-emerald-950/30 text-emerald-200 shadow-[0_0_22px_rgba(16,185,129,.12),inset_0_1px_0_rgba(255,255,255,.13)]">
              <Link2 size={20} strokeWidth={1.7} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-300">
                  Figma design
                </span>
                <span className="h-1 w-1 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.8)]" />
                <span className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  Import studio
                </span>
              </div>
              <h2 className="text-[24px] font-semibold tracking-[-0.04em] text-white">
                Import Figma Design
              </h2>
              <p className="mt-1 text-[12px] leading-5 text-slate-400">
                Export a specific Figma frame as figma-design.js.
              </p>
            </div>
            <button
              type="button"
              onClick={closePanel}
              aria-label="Close dialog"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.09] bg-white/[0.035] text-slate-400 transition hover:border-white/20 hover:bg-white/[0.09] hover:text-white"
            >
              <X size={14} />
            </button>
          </header>

          <form onSubmit={submit} className="relative" autoComplete="off">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label
                  htmlFor="figma-frame-link"
                  className="text-[12px] font-semibold text-slate-200"
                >
                  Figma frame link
                </label>
                <span className="text-[10px] text-slate-500">Required</span>
              </div>
              <InputShell
                id="figma-frame-link"
                icon={<Link2 size={15} strokeWidth={1.8} />}
                value={figmaUrl}
                onChange={changeUrl}
                placeholder="https://www.figma.com/design/..."
                invalid={figmaUrl.trim().length > 0 && !link.ok}
                describedBy="figma-link-help figma-link-status"
              />
              <div
                id="figma-link-help"
                className="mt-2.5 space-y-1 text-[10px] leading-[17px] text-slate-500"
              >
                <p>Paste a link to one specific frame.</p>
                <p>
                  In Figma: right-click the frame →{" "}
                  <span className="text-slate-300">Copy/Paste as → Copy link to selection.</span>
                </p>
              </div>
              <div id="figma-link-status" aria-live="polite">
                {figmaUrl.trim().length > 0 && (
                  <p
                    className={`mt-2 flex items-start gap-1.5 text-[10px] leading-4 ${link.ok ? "text-emerald-300/85" : "text-red-300/90"}`}
                  >
                    {link.ok ? (
                      <CheckCircle2 size={12} className="mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle size={12} className="mt-0.5 shrink-0" />
                    )}
                    <span>
                      {link.ok
                        ? "Frame link recognized. Access is not verified yet."
                        : link.message}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 rounded-[12px] border border-emerald-300/[0.14] bg-linear-to-br from-emerald-300/[0.055] to-emerald-950/[0.1] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.035)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-semibold text-slate-100">Figma connection</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    A personal access token is required to read this frame.
                  </p>
                </div>
                <a
                  href="https://www.figma.com/developers/api#access-tokens"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-300/[0.08] hover:text-emerald-200"
                >
                  Create a token <ArrowUpRight size={11} />
                </a>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label
                    htmlFor="figma-access-token"
                    className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
                  >
                    <KeyRound size={12} className="text-slate-500" /> Personal access token{" "}
                    <span className="text-[9px] text-slate-600">Advanced</span>
                  </label>
                  <code className="rounded-md border border-white/[0.08] bg-black/25 px-2 py-1 font-mono text-[9px] text-emerald-200/75">
                    file_content:read
                  </code>
                </div>
                <InputShell
                  id="figma-access-token"
                  icon={<KeyRound size={15} strokeWidth={1.8} />}
                  value={apiToken}
                  onChange={changeToken}
                  type={showToken ? "text" : "password"}
                  placeholder="Paste your personal access token"
                  describedBy="figma-token-help"
                  trailing={
                    <button
                      type="button"
                      aria-label={showToken ? "Hide token" : "Show token"}
                      aria-pressed={showToken}
                      onClick={() => setShowToken((current) => !current)}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-500 transition hover:bg-white/[0.07] hover:text-emerald-300"
                    >
                      {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  }
                />
                <p id="figma-token-help" className="mt-2 text-[10px] leading-[17px] text-slate-500">
                  Sent directly to Figma from this browser. It is never saved or included in the
                  export.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3" aria-live="polite">
              {pending && progress && (
                <div
                  role="status"
                  aria-label={phase === "checking" ? "Checking frame access" : "Import progress"}
                  className="flex items-center gap-3 rounded-[11px] border border-emerald-300/[0.14] bg-emerald-300/[0.045] p-3.5"
                >
                  <LoaderCircle size={16} className="shrink-0 animate-spin text-emerald-300" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-200">
                      {phase === "checking"
                        ? "Checking access to this frame…"
                        : "Importing your frame…"}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {progressLabel}
                      {progress.stage === "download" && progress.bytes > 0
                        ? ` · ${(progress.bytes / 1024).toFixed(0)} KB received`
                        : ""}
                    </p>
                    <ol className="mt-2 space-y-1 text-[10px] text-muted-foreground" aria-label="Figma-import lépései">
                      {FIGMA_IMPORT_STAGES.filter((stage) => phase === "importing" || stage.id !== "verify").map((stage, index) => (
                        <li key={stage.id} aria-current={stage.id === progress.stage ? "step" : undefined}>
                          {FIGMA_IMPORT_STAGES.findIndex((item) => item.id === progress.stage) > index ? "✓" : stage.id === progress.stage ? "→" : "○"} {index + 1}. {stage.label}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}

              {preview && !pending && (
                <div
                  data-testid="frame-preview"
                  className="rounded-[11px] border border-emerald-300/[0.2] bg-emerald-300/[0.055] p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] border border-emerald-300/[0.16] bg-[#101a17] text-emerald-300">
                      <Frame size={19} strokeWidth={1.5} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-slate-100">
                        {preview.nodeName}
                      </p>
                      <p className="mono mt-1 truncate text-[9px] text-slate-500">
                        {preview.fileKey} · {preview.nodeId}
                      </p>
                      <p className="mt-1 text-[9px] text-slate-500">
                        {preview.width !== null && preview.height !== null
                          ? `${Math.round(preview.width)} × ${Math.round(preview.height)} px`
                          : "Frame dimensions unavailable"}
                        {preview.sourceVersion ? ` · Version ${preview.sourceVersion}` : ""}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-300">
                      <Check size={12} />
                      Verified
                    </span>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[11px] border border-red-400/25 bg-red-500/[0.07] p-3.5 text-[10px] leading-[17px] text-red-300"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold">{error.message}</p>
                    {error.steps.length > 0 && (
                      <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-red-200/75">
                        {error.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[11px] border border-white/[0.09] bg-white/[0.03] p-3 text-[10px] text-slate-400"
                >
                  <AlertCircle size={13} />
                  {notice}
                </div>
              )}

              {phase === "imported" && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[11px] border border-emerald-400/20 bg-emerald-400/[0.07] p-3 text-[10px] text-emerald-300"
                >
                  <CheckCircle2 size={13} />
                  Frame imported. Your figma-design.js download is ready below.
                </div>
              )}
            </div>

            <div className="-mx-5 mb-4 mt-6 h-px bg-linear-to-r from-transparent via-white/[0.12] to-transparent sm:-mx-7" />
            <footer className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-[260px] text-[10px] leading-[17px] text-slate-500">
                {footerMessage}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={pending ? cancelPending : closePanel}
                  className="h-10 rounded-[9px] border border-white/[0.12] bg-white/[0.035] px-4 text-[11px] font-semibold text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] transition hover:border-white/20 hover:bg-white/[0.08]"
                >
                  {pending ? (phase === "importing" ? "Cancel import" : "Cancel check") : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="inline-flex h-10 min-w-[126px] items-center justify-center gap-2 rounded-[9px] border border-emerald-200/30 bg-linear-to-b from-emerald-400 to-emerald-600 px-4 text-[11px] font-semibold text-emerald-950 shadow-[0_4px_16px_rgba(16,185,129,.18),inset_0_1px_0_rgba(255,255,255,.22)] transition hover:-translate-y-px hover:from-emerald-300 hover:to-emerald-500 hover:shadow-[0_7px_20px_rgba(16,185,129,.25)] disabled:cursor-not-allowed disabled:border-white/[0.07] disabled:from-slate-700/60 disabled:to-slate-800/60 disabled:text-slate-500 disabled:shadow-none"
                >
                  {pending ? (
                    <LoaderCircle size={13} className="animate-spin" />
                  ) : preview ? (
                    <ArrowUpRight size={13} />
                  ) : (
                    <CheckCircle2 size={13} />
                  )}
                  {submitLabel}
                </button>
              </div>
            </footer>
          </form>
          <div className="pointer-events-none absolute inset-x-[9%] bottom-0 h-px bg-linear-to-r from-transparent via-emerald-300/75 to-transparent shadow-[0_0_12px_rgba(52,211,153,.6)]" />
        </div>
      </div>
    </section>
  );
}

export default FigmaImportPanel;
