import {
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  AlignJustify,
  ArrowLeftRight,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  FileCode2,
  ChevronsUpDown,
  Eye,
  EyeOff,
  Monitor,
  Minus,
  Plus,
  Scissors,
  Smartphone,
  Tablet,
} from "lucide-react";
import { FigmaImportPanel, type FigmaImportPayload } from "./FigmaImportPanel";
import { HtmlGenerationPanel } from "./HtmlGenerationPanel";
import { FigmaAnalysisPanel } from "./FigmaAnalysisPanel";
import { generationSample } from "@/lib/generation-sample";
import { copyText } from "@/lib/clipboard";
import { deliverFile } from "@/lib/download";
import {
  importFigmaDesign,
  type FigmaImportProgress,
  type FigmaImportResult,
} from "@/lib/figma-import";

function IconBox({ children }: { children: ReactNode }) {
  return <span className="icon-tile">{children}</span>;
}

function Divider() {
  return <span className="subtle-divider mx-2" aria-hidden="true" />;
}

function RowContainer({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`control-row flex h-11 items-center rounded-xl px-2.5 ${className}`}>
      {children}
    </div>
  );
}

function RowLabel({ children }: { children: ReactNode }) {
  return (
    <span className="ml-2 w-[54px] shrink-0 text-[11px] font-medium text-slate-200/90">
      {children}
    </span>
  );
}

function Stepper({
  value,
  onDecrement,
  onIncrement,
  min = 0,
  max = 4096,
}: {
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="stepper">
      <button
        type="button"
        onClick={onDecrement}
        disabled={value <= min}
        aria-label="Decrease value"
      >
        <Minus size={11} />
      </button>
      <span className="stepper-value">{value}</span>
      <button
        type="button"
        onClick={onIncrement}
        disabled={value >= max}
        aria-label="Increase value"
      >
        <Plus size={11} />
      </button>
    </div>
  );
}

function PxBadge() {
  return <span className="px-badge">PX</span>;
}

function CustomSlider({
  label,
  value,
  min = 0,
  max = 100,
  onChange,
  icon,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  icon: ReactNode;
}) {
  const progress = ((value - min) / (max - min)) * 100;
  return (
    <div className="rounded-xl border border-white/[0.055] bg-black/10 px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400">
          <span className="text-emerald-200/65">{icon}</span>
          {label}
        </div>
        <span className="mono text-[10px] font-medium text-slate-200/75">
          {value}
          <span className="ml-1 text-slate-500">px</span>
        </span>
      </div>
      <input
        aria-label={label}
        className="range-control block"
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ "--range-progress": `${progress}%` } as CSSProperties}
      />
      <div className="mt-2 flex justify-between text-[9px] text-slate-600 mono">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  icon,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="switch-track"
      data-checked={checked}
    >
      <span className="switch-thumb">{icon}</span>
    </button>
  );
}

export function FigmaWorkspace() {
  const [width, setWidth] = useState(320);
  const [height, setHeight] = useState(240);
  const [padding, setPadding] = useState(30);
  const [gap, setGap] = useState(30);
  const [visible, setVisible] = useState(true);
  const [overflow, setOverflow] = useState(false);
  const [activePreset, setActivePreset] = useState<"custom" | "mobile" | "tablet">("custom");

  const [panelKey, setPanelKey] = useState(0);
  const [result, setResult] = useState<FigmaImportResult | null>(null);
  const [connected, setConnected] = useState(false);
  const [showSample, setShowSample] = useState(false);

  const downloadResult = (file: FigmaImportResult) =>
    deliverFile(new Blob([file.source], { type: "text/javascript;charset=utf-8" }), file.filename);

  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const copyResult = async (file: FigmaImportResult) => {
    setCopyState((await copyText(file.source)) ? "copied" : "failed");
    setTimeout(() => setCopyState("idle"), 2500);
  };

  const handleImport = async (
    payload: FigmaImportPayload,
    onProgress: (progress: FigmaImportProgress) => void,
    signal: AbortSignal,
  ) => {
    setResult(null);
    setCopyState("idle");
    const file = await importFigmaDesign(
      { figmaUrl: payload.figmaUrl, apiToken: payload.apiToken },
      onProgress,
      {
        signal,
        ...(payload.expectedSourceVersion
          ? { expectedSourceVersion: payload.expectedSourceVersion }
          : {}),
      },
    );
    setResult(file);
    if (file.integrity.ok) void downloadResult(file);
  };

  const resetImport = () => {
    setResult(null);
    setConnected(false);
    setPanelKey((current) => current + 1);
  };

  const step = (setter: Dispatch<SetStateAction<number>>, direction: number) => {
    setter((current) => Math.min(4096, Math.max(0, current + direction * 8)));
    setActivePreset("custom");
  };

  const applyPreset = (preset: "mobile" | "tablet") => {
    setActivePreset(preset);
    if (preset === "mobile") {
      setWidth(390);
      setHeight(844);
    } else {
      setWidth(768);
      setHeight(1024);
    }
  };

  return (
    <main className="app-shell flex min-h-svh items-center justify-center px-4 py-10 sm:px-6">
      <div className="pointer-events-none absolute left-[8%] top-[12%] h-64 w-64 rounded-full bg-emerald-500/[0.055] blur-[100px]" />
      <div className="pointer-events-none absolute bottom-[8%] right-[8%] h-72 w-72 rounded-full bg-teal-400/[0.045] blur-[110px]" />

      <div className="relative z-10 flex w-full max-w-[1050px] flex-col items-center justify-center gap-7 lg:flex-row lg:items-start lg:gap-8">
        <div className="w-full max-w-[608px]">
          <div className="mb-3 flex items-center justify-between px-1">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-emerald-300/75">
                Design workspace
              </p>
              <h1 className="mt-1 text-sm font-semibold tracking-tight text-slate-100">
                Figma connection
              </h1>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-300/[0.055] px-2.5 py-1 text-[9px] font-medium text-emerald-200/80">
              <span
                className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.75)]" : "bg-slate-500"}`}
              />
              {connected ? "Connected to Figma" : "Not connected"}
            </span>
          </div>
          <FigmaImportPanel
            key={panelKey}
            onImport={handleImport}
            onCancel={resetImport}
            onVerifiedChange={setConnected}
          />

          {result && (
            <div className="glass-panel mt-4 rounded-[17px] p-3.5" data-testid="import-result">
              <div className="flex items-start gap-3">
                <IconBox>
                  <FileCode2 size={13} />
                </IconBox>
                <div className="min-w-0 flex-1">
                  <p className="mono truncate text-[11px] font-medium text-slate-100">
                    {result.filename}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-slate-400">{result.nodeName}</p>
                  <p className="mono mt-1 truncate text-[9px] text-slate-500">
                    {result.fileKey} · {result.nodeId} · {(result.source.length / 1024).toFixed(1)}{" "}
                    KB
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyResult(result)}
                    className="preset-button"
                    data-active={copyState === "copied"}
                  >
                    {copyState === "copied" ? <Check size={12} /> : <Copy size={12} />}
                    <span aria-live="polite">
                      {copyState === "copied"
                        ? "Copied"
                        : copyState === "failed"
                          ? "Copy failed"
                          : "Copy"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadResult(result)}
                    className="preset-button"
                    data-active="true"
                  >
                    <Download size={12} />
                    Download
                  </button>
                </div>
              </div>
              <div className="mt-3 text-xs" role={result.integrity.ok ? "status" : "alert"}>
                <p>{result.integrity.ok ? "Teljesség ellenőrizve: a lekért és az exportált adatok egyeznek." : "Figyelmeztetés: hiányzó vagy csonka tartalom az exportban. Automatikus letöltés nem indult."}</p>
                <p className="mt-1 text-muted-foreground">{result.integrity.sourceNodes} lekért réteg · {result.integrity.exportedNodes} exportált réteg · {result.integrity.missingValues} hiányzó mező · {result.integrity.changedValues} eltérő érték. Csak a lekért válaszhoz viszonyítunk, a Figma-fájl nem lekért részeihez nem.</p>
                {result.integrity.warnings.length > 0 && <ul className="mt-2 space-y-1">{result.integrity.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>}
              </div>
            </div>
          )}
          <FigmaAnalysisPanel {...(result ? { source: result.source } : {})} />
          {result && <HtmlGenerationPanel figmaDesign={result.source} />}
          <div className="glass-panel mt-5 rounded-[17px] p-4">
            <p className="mb-3 text-xs leading-relaxed text-muted-foreground">Túl hosszúak a források? Próbálj ki egy különálló, kisméretű mintakártyát. Az eredeti import és a kódmezők változatlanul megmaradnak.</p>
            <button type="button" className="preset-button" onClick={() => setShowSample((current) => !current)}>{showSample ? "Minta bezárása" : "Minta betöltése"}</button>
            {showSample && <>
              <div className="generator-source mt-4 rounded-xl p-5" aria-label="Mintakártya előnézete">
                <p className="generator-eyebrow">HETI AKTIVITÁS</p>
                <h2 className="mt-2 text-2xl font-semibold">Szép munka!</h2>
                <p className="my-3 text-sm text-muted-foreground">Ezen a héten 12 feladatot fejeztél be.</p>
                <progress className="w-full accent-emerald-300" aria-label="Elvégzett feladatok" value={75} max={100} />
                <p className="mt-2 text-xs text-muted-foreground">12 / 16 feladat · 75%</p>
              </div>
              <p className="my-3 text-xs text-muted-foreground">Kitalált bemutatóadatok · a négy forrás összesen {(new TextEncoder().encode(JSON.stringify(generationSample)).byteLength / 1024).toFixed(1)} KB. A betöltés nem indít AI-hívást.</p>
              <button type="button" className="preset-button" onClick={() => void deliverFile(new Blob([generationSample.figmaDesign], { type: "text/javascript;charset=utf-8" }), "figma-design.sample.js")}>Minta Figma-forrás letöltése</button>
              <HtmlGenerationPanel sample figmaDesign={generationSample.figmaDesign} initialInputs={generationSample} />
            </>}
          </div>
        </div>

        <section className="glass-panel w-full max-w-[340px] overflow-hidden rounded-[21px] p-3">
          <div className="mb-3 flex items-center justify-between px-1 pt-0.5">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-300/70">
                Canvas settings
              </p>
              <h2 className="mt-1 text-[14px] font-semibold tracking-[-0.02em] text-slate-100">
                Layout
              </h2>
            </div>
            <span className="mono rounded-lg border border-white/[0.08] bg-black/20 px-2.5 py-1.5 text-[10px] text-slate-300/75">
              {width} × {height}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <RowContainer>
              <IconBox>
                <ArrowLeftRight size={13} />
              </IconBox>
              <RowLabel>Width</RowLabel>
              <Divider />
              <div className="flex flex-1 items-center gap-2">
                <Stepper
                  value={width}
                  onDecrement={() => step(setWidth, -1)}
                  onIncrement={() => step(setWidth, 1)}
                />
                <PxBadge />
              </div>
            </RowContainer>

            <RowContainer>
              <IconBox>
                <ArrowUpDown size={13} />
              </IconBox>
              <RowLabel>Height</RowLabel>
              <Divider />
              <div className="flex flex-1 items-center gap-2">
                <Stepper
                  value={height}
                  onDecrement={() => step(setHeight, -1)}
                  onIncrement={() => step(setHeight, 1)}
                />
                <PxBadge />
              </div>
            </RowContainer>

            <div className="mt-1 grid gap-2">
              <CustomSlider
                label="Padding"
                value={padding}
                max={120}
                onChange={(value) => {
                  setPadding(value);
                  setActivePreset("custom");
                }}
                icon={<Scissors size={12} />}
              />
              <CustomSlider
                label="Gap"
                value={gap}
                max={120}
                onChange={(value) => {
                  setGap(value);
                  setActivePreset("custom");
                }}
                icon={<ChevronsUpDown size={12} />}
              />
            </div>

            <RowContainer className="mt-1">
              <IconBox>
                <Monitor size={13} />
              </IconBox>
              <RowLabel>Preset</RowLabel>
              <Divider />
              <div className="flex flex-1 items-center gap-1.5">
                <button
                  type="button"
                  className="preset-button"
                  data-active={activePreset === "mobile"}
                  onClick={() => applyPreset("mobile")}
                >
                  <Smartphone size={12} />
                  Mobile
                </button>
                <button
                  type="button"
                  className="preset-button"
                  data-active={activePreset === "tablet"}
                  onClick={() => applyPreset("tablet")}
                >
                  <Tablet size={12} />
                  Tablet
                </button>
              </div>
            </RowContainer>

            <div className="control-row mt-1 flex min-h-11 items-center rounded-xl px-2.5">
              <IconBox>{visible ? <Eye size={13} /> : <EyeOff size={13} />}</IconBox>
              <span className="ml-2 text-[11px] font-medium text-slate-200/90">Visible</span>
              <div className="ml-auto">
                <Toggle
                  checked={visible}
                  onChange={setVisible}
                  label="Toggle visibility"
                  icon={visible ? <Eye size={9} /> : <EyeOff size={9} />}
                />
              </div>
              <span className="mx-3 h-5 w-px bg-white/[0.08]" />
              <span className="mr-2 text-[11px] font-medium text-slate-200/90">Clip</span>
              <Toggle
                checked={overflow}
                onChange={setOverflow}
                label="Toggle overflow clipping"
                icon={<Scissors size={9} />}
              />
              <span className="ml-3">
                <IconBox>
                  <AlignJustify size={12} />
                </IconBox>
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] px-1 pt-3">
            <span className="text-[9px] uppercase tracking-[0.14em] text-slate-500">
              Current configuration
            </span>
            <span className="mono text-[9px] text-emerald-200/70">
              {visible ? "VISIBLE" : "HIDDEN"} · {overflow ? "CLIPPED" : "UNCLIPPED"}
            </span>
          </div>
        </section>
      </div>

      <div className="pointer-events-none absolute bottom-5 left-0 right-0 text-center text-[9px] uppercase tracking-[0.2em] text-slate-600">
        Obsidian interface <span className="mx-2 text-emerald-500/50">•</span> Emerald aurora system
      </div>
    </main>
  );
}
