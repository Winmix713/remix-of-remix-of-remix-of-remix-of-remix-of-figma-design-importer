import { useEffect, useRef, useState } from "react";
import { ANALYSIS_PART_CHARS, prepareFigmaAnalysis, readAnalysisResponse } from "@/lib/figma-analysis";
import { readExportedFigmaData } from "@/lib/figma-integrity";

export function FigmaAnalysisPanel({ source }: { source?: string }) {
  const [input, setInput] = useState("");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [stage, setStage] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const loadImport = () => {
    try { setInput(JSON.stringify(readExportedFigmaData(source ?? ""), null, 2)); setError(""); setOutput(""); setComplete(false); setConsent(false); }
    catch { setError("Az importált fájl nem teljes. Importáld újra, vagy másold be a node-adatokat."); }
  };
  const analyze = async () => {
    setError(""); setOutput(""); setComplete(false);
    let layers;
    try { layers = prepareFigmaAnalysis(input); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Nem olvashatók a node-adatok."); return; }
    const operation = new AbortController();
    controller.current = operation;
    setPending(true);
    const count = Math.ceil(JSON.stringify(layers).length / ANALYSIS_PART_CHARS);
    setStage(`1. Adatok ellenőrizve: ${layers.length} réteg · ${count} szerkezeti rész. ${count > 1 ? "Több egymást követő AI-hívás szükséges, majd összevonás." : "Egy AI-hívás szükséges."}`);
    try {
      const response = await fetch("/api/analyze-figma", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layers, consent: true }), signal: operation.signal });
      await readAnalysisResponse(response, (event) => {
        if (operation.signal.aborted || controller.current !== operation) return;
        if (event.type === "stage") setStage(event.message);
        if (event.type === "delta") setOutput((current) => current + event.text);
        if (event.type === "done") { setComplete(true); setStage("Elemzés kész — ellenőrizd a javaslatokat a Figmában."); }
      });
      if (operation.signal.aborted) setStage("Elemzés leállítva. A részleges eredmény megmaradt; a már elindult AI-hívás költséggel járhat.");
    } catch (cause) {
      if (operation.signal.aborted) setStage("Elemzés leállítva. A részleges eredmény megmaradt; a már elindult AI-hívás költséggel járhat.");
      else setError(cause instanceof Error ? cause.message : "Az elemzés nem fejeződött be. A bemenet megmaradt; újrapróbálás csak kézzel indul.");
    } finally { setPending(false); controller.current = null; }
  };
  return <section className="glass-panel mt-5 rounded-[17px] p-4" aria-labelledby="figma-analysis-title">
    <h2 id="figma-analysis-title" className="text-sm font-semibold">Figma-rétegek AI-elemzése</h2>
    <p className="my-3 text-xs leading-relaxed text-muted-foreground">Másold be a Figma nodes-válaszát vagy egy teljes document objektumot. Az AI összefoglalja a rétegszerkezetet és javaslatot tesz újrafelhasználható UI-komponensekre.</p>
    {source && <button type="button" className="preset-button mb-3" disabled={pending} onClick={loadImport}>Importált node-adatok betöltése</button>}
    <label htmlFor="figma-analysis-json" className="mb-2 block text-xs">Figma-node-adatok (JSON)</label>
    <textarea id="figma-analysis-json" className="generator-source mono w-full rounded-xl p-3 text-xs" rows={8} value={input} disabled={pending} spellCheck={false} onChange={(event) => { setInput(event.target.value); setConsent(false); setOutput(""); setComplete(false); setStage(""); setError(""); }} />
    <p className="my-3 text-xs text-muted-foreground">Csak rétegazonosítók, nevek, típusok, szövegek és szerkezeti kapcsolatok kerülnek az AI Gateway-hez; a Figma-token nem. Legfeljebb 20 MB JSON, 30 000 réteg és 2 MB szerkezeti adat. A nagy adatok egymást követő AI-hívásokat igényelnek; az összefoglalók összevonása nem veszteségmentes.</p>
    <label className="my-3 flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} disabled={pending} onChange={(event) => setConsent(event.target.checked)} />Elfogadom a rétegadatok AI Gateway-hez küldését és az elemzés AI-használati költségét, nagy importnál több hívással.</label>
    <div className="flex gap-2"><button type="button" className="preset-button" disabled={pending || !consent || !input.trim()} onClick={() => void analyze()}>Rétegek elemzése</button>{pending && <button type="button" className="preset-button" onClick={() => controller.current?.abort()}>Elemzés leállítása</button>}</div>
    {stage && <p role="status" className="mt-3 text-xs">{stage}</p>}
    {error && <p role="alert" className="mt-3 text-xs text-destructive">{error}</p>}
    {output && <div className="generator-source mt-3 rounded-xl p-3"><p className="mb-2 text-xs text-muted-foreground">{complete ? "AI-javaslat — nem automatikus átalakítás" : "Részleges AI-összefoglaló"}</p><pre className="whitespace-pre-wrap wrap-break-word text-xs leading-relaxed" aria-label="AI rétegelemzés eredménye">{output}</pre></div>}
  </section>;
}