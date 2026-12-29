import type { Server } from 'socket.io';
import type { RoomSnapshot } from './multiplayer.types.js';
import { clockDeadlineFromSnapshot } from './abandonment.policy.js';
import { getRoomService, serverNowMs } from './room.service.js';

/** Local timers are wakeups only; persisted Firestore deadlines decide outcomes. */
export class AbandonmentDeadlineManager {
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly io: Server, private readonly service = getRoomService) {}

  schedule(room: RoomSnapshot): void {
    const oldTimer = this.timers.get(room.roomId);
    if (oldTimer) clearInterval(oldTimer);
    this.timers.delete(room.roomId);
    if (room.status !== 'playing') return;
    const timer = setInterval(() => {
      const now = serverNowMs();
      const abandonmentDeadlines = (['host', 'guest'] as const).flatMap(seat => {
        const deadline = room.connections[seat].abandonmentDeadline;
        const deadlineMs = deadline ? Date.parse(deadline) : Number.NaN;
        if (!Number.isFinite(deadlineMs)) return [];
        this.io.to(room.roomId).emit('player:reconnect-countdown', {
          seat, deadline: deadline!, remainingSeconds: Math.max(0, Math.ceil((deadlineMs - now) / 1000)),
        });
        return [{ seat, deadline: deadlineMs }];
      });
      const bothOffline = !room.connections.host.connected && !room.connections.guest.connected;
      const applicableAbandonment = bothOffline && abandonmentDeadlines.length === 2
        ? Math.max(...abandonmentDeadlines.map(item => item.deadline))
        : Math.min(...abandonmentDeadlines.map(item => item.deadline));
      const snapshotAt = Date.parse(room.clockSnapshotAt);
      const activeSince = room.game.activeSince ? Date.parse(room.game.activeSince) : Number.NaN;
      const activeTime = room.game.turn === 'white' ? room.game.whiteTimeMs : room.game.blackTimeMs;
      // Room snapshots expose remaining time as of clockSnapshotAt; do not subtract
      // activeSince a second time when scheduling the persisted clock deadline.
      const clockDeadline = clockDeadlineFromSnapshot(snapshotAt, activeSince, activeTime);
      const wakeAt = Math.min(Number.isFinite(applicableAbandonment) ? applicableAbandonment : Number.POSITIVE_INFINITY,
        Number.isFinite(clockDeadline) ? clockDeadline : Number.POSITIVE_INFINITY);
      if (now < wakeAt) return;
      clearInterval(timer);
      this.timers.delete(room.roomId);
      const service = this.service();
      const processing = Number.isFinite(clockDeadline) && clockDeadline <= now
        ? service.expireClock(room.roomId, now)
        : service.expireAbandonment(room.roomId, now);
      void processing.then(updated => {
        if (!updated) return;
        this.io.to(room.roomId).emit('room:state', updated);
        if (updated.status === 'finished') this.io.to(room.roomId).emit('game:finished', { room: updated });
        this.schedule(updated);
      }).catch(error => console.error('Could not process multiplayer deadline.', error));
    }, 1000);
    timer.unref?.();
    this.timers.set(room.roomId, timer);
  }

  async recover(): Promise<void> {
    const service = this.service();
    await service.recoverAfterRestart();
    for (const room of await service.listPlaying()) this.schedule(room);
    await service.expireWaiting();
  }

  async sweep(): Promise<void> {
    const service = this.service();
    for (const room of await service.sweep()) this.schedule(room);
  }

  stop(): void {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
  }
}
