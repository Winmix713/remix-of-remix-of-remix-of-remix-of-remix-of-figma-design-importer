import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Check, Copy, FileCode2, LoaderCircle, Sparkles, Square } from "lucide-react";
import { copyText } from "@/lib/clipboard";
import { deliverFile } from "@/lib/download";
import { readGenerationResponse, validateSources, type GeneratedFiles } from "@/lib/html-generation";
import { cleanFigmaCss, type CssCleanupResult } from "@/lib/css-cleanup";
import { generationPlan, MAX_PIPELINE_CALLS, pipelineBudgetMessage } from "@/lib/generation-pipeline";

type Inputs = { jsx: string; jsxCss: string; figmaCss: string };
const fields = [
  { key: "jsx", label: "JSX-kód", number: "02", hint: "A felület tartalma és szerkezete", placeholder: "Illeszd be a teljes JSX-kódot…" },
  { key: "jsxCss", label: "A JSX-hez tartozó CSS", number: "03", hint: "A JSX osztályaihoz tartozó stílusok", placeholder: "Illeszd be a JSX-hez tartozó CSS-t…" },
  { key: "figmaCss", label: "Teljes Figma CSS", number: "04", hint: "A Figmából másolt teljes CSS · 5000+ sor is beilleszthető", placeholder: "Illeszd be a Figmából kimásolt teljes CSS-kódot…" },
] as const;

function FileOutput({ kind, code, stale }: { kind: "HTML" | "CSS"; code: string; stale: boolean }) {
  const filename = kind === "HTML" ? "index.html" : "styles.css";
  const [copied, setCopied] = useState<"idle" | "ok" | "error">("idle");
  return <section className="generator-output">
    <div className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span className="mono flex items-center gap-2 text-xs"><FileCode2 size={14} className="text-primary" />{filename}</span>
      <div className="flex gap-2">
        <button type="button" className="preset-button" disabled={stale} aria-label={`${kind} másolása`} onClick={async () => setCopied(await copyText(code) ? "ok" : "error")}>
          {copied === "ok" ? <Check size={12} /> : <Copy size={12} />} {copied === "ok" ? "Másolva" : copied === "error" ? "Sikertelen másolás" : "Másolás"}
        </button>
        <button type="button" className="preset-button" data-active="true" disabled={stale} aria-label={`${kind} letöltése`} onClick={() => void deliverFile(new Blob([code], { type: kind === "HTML" ? "text/html;charset=utf-8" : "text/css;charset=utf-8" }), filename)}>
          <ArrowDownToLine size={12} />Letöltés
        </button>
      </div>
    </div>
    <textarea aria-label={`${kind} eredmény`} readOnly value={code} className="generator-code generator-result mono" spellCheck={false} />
  </section>;
}

export function HtmlGenerationPanel({ figmaDesign, initialInputs, sample = false }: { figmaDesign: string; initialInputs?: Inputs; sample?: boolean }) {
  const [inputs, setInputs] = useState<Inputs>(initialInputs ?? { jsx: "", jsxCss: "", figmaCss: "" });
  const [pending, setPending] = useState(false);
  const [stage, setStage] = useState("");
  const [allowMultipass, setAllowMultipass] = useState(false);
  const [characters, setCharacters] = useState(0);
  const [message, setMessage] = useState("");
  const [cleanup, setCleanup] = useState<{ original: string; result: CssCleanupResult } | null>(null);
  const [cleanupError, setCleanupError] = useState("");
  const [result, setResult] = useState<{ files: GeneratedFiles; sources: string } | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => { requestRef.current?.abort(); }, []);
  const sources = useMemo(() => ({ figmaDesign, ...inputs }), [figmaDesign, inputs]);
  const fingerprint = useMemo(() => JSON.stringify(sources), [sources]);
  const plan = useMemo(() => generationPlan(sources), [sources]);
  const inputStats = useMemo(() => Object.fromEntries(fields.map(({ key }) => [key, {
    lines: inputs[key] ? inputs[key].split("\n").length : 0,
    kilobytes: (new TextEncoder().encode(inputs[key]).byteLength / 1024).toFixed(1),
  }])), [inputs]);
  const ready = Object.values(inputs).every((value) => value.trim().length > 0);
  const stale = Boolean(result && result.sources !== fingerprint);

  const cleanCss = () => {
    if (pending || !inputs.figmaCss.trim()) return;
    try {
      const cleaned = cleanFigmaCss(inputs.figmaCss);
      setCleanup({ original: inputs.figmaCss, result: cleaned });
      setInputs((current) => ({ ...current, figmaCss: cleaned.css }));
      setCleanupError("");
      setMessage("");
    } catch (error) {
      setCleanupError(error instanceof Error ? error.message : "A tisztítás sikertelen. Az eredeti kód megmaradt.");
    }
  };

  const generate = async () => {
    if (requestRef.current || !ready || plan.blocked || (plan.multipass && !allowMultipass)) return;
    let validated;
    try { validated = validateSources(sources); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Ellenőrizd a kódforrásokat."); return; }
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(true);
    setCharacters(0);
    setStage("");
    setMessage("");
    let files: GeneratedFiles | null = null;
    try {
      const response = await fetch("/api/generate-html", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(validated), signal: controller.signal });
      await readGenerationResponse(response, (event) => {
        if (requestRef.current !== controller || controller.signal.aborted) return;
        if (event.type === "progress") setCharacters(event.characters);
        if (event.type === "stage") { setStage(event.message); setCharacters(0); }
        if (event.type === "result") files = event.files;
      });
      if (files && requestRef.current === controller && !controller.signal.aborted) {
        setResult({ files, sources: fingerprint });
        setMessage("Elkészült a HTML és a CSS. A két fájlt ugyanabba a mappába mentsd.");
      }
    } catch (error) {
      if (requestRef.current === controller && !controller.signal.aborted) setMessage(error instanceof Error ? error.message : "A generálás sikertelen. A kódjaid megmaradtak.");
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setPending(false); }
    }
  };
  const stop = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    setPending(false);
    setMessage("A generálást leállítottad. Új eredmény nem lett elmentve; a távoli feldolgozás még járhat költséggel.");
  };

  return <section className="glass-panel generator-panel mt-5 rounded-[17px] p-4 sm:p-5" aria-labelledby={sample ? "sample-generator-title" : "generator-title"} data-testid={sample ? "sample-generation-panel" : "html-generation-panel"}>
    <div className="mb-5 flex items-start justify-between gap-3">
      <div><p className="generator-eyebrow">NÉGY FORRÁS · EGY FELÜLET</p><h2 id={sample ? "sample-generator-title" : "generator-title"} className="mt-1 text-base font-semibold tracking-tight">{sample ? "Kisméretű minta generálása" : "HTML–CSS generátor"}</h2><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{sample ? "Szintetikus mintakártya négy összehangolt forrással. Nem valódi Figma-import." : "Egészítsd ki a Figma-exportot a három kódforrással."}</p></div>
      <span className="generator-icon"><Sparkles size={18} /></span>
    </div>
    <div className="generator-source mb-4 flex items-center gap-3 rounded-xl p-3">
      <span className="generator-number mono">01</span><div className="min-w-0 flex-1"><p className="mono text-xs">figma-design.js</p><p className="mt-1 text-[11px] text-muted-foreground">{sample ? "Szintetikus minta · automatikusan felhasználva" : "Importálva · automatikusan felhasználva"}</p></div><Check size={16} className="shrink-0 text-primary" />
    </div>
    <div className="space-y-4">
      {fields.map((field) => <div key={field.key}>
        <div className="mb-2 flex items-center gap-2"><span className="generator-number mono">{field.number}</span><label htmlFor={`${sample ? "sample" : "source"}-${field.key}`} className="text-xs font-medium">{field.label}</label></div>
        {field.key === "figmaCss" && <div className="mb-2 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="preset-button" disabled={pending || !inputs.figmaCss.trim() || Boolean(cleanup)} onClick={cleanCss}>CSS tisztítása és tömörítése</button>
            {cleanup && <button type="button" className="preset-button" disabled={pending} onClick={() => { setInputs((current) => ({ ...current, figmaCss: cleanup.original })); setCleanup(null); setCleanupError(""); setMessage(""); }}>Eredeti CSS visszaállítása</button>}
          </div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">Üres blokkok, felesleges üres sorok és közvetlen, azonos ismétlődések eltávolítása. A rétegnevek, eltérő koordináták, átlátszóságok és szükséges alapértékek megmaradnak. Nem használ AI-t.</p>
          {cleanup && <div role="status" className="generator-source rounded-xl p-3 text-xs leading-relaxed">
            <p>{cleanup.result.beforeLines.toLocaleString("hu-HU")} sor → {cleanup.result.afterLines.toLocaleString("hu-HU")} sor · {cleanup.result.savedPercent.toLocaleString("hu-HU", { maximumFractionDigits: 1 })}%-os méretcsökkenés</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{(cleanup.result.beforeBytes / 1024).toLocaleString("hu-HU", { maximumFractionDigits: 1 })} KB → {(cleanup.result.afterBytes / 1024).toLocaleString("hu-HU", { maximumFractionDigits: 1 })} KB · {cleanup.result.removedRules} üres blokk és {cleanup.result.removedDeclarations} ismétlődő deklaráció eltávolítva. A kisebb bemenet sem garantálja a sikeres AI-generálást.</p>
          </div>}
          {cleanupError && <p role="alert" className="text-xs text-primary">{cleanupError}</p>}
        </div>}
        <textarea id={`${sample ? "sample" : "source"}-${field.key}`} value={inputs[field.key]} disabled={pending} onChange={(event) => { setInputs((current) => ({ ...current, [field.key]: event.target.value })); setMessage(""); if (field.key === "figmaCss") { setCleanup(null); setCleanupError(""); } }} className={`generator-code mono ${field.key === "figmaCss" ? "generator-full-css" : ""}`} placeholder={field.placeholder} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" aria-describedby={`${sample ? "sample-hint" : "hint"}-${field.key}`} />
        <div id={`${sample ? "sample-hint" : "hint"}-${field.key}`} className="mt-1.5 flex flex-wrap justify-between gap-1 text-[10px] text-muted-foreground"><span>{field.hint}</span><span className="mono">{inputStats[field.key]?.lines} sor · {inputStats[field.key]?.kilobytes} KB</span></div>
      </div>)}
    </div>
    <div className="mt-5 border-t border-border pt-4">
      <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground">A négy kódforrást a Lovable AI dolgozza fel, használati költséggel. Összesen 8 MB forrás adható meg, levágás nélkül; az AI szöveghosszkorlátja ettől különálló. Nagy források feldolgozása tovább tarthat és többe kerülhet. A Figma token nem kerül továbbításra. A kódok frissítéskor elvesznek.</p>
      <div className="flex flex-wrap gap-2">
        {plan.multipass && <div className="generator-source w-full rounded-xl p-3 text-xs leading-relaxed" role="note">
          <p className="font-medium">Nagy források · többlépcsős feldolgozás</p>
          <p className="mt-2 text-muted-foreground">{plan.analysisCalls} elemzőhívás, legfeljebb {plan.mergeCalls} összehangoló hívás és 1 végső generálás: összesen legfeljebb {plan.maxCalls} AI-hívás. A nagyobb forrásrészek kevesebb külön hívást igényelnek; minden karakter feldolgozásra kerül. Az összevont AI-referenciák nem veszteségmentesek; részletek és animációs állapotok egyszerűsödhetnek.</p>
          <p className="mt-2 text-muted-foreground">Biztonsági korlát: {MAX_PIPELINE_CALLS} AI-hívás. Ez nem árbecslés, és nem garantálja, hogy elegendő az AI-keret. Megszakítás után az új próba elölről indul. Tartsd nyitva az oldalt.</p>
          {plan.blocked ? <p role="alert" className="mt-3">{pipelineBudgetMessage(plan.maxCalls)}</p> : <label className="mt-3 flex items-start gap-2"><input type="checkbox" className="mt-0.5 shrink-0" checked={allowMultipass} disabled={pending} onChange={(event) => setAllowMultipass(event.target.checked)} />Engedélyezem a több AI-hívást és az összevont referenciákból készülő generálást.</label>}
        </div>}
        <button type="button" onClick={() => void generate()} disabled={!ready || pending || plan.blocked || (plan.multipass && !allowMultipass)} className="generator-submit"><Sparkles size={14} />{pending ? "Generálás folyamatban…" : "HTML és CSS generálása"}</button>
        {pending && <button type="button" className="preset-button" onClick={stop}><Square size={11} />Leállítás</button>}
      </div>
      <div aria-live="polite" role="status" className="mt-3 text-xs leading-relaxed text-muted-foreground">
        {pending ? <span className="flex items-center gap-2"><LoaderCircle size={13} className="animate-spin" />{stage || "A négy forrás összehangolása…"} {characters.toLocaleString("hu-HU")} karakter érkezett az aktuális lépésben.</span> : message}
      </div>
    </div>
    {result && <div className="mt-4 space-y-3" data-testid="generated-files">
      {stale && <p className="text-xs text-primary" role="status">A források megváltoztak. Az eredmény elavult; generáld újra a letöltéshez.</p>}
      <FileOutput key={`html-${result.sources}`} kind="HTML" code={result.files.html} stale={stale || pending} />
      <FileOutput key={`css-${result.sources}`} kind="CSS" code={result.files.css} stale={stale || pending} />
      {result.files.warnings.length > 0 && <div className="rounded-xl border border-border p-3"><p className="mb-2 text-xs font-medium">Megjegyzések és korlátok</p><ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">{result.files.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
    </div>}
  </section>;
}