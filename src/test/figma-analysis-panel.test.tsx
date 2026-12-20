import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FigmaAnalysisPanel } from "@/components/FigmaAnalysisPanel";

const node = JSON.stringify({ id: "1:2", type: "COMPONENT", name: "Card" });
function fill() {
  fireEvent.change(screen.getByLabelText("Figma-node-adatok (JSON)"), { target: { value: node } });
  fireEvent.click(screen.getByRole("checkbox"));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Figma analysis controls", () => {
  it("requires fresh consent when the input changes", () => {
    render(<FigmaAnalysisPanel />);
    const button = screen.getByRole("button", { name: "Rétegek elemzése" });
    expect(button).toBeDisabled();
    fill();
    expect(button).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Figma-node-adatok (JSON)"), { target: { value: node + " " } });
    expect(button).toBeDisabled();
  });
  it("preserves input and partial output after failure with no automatic retry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"type":"delta","text":"Részleges összefoglaló"}\n{"type":"error","message":"A kérés félbeszakadt."}\n'));
    vi.stubGlobal("fetch", fetchMock);
    render(<FigmaAnalysisPanel />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Rétegek elemzése" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("félbeszakadt"));
    expect(screen.getByLabelText("Figma-node-adatok (JSON)")).toHaveValue(node);
    expect(screen.getByLabelText("AI rétegelemzés eredménye")).toHaveTextContent("Részleges összefoglaló");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("does not accept late completion after an explicit stop", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; })));
    render(<FigmaAnalysisPanel />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Rétegek elemzése" }));
    fireEvent.click(screen.getByRole("button", { name: "Elemzés leállítása" }));
    await act(async () => { finish(new Response('{"type":"delta","text":"Late report"}\n{"type":"done"}\n')); });
    expect(screen.getByRole("status")).toHaveTextContent("leállítva");
    expect(screen.queryByLabelText("AI rétegelemzés eredménye")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Figma-node-adatok (JSON)")).toHaveValue(node);
  });
});