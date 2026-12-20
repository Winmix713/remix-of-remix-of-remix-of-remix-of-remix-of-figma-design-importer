import type { GenerationSources } from "./html-generation";

// Synthetic design: no Figma file, account, credential or remote asset is used.
export const generationSample = {
  figmaDesign: `// Szintetikus minta, nem valódi Figma-import.
const figmaData = {
  name: "Heti aktivitás", type: "FRAME", width: 360, height: 220,
  layoutMode: "VERTICAL", padding: 24, itemSpacing: 12,
  background: "#102521", cornerRadius: 20,
  children: [
    { type: "TEXT", name: "label", characters: "HETI AKTIVITÁS", fontSize: 12, color: "#8ac7b4" },
    { type: "TEXT", name: "title", characters: "Szép munka!", fontSize: 28, color: "#f1faf6" },
    { type: "TEXT", name: "description", characters: "Ezen a héten 12 feladatot fejeztél be.", fontSize: 14, color: "#b8cfc6" },
    { type: "FRAME", name: "progress", width: 312, height: 8, fill: "#24453a", children: [
      { type: "RECTANGLE", name: "progress-fill", width: 234, height: 8, fill: "#6ee7b7" }
    ] },
    { type: "TEXT", name: "caption", characters: "12 / 16 feladat · 75%", fontSize: 12, color: "#8ac7b4" }
  ]
};`,
  jsx: `export default function ActivityCard() {
  return <main className="sample-page">
    <article className="activity-card" aria-labelledby="activity-title">
      <p className="activity-label">HETI AKTIVITÁS</p>
      <h1 id="activity-title">Szép munka!</h1>
      <p className="activity-description">Ezen a héten 12 feladatot fejeztél be.</p>
      <div className="activity-progress" role="progressbar" aria-label="Elvégzett feladatok" aria-valuenow={75} aria-valuemin={0} aria-valuemax={100}>
        <span className="activity-progress-fill" />
      </div>
      <p className="activity-caption">12 / 16 feladat · 75%</p>
    </article>
  </main>;
}`,
  jsxCss: `* { box-sizing: border-box; }
body { margin: 0; font-family: Arial, sans-serif; background: #080f0d; }
.sample-page { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
.activity-card { width: 100%; max-width: 360px; display: flex; flex-direction: column; gap: 12px; padding: 24px; border-radius: 20px; background: #102521; color: #f1faf6; }
.activity-card p, .activity-card h1 { margin: 0; }
.activity-label { font-size: 12px; letter-spacing: 2px; color: #8ac7b4; }
.activity-card h1 { font-size: 28px; }
.activity-description { font-size: 14px; line-height: 1.5; color: #b8cfc6; }
.activity-progress { height: 8px; border-radius: 4px; background: #24453a; overflow: hidden; }
.activity-progress-fill { display: block; width: 75%; height: 100%; background: #6ee7b7; }
.activity-caption { font-size: 12px; color: #8ac7b4; }`,
  figmaCss: `/* Heti aktivitás: egyetlen 360 × 220-as kártya */
.activity-card { width: 360px; min-height: 220px; padding: 24px; gap: 12px; background: #102521; border-radius: 20px; }
.activity-label { font-size: 12px; color: #8ac7b4; }
.activity-card h1 { font-size: 28px; color: #f1faf6; }
.activity-description { font-size: 14px; color: #b8cfc6; }
.activity-progress { height: 8px; background: #24453a; border-radius: 4px; }
.activity-progress-fill { width: 75%; background: #6ee7b7; }
.activity-caption { font-size: 12px; color: #8ac7b4; }`,
} satisfies GenerationSources;