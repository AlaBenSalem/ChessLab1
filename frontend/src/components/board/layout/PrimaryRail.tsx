import {
  Activity,
  FileDown,
  FlipHorizontal2,
  Gauge,
  History,
  Puzzle,
  RotateCcw,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PgnExportButton } from "../PgnExportButton";
import { RailButton } from "./RailButton";
import { UserActions } from "./UserActions";
import type { User } from 'firebase/auth';

interface Props {
  userName: string;
  userEmail: string;
  onSignOut: () => void;
  user: User | null;
  canViewHistory: boolean;
  onViewHistory: () => void;
  onPlayWithFriend?: () => void;
  friendMatchOpen?: boolean;
  multiplayerActive?: boolean;
  onPuzzles: () => void;
  computerMode: boolean;
  setupOpen: boolean;
  analysisBusy: boolean;
  hasMoves: boolean;
  importOpen: boolean;
  showEval: boolean;
  muted: boolean;
  isFlipped: boolean;
  onComputer: () => void;
  onAnalyze: () => void;
  onImport: () => void;
  onExport: () => void;
  onToggleEval: () => void;
  onToggleMute: () => void;
  onFlip: () => void;
  onRestart: () => void;
}

export function PrimaryRail({
  userName,
  userEmail,
  onSignOut,
  user,
  canViewHistory,
  onViewHistory,
  onPlayWithFriend,
  friendMatchOpen = false,
  multiplayerActive = false,
  onPuzzles,
  computerMode,
  setupOpen,
  analysisBusy,
  hasMoves,
  importOpen,
  showEval,
  muted,
  isFlipped,
  onComputer,
  onAnalyze,
  onImport,
  onExport,
  onToggleEval,
  onToggleMute,
  onFlip,
  onRestart,
}: Props) {
  return (
    <nav
      aria-label="Primary"
      className="relative z-20 flex h-14 min-w-0 shrink-0 touch-pan-x items-center gap-1 overflow-x-auto overscroll-x-contain bg-[#141414] px-2 lg:h-full lg:w-14 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:px-0 lg:py-3"
    >
      <img
        src="/chess.svg"
        alt="ChessLab"
        className="h-9 w-9 shrink-0 rounded-md object-cover lg:mb-2"
      />
      <UserActions name={userName} email={userEmail} user={user} onSignOut={onSignOut} />
      {canViewHistory && (
        <RailButton label="Game history" onClick={onViewHistory}>
          <History size={22} />
        </RailButton>
      )}
      {user && onPlayWithFriend && <RailButton label={friendMatchOpen ? "Close Friend Match" : "Play with a Friend"} active={friendMatchOpen} onClick={onPlayWithFriend}><Users size={22} /></RailButton>}
      <RailButton label="Puzzle training" disabled={multiplayerActive} onClick={onPuzzles}><Puzzle size={22} /></RailButton>
      <div className="mx-1 h-7 w-px shrink-0 bg-white/10 lg:mx-0 lg:my-1 lg:h-px lg:w-8" />
      <RailButton
        label={computerMode ? "Exit computer game" : "Play vs Computer"}
        active={computerMode || setupOpen}
        disabled={multiplayerActive}
        onClick={onComputer}
      >
        <Swords size={22} />
      </RailButton>
      <RailButton
        label="Analyze game"
        disabled={analysisBusy || !hasMoves}
        onClick={onAnalyze}
      >
        <Activity size={22} />
      </RailButton>
      <RailButton label="Import PGN" active={importOpen} disabled={multiplayerActive} onClick={onImport}>
        <FileDown size={22} />
      </RailButton>
      <PgnExportButton disabled={!hasMoves} onClick={onExport} />
      <div className="flex-1" />
      <RailButton
        label={showEval ? "Hide evaluation bar" : "Show evaluation bar"}
        active={showEval}
        onClick={onToggleEval}
      >
        <Gauge size={22} />
      </RailButton>
      <RailButton
        label={muted ? "Unmute sounds" : "Mute sounds"}
        onClick={onToggleMute}
      >
        {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
      </RailButton>
      <RailButton label="Flip board" active={isFlipped} onClick={onFlip}>
        <FlipHorizontal2 size={22} />
      </RailButton>
      <RailButton
        label={computerMode ? "Restart computer game" : "Restart game"}
        disabled={multiplayerActive}
        onClick={onRestart}
      >
        <RotateCcw size={22} />
      </RailButton>
    </nav>
  );
}
