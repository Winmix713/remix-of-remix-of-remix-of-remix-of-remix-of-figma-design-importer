import { createFileRoute } from "@tanstack/react-router";
import { handleFigmaAnalysis } from "@/lib/figma-analysis.server";

export const Route = createFileRoute("/api/analyze-figma")({
  server: { handlers: { POST: ({ request }) => handleFigmaAnalysis(request) } },
});