import type { Firestore } from 'firebase-admin/firestore';
import { PuzzleService } from './puzzleService.js';

/** User-scoped progress facade; all document IDs come from the verified Firebase UID. */
export class PuzzleProgressService {
  private readonly puzzles: PuzzleService;
  constructor(db: Firestore) { this.puzzles = new PuzzleService(db); }
  get(uid: string) { return this.puzzles.progress(uid); }
  rating(uid: string) { return this.puzzles.puzzleRating(uid); }
  history(uid: string, limit: number, cursor?: string) { return this.puzzles.history(uid, limit, cursor); }
}
