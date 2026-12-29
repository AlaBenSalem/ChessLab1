import { create } from "zustand";
import { Chess } from "chess.js";
import type { Move, Square } from "chess.js";
import { playChessMoveSound, playSound, unlockAudio } from "../lib/sounds";

export type HistoryMove = Move & { moveNumber: number; ply: number; nodeId: string };
type StoredMove = Pick<Move, "color" | "from" | "to" | "piece" | "captured" | "promotion" | "san" | "flags" | "before" | "after"> & { moveNumber?: number; ply?: number };

export interface VariationNode {
  id: string;
  parentId: string | null;
  move: StoredMove;
  children: string[];
}

interface GameState {
  chess: Chess;
  fen: string;
  moves: HistoryMove[];
  viewIndex: number;
  selectedSquare: Square | null;
  legalMoves: Square[];
  lastMove: { from: Square; to: Square } | null;
  gameSessionId: string;
  isImported: boolean;
  initialFen: string;
  variationNodes: Record<string, VariationNode>;
  cursorId: string | null;
  preferredChildren: Record<string, string>;
  selectSquare: (square: Square) => void;
  movePiece: (from: Square, to: Square, promotion?: "q" | "r" | "b" | "n") => boolean;
  resetGame: () => void;
  setResultHeader: (result: string) => void;
  setViewIndex: (index: number) => void;
  selectVariation: (nodeId: string) => void;
  firstMove: () => void;
  previousMove: () => void;
  nextMove: () => void;
  lastMoveInHistory: () => void;
  undoMove: () => void;
  redoMove: () => void;
  loadPgn: (pgn: string) => string | null;
}

const makeHistory = (nodes: Record<string, VariationNode>, cursorId: string | null, initialFen: string): HistoryMove[] => {
  const reversed: VariationNode[] = [];
  let id = cursorId;
  while (id) {
    const node = nodes[id];
    if (!node) break;
    reversed.push(node);
    id = node.parentId;
  }
  const path = reversed.reverse();
  const fields = initialFen.split(" ");
  const startingNumber = Number.parseInt(fields[5] ?? "1", 10) || 1;
  const startsWithBlack = fields[1] === "b";
  return path.map(({ move, id }, index) => ({
    ...move,
    moveNumber: startingNumber + Math.floor((index + (startsWithBlack ? 1 : 0)) / 2),
    ply: index,
    nodeId: id,
  } as HistoryMove));
};

const positionAt = (initialFen: string, moves: HistoryMove[], headers: Record<string, string> = {}) => {
  const position = new Chess(initialFen);
  const restoredHeaders = Object.entries(headers).flatMap(([key, value]) => [key, value]);
  if (restoredHeaders.length) position.header(...restoredHeaders);
  if (initialFen !== new Chess().fen()) position.header("SetUp", "1", "FEN", initialFen);
  for (const move of moves) position.move({ from: move.from, to: move.to, promotion: move.promotion });
  return position;
};

const lastOf = (moves: HistoryMove[]) => {
  const move = moves.at(-1);
  return move ? { from: move.from, to: move.to } : null;
};

const fresh = () => new Chess();
const newGameSessionId = () => globalThis.crypto.randomUUID();

export const useGameStore = create<GameState>((set, get) => ({
  chess: fresh(), fen: fresh().fen(), moves: [], viewIndex: -1,
  selectedSquare: null, legalMoves: [], lastMove: null, isImported: false,
  gameSessionId: newGameSessionId(),
  initialFen: fresh().fen(), variationNodes: {}, cursorId: null, preferredChildren: {},

  movePiece: (from, to, promotion = "q") => {
    unlockAudio();
    const state = get();
    const moves = makeHistory(state.variationNodes, state.cursorId, state.initialFen);
    const position = positionAt(state.initialFen, moves, state.chess.header());
    try {
      const move = position.move({ from, to, promotion });
      position.header("Result", "*");
      const parentId = state.cursorId;
      const existingId = (parentId ? state.variationNodes[parentId]?.children : Object.keys(state.variationNodes).filter((id) => state.variationNodes[id].parentId === null))
        ?.find((id) => {
          const candidate = state.variationNodes[id].move;
          return candidate.from === move.from && candidate.to === move.to && candidate.promotion === move.promotion;
        });
      let nodes = state.variationNodes;
      let nodeId = existingId;
      if (!nodeId) {
        nodeId = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        const startingFields = state.initialFen.split(" ");
        const moveNumber = (Number.parseInt(startingFields[5] ?? "1", 10) || 1) + Math.floor((moves.length + (startingFields[1] === "b" ? 1 : 0)) / 2);
        const node: VariationNode = { id: nodeId, parentId, move: Object.assign(move, { moveNumber, ply: moves.length }), children: [] };
        nodes = { ...nodes, [nodeId]: node };
        const siblings = parentId ? [...(nodes[parentId]?.children ?? [])] : Object.keys(nodes).filter((id) => nodes[id].parentId === null);
        siblings.push(nodeId);
        if (parentId) nodes = { ...nodes, [parentId]: { ...nodes[parentId], children: siblings } };
      }
      playChessMoveSound(position, move);
      const preferredChildren = { ...state.preferredChildren, [parentId ?? "root"]: nodeId };
      const nextMoves = makeHistory(nodes, nodeId, state.initialFen);
      set({ variationNodes: nodes, preferredChildren, cursorId: nodeId, chess: position, fen: position.fen(), moves: nextMoves,
        viewIndex: nextMoves.length - 1, selectedSquare: null, legalMoves: [], lastMove: lastOf(nextMoves) });
      return true;
    } catch { return false; }
  },

  selectSquare: (square) => {
    unlockAudio();
    const { chess, selectedSquare } = get();
    if (selectedSquare === square) { set({ selectedSquare: null, legalMoves: [] }); return; }
    if (selectedSquare && get().movePiece(selectedSquare, square)) return;
    const piece = chess.get(square);
    if (piece && piece.color === chess.turn()) {
      playSound("select");
      set({ selectedSquare: square, legalMoves: chess.moves({ square, verbose: true }).map((move) => move.to) });
    } else set({ selectedSquare: null, legalMoves: [] });
  },

  resetGame: () => {
    const chess = fresh(); playSound("start");
    set({ chess, fen: chess.fen(), moves: [], viewIndex: -1, selectedSquare: null, legalMoves: [], lastMove: null,
      isImported: false, gameSessionId: newGameSessionId(), initialFen: chess.fen(), variationNodes: {}, cursorId: null, preferredChildren: {} });
  },

  setResultHeader: (result) => {
    const state = get();
    if (state.chess.header().Result === result) return;
    const chess = positionAt(state.initialFen, state.moves, { ...state.chess.header(), Result: result });
    set({ chess, fen: chess.fen() });
  },

  setViewIndex: (requestedIndex) => {
    const { moves, cursorId, variationNodes, initialFen } = get();
    const index = Math.max(-1, Math.min(requestedIndex, moves.length - 1));
    const nodeId = index < 0 ? null : moves[index].nodeId;
    if (nodeId === cursorId) return;
    const nextMoves = makeHistory(variationNodes, nodeId, initialFen);
    const chess = positionAt(initialFen, nextMoves, get().chess.header());
    set({ cursorId: nodeId, chess, fen: chess.fen(), moves: nextMoves, viewIndex: nextMoves.length - 1,
      selectedSquare: null, legalMoves: [], lastMove: lastOf(nextMoves) });
  },
  selectVariation: (nodeId) => {
    const node = get().variationNodes[nodeId];
    if (!node) return;
    const parentKey = node.parentId ?? "root";
    set({ preferredChildren: { ...get().preferredChildren, [parentKey]: nodeId } });
    const moves = makeHistory(get().variationNodes, nodeId, get().initialFen);
    const chess = positionAt(get().initialFen, moves, get().chess.header());
    set({ cursorId: nodeId, chess, fen: chess.fen(), moves, viewIndex: moves.length - 1, selectedSquare: null, legalMoves: [], lastMove: lastOf(moves) });
  },
  firstMove: () => {
    const { initialFen, chess: currentChess } = get(); const chess = positionAt(initialFen, [], currentChess.header());
    set({ cursorId: null, chess, fen: chess.fen(), moves: [], viewIndex: -1, selectedSquare: null, legalMoves: [], lastMove: null });
  },
  previousMove: () => { const { cursorId, variationNodes } = get(); if (cursorId) { const node = variationNodes[cursorId]; get().selectVariation(node.parentId ? node.parentId : ""); if (!node.parentId) get().firstMove(); } },
  nextMove: () => {
    const { cursorId, variationNodes, preferredChildren } = get();
    const children = cursorId ? variationNodes[cursorId]?.children ?? [] : Object.keys(variationNodes).filter((id) => variationNodes[id].parentId === null);
    const preferred = preferredChildren[cursorId ?? "root"];
    const next = preferred && children.includes(preferred) ? preferred : children[0];
    if (next) get().selectVariation(next);
  },
  lastMoveInHistory: () => {
    const { cursorId, variationNodes, preferredChildren } = get();
    let id = cursorId;
    if (!id) id = preferredChildren.root ?? Object.keys(variationNodes).find((key) => variationNodes[key].parentId === null) ?? null;
    while (id) {
      const node = variationNodes[id];
      const child = preferredChildren[id] ?? node?.children[0];
      if (!child) break;
      id = child;
    }
    if (id) get().selectVariation(id); else get().firstMove();
  },
  undoMove: () => get().previousMove(),
  redoMove: () => get().nextMove(),

  loadPgn: (pgn) => {
    try {
      if (!pgn.trim()) return "Paste a PGN game first.";
      const loaded = new Chess(); loaded.loadPgn(pgn);
      const initialFen = loaded.header().FEN ?? new Chess().fen();
      const history = loaded.history({ verbose: true });
      if (!history.length) return "The PGN contains no moves.";
      const nodes: Record<string, VariationNode> = {};
      let parentId: string | null = null;
      for (const [ply, move] of history.entries()) {
        const id = `p${Object.keys(nodes).length}`;
        const fields = initialFen.split(" ");
        const moveNumber = (Number.parseInt(fields[5] ?? "1", 10) || 1) + Math.floor((ply + (fields[1] === "b" ? 1 : 0)) / 2);
        nodes[id] = { id, parentId, move: Object.assign(move, { moveNumber, ply }), children: [] };
        if (parentId) nodes[parentId] = { ...nodes[parentId], children: [id] };
        parentId = id;
      }
      const preferredChildren: Record<string, string> = { root: "p0" };
      Object.values(nodes).forEach((node) => { if (node.children[0]) preferredChildren[node.id] = node.children[0]; });
      const moves = makeHistory(nodes, parentId, initialFen);
      set({ chess: loaded, fen: loaded.fen(), moves, viewIndex: moves.length - 1, selectedSquare: null, legalMoves: [],
        lastMove: lastOf(moves), isImported: true, gameSessionId: newGameSessionId(), initialFen, variationNodes: nodes, cursorId: parentId, preferredChildren });
      return null;
    } catch (error) { return error instanceof Error ? error.message : "Could not read this PGN."; }
  },
}));
