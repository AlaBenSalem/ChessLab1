import { Chess } from "chess.js";
import type { getOpeningForMoves } from "./openingBook";
import type { VariationNode } from "../store/gameStore";

type Opening = ReturnType<typeof getOpeningForMoves>;

const SITE = "ChessLab";

interface BuildPgnOptions {
  /** The live game. It is only read, never mutated. */
  chess: Chess;
  event: string;
  whiteName: string;
  blackName: string;
  result: string;
  /** Recognised opening; falls back to the game's own ECO/Opening headers. */
  opening: Opening | null;
  /** `[baseSeconds, incrementSeconds]`; omit for untimed games. */
  timeControl?: readonly [number, number];
  variationNodes?: Record<string, VariationNode>;
  preferredChildren?: Record<string, string>;
}

const renderVariationTree = (nodes: Record<string, VariationNode>, preferred: Record<string, string>) => {
  const roots = Object.values(nodes).filter((node) => node.parentId === null).map((node) => node.id);
  if (!roots.length) return "*";
  const renderFrom = (firstId: string, omitFirstSiblings = false): string => {
    const tokens: string[] = [];
    let id: string | undefined = firstId;
    let first = true;
    while (id) {
      const node = nodes[id];
      if (!node) break;
      const move = node.move;
      const prefix = move.color === "w" ? `${move.moveNumber ?? 1}.` : first ? `${move.moveNumber ?? 1}...` : "";
      tokens.push([prefix, move.san].filter(Boolean).join(" "));
      const siblings = node.parentId
        ? nodes[node.parentId]?.children ?? []
        : roots;
      if (!(first && omitFirstSiblings)) {
        for (const alternative of siblings) {
          if (alternative !== id) tokens.push(`(${renderFrom(alternative, true)})`);
        }
      }
      id = preferred[id] ?? node.children[0];
      first = false;
    }
    return tokens.join(" ");
  };
  return renderFrom(preferred.root ?? roots[0]);
};

const formatPgnDate = (date: Date) =>
  `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;

/**
 * Builds a PGN by replaying the game on a fresh `Chess` instance, so the
 * store's board (and its headers) are never touched.
 */
export function buildPgn({
  chess,
  event,
  whiteName,
  blackName,
  result,
  opening,
  timeControl,
  variationNodes,
  preferredChildren = {},
}: BuildPgnOptions): string {
  const headers = chess.header();
  const startFen = headers.FEN;
  const exported = startFen ? new Chess(startFen) : new Chess();

  exported.header(
    "Event", event,
    "Site", SITE,
    "Date", formatPgnDate(new Date()),
    "Round", "-",
    "White", whiteName,
    "Black", blackName,
    "Result", result,
  );
  if (startFen) exported.header("SetUp", "1", "FEN", startFen);

  const eco = opening?.eco ?? headers.ECO;
  const openingName = opening?.name ?? headers.Opening;
  if (eco) exported.header("ECO", eco);
  if (openingName) exported.header("Opening", openingName);
  if (timeControl) exported.header("TimeControl", `${timeControl[0]}+${timeControl[1]}`);

  if (!variationNodes || Object.keys(variationNodes).length === 0) {
    for (const { from, to, promotion } of chess.history({ verbose: true })) exported.move({ from, to, promotion });
    return exported.pgn({ maxWidth: 80, newline: "\n" });
  }
  const headerText = exported.pgn({ maxWidth: 80, newline: "\n" }).split("\n").filter((line) => line.startsWith("[")).join("\n");
  const body = renderVariationTree(variationNodes, preferredChildren);
  const resultSuffix = result || "*";
  return `${headerText}\n\n${body} ${resultSuffix}`;
}
