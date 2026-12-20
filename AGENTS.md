<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Figma import
- The Figma token goes from the panel straight to api.figma.com in the browser (src/lib/figma-import.ts); never route it through a server function, log it, store it or write it into generated output. Why: the user's token must not leave their browser except to Figma.
- src/test/fixtures/figma-design.example.js is the reference output; the generator must reproduce it byte for byte (timestamp aside).

## HTML/CSS generation
- Keep AI inference in the server-only generation helper and expose a validated same-origin streaming route; send only the four explicit code fields, never Figma credentials. Why: model credentials and import tokens must not reach the client or generation payload.
- Large sources use bounded, sequential hierarchical reference analysis with a conservative total-call ceiling enforced before inference; cover every raw fragment and disclose lossy merging. Why: transport capacity does not guarantee affordable or complete AI processing.

## Figma quality analysis
- Compare exports by parsing their JSON literal without evaluating JavaScript; keep AI layer analysis server-only and accept only a validated structural projection through a same-origin streaming route. Why: completeness checks must be deterministic and Figma credentials must never enter inference.
