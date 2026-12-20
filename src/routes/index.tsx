import { createFileRoute } from "@tanstack/react-router";
import { FigmaWorkspace } from "@/components/FigmaWorkspace";

const title = "Figma Import Studio — Figma-export és HTML–CSS generálás";
const description =
  "Importálj egy Figma-keretet, majd a Figma-adatok, JSX és CSS források alapján készíts letölthető HTML- és CSS-fájlokat.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <FigmaWorkspace />;
}
