import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlGenerationPanel } from "@/components/HtmlGenerationPanel";

const files = { html: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body>Hello</body></html>', css: "body{color:red}", warnings: [] };
const resultResponse = () => new Response(JSON.stringify({ type: "result", files }) + "\n");
function fillSources() {
  fireEvent.change(screen.getByLabelText("JSX-kód"), { target: { value: "<main>Hello</main>" } });
  fireEvent.change(screen.getByLabelText("A JSX-hez tartozó CSS"), { target: { value: "main{}" } });
  fireEvent.change(screen.getByLabelText("Teljes Figma CSS"), { target: { value: "main{color:red}" } });
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("generation controls", () => {
  it("blocks oversized call plans without making any request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<HtmlGenerationPanel figmaDesign={"x".repeat(7_000_000)} />);
    fillSources();
    expect(screen.getByRole("alert")).toHaveTextContent("Nem indult AI-hívás");
    const button = screen.getByRole("button", { name: "HTML és CSS generálása" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("JSX-kód")).toHaveValue("<main>Hello</main>");
  });
  it("requires explicit multipass consent and shows stage progress", async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    fillSources();
    fireEvent.change(screen.getByLabelText("Teljes Figma CSS"), { target: { value: "x".repeat(60_000) } });
    const button = screen.getByRole("button", { name: "HTML és CSS generálása" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Engedélyezem a több AI-hívást/ }));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await act(async () => { finish(new Response(JSON.stringify({ type: "stage", message: "Forrásrészek elemzése: 1/4" }) + "\n" + JSON.stringify({ type: "result", files }) + "\n")); });
    await waitFor(() => expect(screen.getByLabelText("HTML eredmény")).toHaveValue(files.html));
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body).figmaCss).toHaveLength(60_000);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("cleans only the fourth source, sends the cleaned CSS and restores the original", async () => {
    const fetchMock = vi.fn().mockResolvedValue(resultResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    fillSources();
    const original = "/* A */\n\nleft: 2px;\nleft: 2px;\n\n";
    fireEvent.change(screen.getByLabelText("Teljes Figma CSS"), { target: { value: original } });
    fireEvent.click(screen.getByRole("button", { name: "CSS tisztítása és tömörítése" }));
    expect(screen.getByLabelText("Teljes Figma CSS")).toHaveValue("/* A */\nleft:2px;");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("JSX-kód")).toHaveValue("<main>Hello</main>");
    expect(screen.getByLabelText("A JSX-hez tartozó CSS")).toHaveValue("main{}");
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    await waitFor(() => expect(screen.getByLabelText("HTML eredmény")).toHaveValue(files.html));
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1].body);
    expect(body.figmaCss).toBe("/* A */\nleft:2px;");
    expect(body.figmaDesign).toBe("const data={};");
    fireEvent.click(screen.getByRole("button", { name: "Eredeti CSS visszaállítása" }));
    expect(screen.getByLabelText("Teljes Figma CSS")).toHaveValue(original);
    expect(screen.getByRole("button", { name: "HTML letöltése" })).toBeDisabled();
  });
  it("preserves malformed CSS and clears cleanup feedback on manual edits", () => {
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    const source = screen.getByLabelText("Teljes Figma CSS");
    fireEvent.change(source, { target: { value: ".a{" } });
    fireEvent.click(screen.getByRole("button", { name: "CSS tisztítása és tömörítése" }));
    expect(source).toHaveValue(".a{");
    expect(screen.getByRole("alert")).toHaveTextContent("változatlan maradt");
    fireEvent.change(source, { target: { value: "left: 0;\n\n" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "CSS tisztítása és tömörítése" }));
    expect(screen.getByRole("button", { name: "Eredeti CSS visszaállítása" })).toBeInTheDocument();
    fireEvent.change(source, { target: { value: "left: 1px;" } });
    expect(screen.queryByRole("button", { name: "Eredeti CSS visszaállítása" })).not.toBeInTheDocument();
  });
  it("requires all three inputs and disables stale downloads after a source edit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resultResponse()));
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    expect(screen.getByRole("button", { name: "HTML és CSS generálása" })).toBeDisabled();
    fillSources();
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    await waitFor(() => expect(screen.getByLabelText("HTML eredmény")).toHaveValue(files.html));
    expect(screen.getByRole("button", { name: "HTML letöltése" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("JSX-kód"), { target: { value: "<main>Changed</main>" } });
    expect(screen.getByRole("button", { name: "HTML letöltése" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "CSS letöltése" })).toBeDisabled();
  });
  it("ignores a late result after Stop and lets a new attempt succeed", async () => {
    let resolveFirst!: (value: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveFirst = resolve; })).mockResolvedValueOnce(resultResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    fillSources();
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    fireEvent.click(screen.getByRole("button", { name: "Leállítás" }));
    await act(async () => { resolveFirst(resultResponse()); });
    expect(screen.queryByLabelText("HTML eredmény")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    await waitFor(() => expect(screen.getByLabelText("HTML eredmény")).toHaveValue(files.html));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("preserves inputs after failure, without automatic retries", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"type":"error","message":"Test failure"}\n'));
    vi.stubGlobal("fetch", fetchMock);
    render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    fillSources();
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    await waitFor(() => expect(screen.getByText("Test failure")).toBeInTheDocument());
    expect(screen.getByLabelText("JSX-kód")).toHaveValue("<main>Hello</main>");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("marks results stale when the imported Figma source changes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resultResponse()));
    const view = render(<HtmlGenerationPanel figmaDesign="const data={};" />);
    fillSources();
    fireEvent.click(screen.getByRole("button", { name: "HTML és CSS generálása" }));
    await waitFor(() => expect(screen.getByLabelText("HTML eredmény")).toHaveValue(files.html));
    view.rerender(<HtmlGenerationPanel figmaDesign="const data={changed:true};" />);
    expect(screen.getByRole("button", { name: "HTML letöltése" })).toBeDisabled();
  });
});