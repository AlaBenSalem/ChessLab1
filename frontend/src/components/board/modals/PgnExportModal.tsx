import { Download } from "lucide-react";

interface Props {
  open: boolean;
  moveCount: number;
  value: string;
  message: string;
  onClose: () => void;
  onCopy: () => void;
  onDownload: () => void;
}

export function PgnExportModal({ open, moveCount, value, message, onClose, onCopy, onDownload }: Props) {
  if (!open) return null;
  return <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto overscroll-contain bg-black/65 p-3 backdrop-blur-sm sm:p-4"><section role="dialog" aria-modal="true" aria-labelledby="export-pgn-title" className="max-h-[calc(100dvh-1.5rem)] w-full max-w-xl min-w-0 overflow-y-auto rounded-2xl border border-white/10 bg-[#242424] p-4 shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:p-6"><div className="mb-4 flex items-start justify-between gap-4"><div className="min-w-0"><div className="flex items-center gap-2 text-emerald-300"><Download size={18} className="shrink-0" /><h2 id="export-pgn-title" className="min-w-0 text-lg font-extrabold text-white">Export game</h2></div><p className="mt-1 text-sm text-stone-400">Portable Game Notation · {moveCount} plies</p></div><button type="button" onClick={onClose} className="shrink-0 rounded-lg px-3 py-2 text-sm text-stone-300 transition-colors hover:bg-white/10 hover:text-white">Close</button></div><textarea readOnly value={value} aria-label="PGN export text" className="h-64 max-h-[45dvh] min-h-24 w-full min-w-0 resize-y rounded-xl border border-white/10 bg-[#171717] p-3 font-mono text-xs leading-relaxed text-stone-200 outline-none focus:border-emerald-400/50" /><div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={onCopy} className="rounded-lg border border-white/10 px-4 py-2.5 text-sm font-semibold text-stone-200 transition-colors hover:bg-white/10">Copy PGN</button><button type="button" onClick={onDownload} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-500"><Download size={16} /> Download .pgn</button></div><p role="status" aria-live="polite" className="mt-2 min-h-5 text-right text-xs text-emerald-300">{message}</p></section></div>;
}
