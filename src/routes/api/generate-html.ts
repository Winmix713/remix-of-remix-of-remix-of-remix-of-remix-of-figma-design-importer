import { createFileRoute } from "@tanstack/react-router";
import { handleGeneration } from "@/lib/html-generation.server";

export const Route = createFileRoute("/api/generate-html")({
  server: { handlers: { POST: ({ request }) => handleGeneration(request) } },
});