import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { GameAnalysis } from "../../hooks/useGameAnalysis";
import { AnalysisPanel } from "./AnalysisPanel";

const counts = {
  brilliant: 1, great: 2, best: 3, excellent: 4, good: 5, book: 6,
  forced: 7, inaccuracy: 8, miss: 9, mistake: 10, blunder: 11,
};
const report = { accuracy: 83.4, totalMoves: 11, counts, missedWins: 9, averageCentipawnLoss: 24 };
const result = {
  gameKey: "review-test",
  stage: "full" as const,
  analyzedPlies: 0,
  totalPlies: 0,
  isPartial: false,
  moves: [],
  whiteAccuracy: 83.4,
  blackAccuracy: 72.1,
  bookMoves: 6,
  whiteReport: report,
  blackReport: { ...report, accuracy: 72.1 },
  gameResult: "1-0",
  openingName: "Test Opening",
  criticalMoments: [],
};
const analysis = {
  evalResult: null, isThinking: false, isAnalyzing: false, activeStage: null,
  quickStatus: "complete", quickError: null, progress: 100, busy: false,
  error: null, gameSummary: null, result, analyzePosition: vi.fn(), analyzeGame: vi.fn(),
  analyzeQuick: vi.fn(), retryQuick: vi.fn(), cancelAnalysis: vi.fn(), restoreResult: vi.fn(),
} as unknown as GameAnalysis;

const base = {
  analysis,
  activePly: -1,
  onAnalyzeGame: vi.fn(),
  onSelectPly: vi.fn(),
  expanded: true,
  onToggleExpanded: vi.fn(),
};

function markup(props: Partial<React.ComponentProps<typeof AnalysisPanel>> = {}) {
  return renderToStaticMarkup(createElement(AnalysisPanel, { ...base, ...props }));
}

describe("AnalysisPanel", () => {
  it("renders the review header, tabs, and report-backed accuracy and counts without player details or move buttons", () => {
    const html = markup();
    expect(html).toContain("Game Review");
    expect(html).not.toContain("White player");
    expect(html).not.toContain("Black player");
    expect(html).not.toContain("Game result 1-0");
    expect(html).toContain("Summary");
    expect(html).toContain("Move Analysis");
    expect(html).toContain("Key Moments");
    expect(html).toContain("Insights");
    expect(html).toContain("83.4");
    expect(html).toContain("72.1");
    expect(html).toContain("Brilliant");
    expect(html).toContain("11");
    expect(html).not.toContain("Previous move");
    expect(html).not.toContain("Next move");
  });

  it("collapses the review content while retaining the accessible player header", () => {
    const html = markup({ expanded: false });
    expect(html).toContain("aria-expanded=\"false\"");
    expect(html).not.toContain("role=\"tablist\"");
  });
});
