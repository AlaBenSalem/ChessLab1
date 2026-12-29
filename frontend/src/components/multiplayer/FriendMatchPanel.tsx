import { useState } from "react";
import { ArrowLeft, Check, Copy, LoaderCircle, Link2, Swords, X } from "lucide-react";
import type { ColorChoice, TimeControl } from "../../hooks/useComputerGame";
import type { MultiplayerRoom, Seat } from "../../lib/multiplayerApi";
import { ColorChoiceSelector, GameModeSelector, TimeControlSelector } from "../board/layout/GameSettingsControls";

interface Props {
  room: MultiplayerRoom | null;
  roomId: string | null;
  currentSeat: Seat | null;
  invitation: string;
  loading: boolean;
  creating: boolean;
  error: string | null;
  copied: boolean;
  connected: boolean;
  now: number;
  reconnectedDeadline: string | null;
  matchType: "casual" | "rated";
  timeControl: TimeControl;
  colorChoice: ColorChoice;
  onMatchTypeChange: (value: "casual" | "rated") => void;
  onTimeControlChange: (value: TimeControl) => void;
  onColorChoiceChange: (value: ColorChoice) => void;
  onCreate: () => void;
  onSetupAnother: () => void;
  onJoinInvitation: (value: string) => void;
  onCopy: () => void;
  onCancel: () => void;
  onClose: () => void;
}

function roomResult(room: MultiplayerRoom, uid: string | undefined) {
  if (!room.result) return "Game finished.";
  if (room.result.reason === "mutual_abandonment") return "Both players disconnected. The game is a draw.";
  if (room.result.winnerUid === null) return `Draw by ${room.result.reason.replaceAll("_", " ")}.`;
  return room.result.winnerUid === uid
    ? `You win by ${room.result.reason.replaceAll("_", " ")}.`
    : `You lose by ${room.result.reason.replaceAll("_", " ")}.`;
}

export function FriendMatchPanel({
  room,
  roomId,
  currentSeat,
  invitation,
  loading,
  creating,
  error,
  copied,
  connected,
  now,
  reconnectedDeadline,
  matchType,
  timeControl,
  colorChoice,
  onMatchTypeChange,
  onTimeControlChange,
  onColorChoiceChange,
  onCreate,
  onSetupAnother,
  onJoinInvitation,
  onCopy,
  onCancel,
  onClose,
}: Props) {
  const [joinInput, setJoinInput] = useState("");
  const ownPlayer = room && currentSeat ? room[currentSeat] : null;
  const opponentSeat: Seat | null = currentSeat ? currentSeat === "host" ? "guest" : "host" : null;
  const opponent = room && opponentSeat ? room[opponentSeat] : null;
  const disconnectedSeat = room
    ? (["host", "guest"] as const).find(seat => Boolean(room.connections[seat].abandonmentDeadline))
    : undefined;
  const deadline = disconnectedSeat && room ? room.connections[disconnectedSeat].abandonmentDeadline : null;
  const secondsLeft = deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)) : 0;

  return (
    <section className="flex h-full min-h-[26rem] min-w-0 flex-col overflow-y-auto rounded-xl border border-white/[0.06] bg-[#222] p-4 shadow-xl sm:p-5" aria-label="Friend Match">
      <header className="flex shrink-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-300/10 text-orange-200"><Swords size={20} /></span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-orange-200">ChessLab multiplayer</p>
            <h2 className="mt-0.5 truncate text-lg font-extrabold text-white">Friend Match</h2>
          </div>
        </div>
        <button type="button" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-white/10 hover:text-white" aria-label="Close Friend Match">
          <X size={18} />
        </button>
      </header>

      {!roomId && !loading ? (
        <div className="mt-5 flex min-h-0 flex-1 flex-col gap-5">
          <p className="text-sm leading-5 text-stone-400">Create a private room and share the link, or join an invitation from a friend.</p>
          <GameModeSelector
            rated={matchType === "rated"}
            onChange={value => onMatchTypeChange(value ? "rated" : "casual")}
            description={matchType === "rated" ? "Ranked Friend Matches update multiplayer rating. Computer ELO stays separate." : "Casual matches do not change ratings."}
          />
          <TimeControlSelector value={timeControl} onChange={onTimeControlChange} />
          <ColorChoiceSelector value={colorChoice} onChange={onColorChoiceChange} title="Your preferred color" />

          {error && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/10 px-3 py-2.5 text-xs leading-5 text-rose-200">{error}</p>}
          <button type="button" onClick={onCreate} disabled={creating} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 text-sm font-extrabold text-black transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60">
            {creating ? <LoaderCircle size={17} className="animate-spin" /> : <Swords size={17} />}
            Create private room
          </button>

          <div className="relative flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-stone-600"><span className="h-px flex-1 bg-white/10" />or join<span className="h-px flex-1 bg-white/10" /></div>
          <form onSubmit={event => { event.preventDefault(); onJoinInvitation(joinInput); }} className="flex gap-2">
            <input value={joinInput} onChange={event => setJoinInput(event.target.value)} aria-label="Invitation link or room ID" placeholder="Paste invitation link or room ID" className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-3 text-xs text-white outline-none placeholder:text-stone-600 focus:border-orange-300/60" />
            <button type="submit" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-orange-300/20 px-3 text-xs font-bold text-orange-100 transition hover:bg-orange-300/10"><Link2 size={14} />Join</button>
          </form>
        </div>
      ) : loading ? (
        <div className="grid min-h-64 flex-1 place-items-center text-sm text-stone-400"><span className="inline-flex items-center gap-2"><LoaderCircle size={17} className="animate-spin" />Opening invitation…</span></div>
      ) : room ? (
        <div className="mt-5 flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-stone-500">Private room · {room.roomId}</p><p className="mt-1 text-base font-bold text-white">{room.status === "waiting" ? "Waiting for your friend" : room.status === "ready" ? "Both players connected" : room.status === "playing" ? "Game in progress" : room.status === "finished" ? "Game finished" : `Room ${room.status}`}</p></div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold capitalize ${room.status === "playing" ? "border-emerald-300/20 bg-emerald-300/10 text-emerald-200" : "border-white/10 text-stone-300"}`}>{room.status}</span>
          </div>

          <div className="space-y-2">
            {([ ["host", room.host], ["guest", room.guest] ] as const).map(([seat, player]) => (
              <div key={seat} className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${seat === currentSeat ? "border-orange-300/20 bg-orange-300/[.05]" : "border-white/[.06] bg-black/20"}`}>
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-stone-100">{player?.displayName ?? "Waiting for opponent"}{player?.uid === ownPlayer?.uid ? <span className="ml-1 text-xs font-medium text-orange-200">You</span> : null}</p><p className="mt-0.5 text-[10px] uppercase tracking-wider text-stone-500">{player ? `${player.color} · ${seat}` : "Not joined"}</p></div>
                <span className={`h-2 w-2 shrink-0 rounded-full ${room.connections[seat].connected ? "bg-emerald-400" : player ? "bg-amber-300" : "bg-stone-700"}`} aria-label={room.connections[seat].connected ? "Connected" : player ? "Disconnected" : "Not joined"} />
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/[.06] bg-black/20 p-3 text-xs text-stone-400">
            <div className="flex justify-between gap-2"><span>Game mode</span><strong className="font-bold text-stone-200">{room.matchType === "rated" ? "Ranked" : "Casual"}</strong></div>
            <div className="mt-2 flex justify-between gap-2"><span>Time control</span><strong className="font-bold text-stone-200">{room.settings.initialTime === null ? "Unlimited" : `${room.settings.initialTime / 60}+${room.settings.increment}`}</strong></div>
            <div className="mt-2 flex justify-between gap-2"><span>Your color</span><strong className="font-bold capitalize text-stone-200">{ownPlayer?.color ?? "—"}</strong></div>
            <div className="mt-2 flex justify-between gap-2"><span>Opponent color</span><strong className="font-bold capitalize text-stone-200">{opponent?.color ?? "—"}</strong></div>
          </div>

          {room.status === "waiting" && (
            <div className="rounded-xl border border-orange-300/15 bg-orange-300/[.04] p-3">
              <label htmlFor="friend-invitation" className="text-xs font-semibold text-stone-200">Invitation link</label>
              <div className="mt-2 flex gap-2"><input id="friend-invitation" readOnly value={invitation} className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 text-[10px] text-stone-300" /><button type="button" onClick={() => void onCopy()} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-orange-300 px-2.5 text-xs font-extrabold text-black">{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</button></div>
              <p className="mt-2 text-[10px] text-stone-500">Waiting rooms expire at {new Date(room.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
            </div>
          )}

          {room.status === "ready" && <p role="status" className="rounded-xl border border-emerald-300/15 bg-emerald-300/[.05] px-3 py-2.5 text-xs leading-5 text-emerald-100">The same ChessLab board will start as soon as both player connections are ready.</p>}
          {room.status === "playing" && <div className="rounded-xl border border-white/[.06] bg-black/20 px-3 py-2.5 text-xs text-stone-300"><p className="font-semibold">{room.game.turn === ownPlayer?.color ? "Your move" : "Opponent to move"}{room.game.turn === "white" && room.game.fen.includes(" w ") ? " · White" : " · Black"}</p><p className="mt-1 text-[10px] text-stone-500">Move {room.game.moveNumber} · the shared main board is active.</p></div>}
          {deadline && room.status === "playing" && <p role="status" className="rounded-xl border border-amber-300/20 bg-amber-300/[.06] px-3 py-2.5 text-xs leading-5 text-amber-100">{disconnectedSeatText(disconnectedSeat, opponentSeat, currentSeat)} Reconnect in <strong className="tabular-nums">{secondsLeft}</strong> seconds.</p>}
          {reconnectedDeadline && Date.parse(reconnectedDeadline) > now && room.status === "playing" && <p role="status" className="text-[10px] text-emerald-200">Reconnected. The server deadline was {Math.ceil((Date.parse(reconnectedDeadline) - now) / 1000)} seconds away.</p>}
          {room.status === "finished" && <p role="status" className="rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm font-semibold text-stone-100">{roomResult(room, ownPlayer?.uid)}</p>}
          {!connected && room.status !== "finished" && <p role="status" className="text-[10px] text-amber-200">Connecting to the ChessLab game server…</p>}
          {error && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/10 px-3 py-2.5 text-xs leading-5 text-rose-200">{error}</p>}

          <div className="mt-auto flex flex-wrap gap-2 border-t border-white/[.06] pt-3">
            {room.status === "waiting" && currentSeat === "host" && <button type="button" onClick={onCancel} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-stone-500 transition hover:bg-white/5 hover:text-white">Cancel room</button>}
            {room.status === "finished" && <button type="button" onClick={onSetupAnother} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-orange-300 px-3 text-xs font-extrabold text-black"><Swords size={14} />Set up new match</button>}
            <button type="button" onClick={onClose} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-semibold text-stone-300 transition hover:bg-white/5 hover:text-white"><ArrowLeft size={14} />Close panel</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex min-h-0 flex-1 flex-col gap-3">
          <p className="text-sm text-stone-400">This invitation could not be opened.</p>
          {error && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/10 px-3 py-2.5 text-xs text-rose-200">{error}</p>}
          <button type="button" onClick={onClose} className="mt-auto inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/10 text-sm text-stone-300"><ArrowLeft size={15} />Back to ChessLab</button>
        </div>
      )}
    </section>
  );
}

function disconnectedSeatText(disconnected: Seat | undefined, opponent: Seat | null, own: Seat | null) {
  if (disconnected === opponent) return "Your friend disconnected.";
  if (disconnected === own) return "Your connection was interrupted.";
  return "A player disconnected.";
}
