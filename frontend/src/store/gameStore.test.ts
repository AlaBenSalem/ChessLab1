import { beforeEach, describe, expect, it, vi } from "vitest";
import { Chess } from "chess.js";

vi.mock("../lib/sounds", () => ({ playSound: vi.fn(), playChessMoveSound: vi.fn(), unlockAudio: vi.fn() }));

import { useGameStore } from "./gameStore";
import { buildPgn } from "../lib/pgnExport";

describe("analysis move variations", () => {
  beforeEach(() => useGameStore.getState().resetGame());

  it("keeps sibling lines, navigates them, and exports them as PGN variations", () => {
    const store = useGameStore.getState();
    expect(store.movePiece("e2", "e4")).toBe(true);
    useGameStore.getState().previousMove();
    expect(useGameStore.getState().fen).toBe(new Chess().fen());
    expect(useGameStore.getState().movePiece("e2", "e3")).toBe(true);

    let state = useGameStore.getState();
    const rootMoves = Object.values(state.variationNodes).filter((node) => node.parentId === null);
    expect(rootMoves.map((node) => node.move.san).sort()).toEqual(["e3", "e4"]);
    expect(state.moves.map((move) => move.san)).toEqual(["e3"]);

    state.firstMove();
    state.nextMove();
    expect(useGameStore.getState().moves.map((move) => move.san)).toEqual(["e3"]);
    const e4 = rootMoves.find((node) => node.move.san === "e4");
    expect(e4).toBeDefined();
    state.selectVariation(e4!.id);
    const expectedE4 = new Chess();
    expectedE4.move("e4");
    expect(useGameStore.getState().fen).toBe(expectedE4.fen());
    expect(useGameStore.getState().moves.map((move) => move.san)).toEqual(["e4"]);
    expect(useGameStore.getState().movePiece("e7", "e5")).toBe(true);

    state = useGameStore.getState();
    state.previousMove();
    state.previousMove();
    const e3 = rootMoves.find((node) => node.move.san === "e3");
    expect(e3).toBeDefined();
    state.selectVariation(e3!.id);
    expect(useGameStore.getState().moves.map((move) => move.san)).toEqual(["e3"]);
    expect(useGameStore.getState().movePiece("c7", "c5")).toBe(true);
    useGameStore.getState().firstMove();
    expect(Object.keys(useGameStore.getState().variationNodes)).toHaveLength(4);
    const currentE4 = Object.values(useGameStore.getState().variationNodes).find((node) => node.parentId === null && node.move.san === "e4");
    expect(currentE4).toBeDefined();
    useGameStore.getState().selectVariation(currentE4!.id);
    useGameStore.getState().previousMove();
    expect(useGameStore.getState().movePiece("e2", "e4")).toBe(true);
    expect(Object.keys(useGameStore.getState().variationNodes)).toHaveLength(4);
    useGameStore.getState().firstMove();

    const finalState = useGameStore.getState();
    const pgn = buildPgn({
      chess: finalState.chess,
      event: "Test",
      whiteName: "White",
      blackName: "Black",
      result: "*",
      opening: null,
      variationNodes: finalState.variationNodes,
      preferredChildren: finalState.preferredChildren,
    });
    expect(pgn).toContain("1. e4 (1. e3 c5) e5");
    const importedPgn = new Chess();
    expect(() => importedPgn.loadPgn(pgn)).not.toThrow();
    expect(importedPgn.history()).toEqual(["e4", "e5"]);
  });

  it("advances from the starting position when the remembered forward branch is stale", () => {
    const store = useGameStore.getState();
    expect(store.movePiece("e2", "e4")).toBe(true);
    useGameStore.getState().firstMove();
    useGameStore.setState({ preferredChildren: { root: "missing-node" } });

    useGameStore.getState().nextMove();

    expect(useGameStore.getState().moves.map((move) => move.san)).toEqual(["e4"]);
  });
});
