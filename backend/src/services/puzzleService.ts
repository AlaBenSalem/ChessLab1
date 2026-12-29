import { FieldPath, FieldValue, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { toPublicPuzzle, type PuzzleRecord } from '../models/puzzle.js';

export function dailyPuzzleRatingAnchor(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Daily puzzle date must be an ISO UTC date.');
  return createHash('sha256').update(`chesslab-daily:${date}`).digest().readUInt32BE(0) % 4001;
}

export interface PuzzleSelectionMetrics {
  queryPages: number;
  candidateDocumentsReturned: number;
  solvedLookupBatches: number;
  solvedCandidatesChecked: number;
  solvedLookupDocuments: number;
  solvedCandidates: number;
  pagesScanned: number;
  estimatedDocumentReads: number;
  cacheHit: false;
  failedOperation: 'candidate_query' | 'solved_lookup' | null;
  readEstimateComplete: boolean;
  durationMs: number;
}

export interface PuzzleRandomOptions {
  minRating: number;
  maxRating: number;
  theme?: string;
  userId?: string;
  onMetrics?: (metrics: PuzzleSelectionMetrics) => void;
}

function logPuzzleReadMetric(operation: string, queryCount: number, documentsReturned: number, estimatedDocumentReads: number): void {
  console.info(JSON.stringify({ event: 'puzzle.firestore_read', operation, queryCount, documentsReturned, estimatedDocumentReads }));
}

export class PuzzleService {
  constructor(private readonly db: Firestore) {}

  async random(options: PuzzleRandomOptions): Promise<ReturnType<typeof toPublicPuzzle> | null> {
    const startedAt = Date.now();
    const metrics: PuzzleSelectionMetrics = {
      queryPages: 0,
      candidateDocumentsReturned: 0,
      solvedLookupBatches: 0,
      solvedCandidatesChecked: 0,
      solvedLookupDocuments: 0,
      solvedCandidates: 0,
      pagesScanned: 0,
      estimatedDocumentReads: 0,
      cacheHit: false,
      failedOperation: null,
      readEstimateComplete: true,
      durationMs: 0,
    };
    const anchor = Math.floor(options.minRating + Math.random() * (options.maxRating - options.minRating + 1));
    let docs: QueryDocumentSnapshot[] = [];
    const ranges = [[anchor, options.maxRating], [options.minRating, anchor - 1]] as const;
    let activeOperation: PuzzleSelectionMetrics['failedOperation'] = null;
    try {
      for (const [low, high] of ranges) {
        if (low > high || docs.length) continue;
        const base = this.db.collection('puzzles').where('rating', '>=', low).where('rating', '<=', high).orderBy('rating');
        const query = options.theme ? base.where('themes', 'array-contains', options.theme) : base;
        let cursor: QueryDocumentSnapshot | undefined;
        // Continue from the prior cursor only when all candidates in a page
        // are solved; this never rereads earlier pages in one request.
        for (;;) {
          let pageQuery = query;
          if (cursor) pageQuery = pageQuery.startAfter(cursor);
          activeOperation = 'candidate_query';
          metrics.queryPages++;
          const result = await pageQuery.limit(20).get();
          activeOperation = null;
          metrics.pagesScanned++;
          metrics.candidateDocumentsReturned += result.docs.length;
          // Firestore bills at least one read for an empty query.
          metrics.estimatedDocumentReads += Math.max(1, result.docs.length);
          if (!result.docs.length) break;
          const candidates = result.docs;
          if (options.userId) {
            const solvedCollection = this.db.collection('puzzleProgress').doc(options.userId).collection('solved');
            activeOperation = 'solved_lookup';
            metrics.solvedLookupBatches++;
            metrics.solvedCandidatesChecked += candidates.length;
            const solvedSnapshot = await solvedCollection
              .where(FieldPath.documentId(), 'in', candidates.map((doc) => doc.id))
              .get();
            activeOperation = null;
            metrics.solvedLookupDocuments += solvedSnapshot.docs.length;
            // Unlike one document get per candidate, an `in` query reads only
            // matching solved documents (with Firestore's one-read query minimum).
            metrics.estimatedDocumentReads += Math.max(1, solvedSnapshot.docs.length);
            const solved = new Set(solvedSnapshot.docs.map((snapshot) => snapshot.id));
            metrics.solvedCandidates += solved.size;
            docs = candidates.filter((doc) => !solved.has(doc.id));
          } else docs = candidates;
          if (docs.length) break;
          cursor = result.docs.at(-1);
        }
      }
      if (!docs.length) return null;
      return toPublicPuzzle(docs[Math.floor(Math.random() * docs.length)]!.data() as PuzzleRecord);
    } catch (error) {
      metrics.failedOperation = activeOperation;
      metrics.readEstimateComplete = false;
      throw error;
    } finally {
      metrics.durationMs = Date.now() - startedAt;
      try { options.onMetrics?.({ ...metrics }); } catch { /* telemetry must not affect puzzle requests */ }
    }
  }

  async daily(date = new Date().toISOString().slice(0, 10), userId?: string) {
    const rating = dailyPuzzleRatingAnchor(date);
    const assignmentRef = this.db.collection('dailyPuzzles').doc(date);
    let assignment = await assignmentRef.get();
    let puzzleId = assignment.exists ? assignment.data()?.puzzleId : undefined;
    if (typeof puzzleId !== 'string') {
      let result = await this.db.collection('puzzles').where('rating', '>=', rating).orderBy('rating').limit(1).get();
      if (result.empty) result = await this.db.collection('puzzles').orderBy('rating').limit(1).get();
      const candidate = result.docs[0];
      if (!candidate) return null;
      puzzleId = await this.db.runTransaction(async (transaction) => {
        const current = await transaction.get(assignmentRef);
        if (current.exists) return String(current.data()?.puzzleId ?? '');
        transaction.create(assignmentRef, { date, puzzleId: candidate.id, createdAt: FieldValue.serverTimestamp() });
        return candidate.id;
      });
    }
    if (typeof puzzleId !== 'string') return null;
    const puzzleSnap = await this.db.collection('puzzles').doc(puzzleId).get();
    if (!puzzleSnap.exists) return null;
    const puzzle = toPublicPuzzle(puzzleSnap.data() as PuzzleRecord);
    const dailyCompletion = userId
      ? await this.db.collection('puzzleProgress').doc(userId).collection('daily').doc(date).get()
      : null;
    let dailySolved = Boolean(dailyCompletion?.exists && dailyCompletion.data()?.puzzleId === puzzle.puzzleId);
    if (userId && !dailySolved) {
      const solvedRef = this.db.collection('puzzleProgress').doc(userId).collection('solved').doc(puzzle.puzzleId);
      const solved = await solvedRef.get();
      const solvedAt = solved.data()?.solvedAt as { toDate?: () => Date } | undefined;
      if (solvedAt?.toDate?.().toISOString().slice(0, 10) === date) {
        const userRef = this.db.collection('puzzleProgress').doc(userId);
        const dailyRef = userRef.collection('daily').doc(date);
        dailySolved = await this.db.runTransaction(async (transaction) => {
          const [completion, currentSolved, progress] = await Promise.all([
            transaction.get(dailyRef), transaction.get(solvedRef), transaction.get(userRef),
          ]);
          if (completion.exists) return completion.data()?.puzzleId === puzzle.puzzleId;
          const currentSolvedAt = currentSolved.data()?.solvedAt as { toDate?: () => Date } | undefined;
          if (currentSolvedAt?.toDate?.().toISOString().slice(0, 10) !== date) return false;
          transaction.create(dailyRef, { date, puzzleId: puzzle.puzzleId, completedAt: FieldValue.serverTimestamp() });
          transaction.set(userRef, { dailyPuzzlesCompleted: Number(progress.data()?.dailyPuzzlesCompleted ?? 0) + 1 }, { merge: true });
          return true;
        });
      }
    }
    return { ...puzzle, dailySolved };
  }

  async hint(uid: string, puzzleId: string, attemptId: string) {
    const puzzle = await this.getRecord(puzzleId);
    if (!puzzle) return null;
    const id = createHash('sha256').update(`${uid}\0${puzzleId}\0${attemptId}`).digest('hex');
    const attemptRef = this.db.collection('puzzleAttempts').doc(id);
    const userRef = this.db.collection('puzzleProgress').doc(uid);
    return this.db.runTransaction(async (tx) => {
      const [attemptSnap, progressSnap] = await Promise.all([tx.get(attemptRef), tx.get(userRef)]);
      const attemptData = attemptSnap.data() ?? {};
      const attemptedMoves = (attemptData.attemptedMoves as string[] | undefined) ?? [];
      if (attemptData.isSolved || attemptData.isAbandoned || attemptedMoves.some((move, index) => puzzle.solutionMoves[index] !== move)) return null;
      const hint = attemptedMoves.length
        ? puzzle.solutionMoves[attemptedMoves.length]
          ? `${puzzle.solutionMoves[attemptedMoves.length]!.slice(0, 2)} is the piece to move.`
          : null
        : `Look for a forcing move in: ${puzzle.themes.slice(0, 2).join(', ') || 'the position'}.`;
      if (!hint) return null;
      const progress = progressSnap.data() ?? {};
      if (!attemptSnap.exists) {
        const attempts = Number(progress.puzzlesAttempted ?? 0) + 1;
        tx.set(userRef, {
          puzzlesAttempted: attempts,
          accuracy: Number(progress.successfulAttempts ?? progress.puzzlesSolved ?? 0) / attempts,
        }, { merge: true });
      }
      tx.set(attemptRef, {
        userId: uid,
        puzzleId,
        attemptedMoves,
        isSolved: false,
        isAbandoned: false,
        mistakes: Number(attemptData.mistakes ?? 0),
        timeSpent: Number(attemptData.timeSpent ?? 0),
        hintCount: Number(attemptData.hintCount ?? 0) + 1,
        createdAt: attemptData.createdAt ?? FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      tx.set(userRef, { hintsUsed: FieldValue.increment(1), lastPlayedAt: FieldValue.serverTimestamp() }, { merge: true });
      return hint;
    });
  }

  async get(puzzleId: string): Promise<ReturnType<typeof toPublicPuzzle> | null> {
    const record = await this.getRecord(puzzleId);
    return record ? toPublicPuzzle(record) : null;
  }

  async getRecord(puzzleId: string): Promise<PuzzleRecord | null> {
    const snap = await this.db.collection('puzzles').doc(puzzleId).get();
    return snap.exists ? snap.data() as PuzzleRecord : null;
  }

  async attempt(uid: string, puzzleId: string, move: string, attemptId: string, requestId: string, timeSpent: number) {
    const ref = this.db.collection('puzzles').doc(puzzleId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const puzzle = snap.data() as PuzzleRecord;
    const userRef = this.db.collection('puzzleProgress').doc(uid);
    const solvedRef = userRef.collection('solved').doc(puzzleId);
    const attemptRef = this.db.collection('puzzleAttempts').doc(createHash('sha256').update(`${uid}\0${puzzleId}\0${attemptId}`).digest('hex'));
    const requestRef = attemptRef.collection('requests').doc(requestId);
    return this.db.runTransaction(async (tx) => {
      const [requestSnap, attemptSnap, progressSnap, solvedSnap] = await Promise.all([
        tx.get(requestRef), tx.get(attemptRef), tx.get(userRef), tx.get(solvedRef),
      ]);
      if (requestSnap.exists) return requestSnap.data()?.response;
      const attemptedMoves = (attemptSnap.data()?.attemptedMoves as string[] | undefined) ?? [];
      if (attemptSnap.data()?.isSolved || attemptSnap.data()?.isAbandoned) return { correct: false, opponentMove: null, solved: Boolean(attemptSnap.data()?.isSolved), attemptedMoves };
      const correct = puzzle.solutionMoves[attemptedMoves.length] === move;
      const nextMoves = correct ? [...attemptedMoves, move] : attemptedMoves;
      let opponentMove: string | null = null;
      if (correct && nextMoves.length < puzzle.solutionMoves.length) {
        opponentMove = puzzle.solutionMoves[nextMoves.length]!;
        nextMoves.push(opponentMove);
      }
      const solved = correct && nextMoves.length >= puzzle.solutionMoves.length;
      const p = progressSnap.data() ?? {};
      const isNewAttempt = !attemptSnap.exists;
      const firstSolve = solved && !solvedSnap.exists;
      const date = new Date().toISOString().slice(0, 10);
      const dailyAssignmentRef = this.db.collection('dailyPuzzles').doc(date);
      const dailyCompletionRef = userRef.collection('daily').doc(date);
      let isDaily = false;
      let dailyCompletionExists = false;
      if (solved) {
        const [dailyAssignment, dailyCompletion] = await Promise.all([tx.get(dailyAssignmentRef), tx.get(dailyCompletionRef)]);
        isDaily = dailyAssignment.data()?.puzzleId === puzzleId;
        dailyCompletionExists = dailyCompletion.exists;
      }
      const attempted = Number(p.puzzlesAttempted ?? 0) + (isNewAttempt ? 1 : 0);
      const solvedCount = Number(p.puzzlesSolved ?? 0) + (firstSolve ? 1 : 0);
      const successfulAttempts = Number(p.successfulAttempts ?? p.puzzlesSolved ?? 0) + (solved ? 1 : 0);
      const ratingBefore = Number(p.puzzleRating ?? 1500);
      const ratingAfter = ratingBefore + (firstSolve ? 8 : 0);
      const solvedAttempts = Number(p.solvedAttempts ?? 0) + (solved ? 1 : 0);
      const totalSolveTimeSeconds = Number(p.totalSolveTimeSeconds ?? 0) + (solved ? timeSpent : 0);
      const streak = firstSolve ? Number(p.currentStreak ?? 0) + 1 : !correct ? 0 : Number(p.currentStreak ?? 0);
      tx.set(userRef, {
        puzzleRating: ratingAfter,
        puzzlesSolved: solvedCount,
        puzzlesAttempted: attempted,
        puzzlesFailed: Number(p.puzzlesFailed ?? 0),
        successfulAttempts,
        solvedAttempts,
        totalSolveTimeSeconds,
        averageSolveTimeSeconds: solvedAttempts ? totalSolveTimeSeconds / solvedAttempts : 0,
        dailyPuzzlesCompleted: Number(p.dailyPuzzlesCompleted ?? 0) + (solved && isDaily && !dailyCompletionExists ? 1 : 0),
        accuracy: attempted ? successfulAttempts / attempted : 0,
        currentStreak: streak,
        bestStreak: Math.max(Number(p.bestStreak ?? 0), streak),
        lastPlayedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      if (firstSolve) tx.create(solvedRef, { puzzleId, solvedAt: FieldValue.serverTimestamp() });
      if (firstSolve) tx.create(userRef.collection('ratingHistory').doc(attemptRef.id), {
        puzzleId,
        ratingBefore,
        ratingAfter,
        createdAt: FieldValue.serverTimestamp(),
      });
      if (solved && isDaily && !dailyCompletionExists) tx.create(dailyCompletionRef, { date, puzzleId, completedAt: FieldValue.serverTimestamp() });
      const themes = [...new Set(puzzle.themes.filter((theme) => /^[\w-]{1,48}$/.test(theme)))];
      if (!correct) {
        for (const theme of themes) tx.set(userRef.collection('themes').doc(theme), { mistakes: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      if (solved) {
        for (const theme of themes) tx.set(userRef.collection('themes').doc(theme), {
          attempts: FieldValue.increment(1),
          solves: FieldValue.increment(1),
          mistakes: FieldValue.increment(0),
          totalSolveTimeSeconds: FieldValue.increment(timeSpent),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
      const response = { correct, opponentMove, solved, attemptedMoves: nextMoves };
      tx.set(attemptRef, { userId: uid, puzzleId, attemptedMoves: nextMoves, isSolved: solved, isAbandoned: false, mistakes: Number(attemptSnap.data()?.mistakes ?? 0) + (correct ? 0 : 1), timeSpent, hintCount: Number(attemptSnap.data()?.hintCount ?? 0), createdAt: attemptSnap.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(requestRef, { response, createdAt: FieldValue.serverTimestamp() });
      return response;
    });
  }

  async resetAttempt(uid: string, puzzleId: string, attemptId: string) {
    const puzzle = await this.getRecord(puzzleId);
    if (!puzzle) return false;
    const id = createHash('sha256').update(`${uid}\0${puzzleId}\0${attemptId}`).digest('hex');
    const attemptRef = this.db.collection('puzzleAttempts').doc(id);
    const userRef = this.db.collection('puzzleProgress').doc(uid);
    return this.db.runTransaction(async (tx) => {
      const [attemptSnap, progressSnap] = await Promise.all([tx.get(attemptRef), tx.get(userRef)]);
      const attempt = attemptSnap.data();
      if (!attemptSnap.exists) {
        // This tombstone also wins races with an in-flight move submission.
        // The attempt ID is UID-scoped, so it cannot block another user.
        tx.create(attemptRef, { puzzleId, isAbandoned: true, resetPlaceholder: true, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return true;
      }
      if (attempt?.userId !== uid || attempt?.puzzleId !== puzzleId || attempt?.isSolved || attempt?.isAbandoned) return false;
      const progress = progressSnap.data() ?? {};
      const puzzlesFailed = Number(progress.puzzlesFailed ?? 0) + 1;
      tx.update(attemptRef, { isAbandoned: true, updatedAt: FieldValue.serverTimestamp() });
      tx.set(userRef, { puzzlesFailed, currentStreak: 0, lastPlayedAt: FieldValue.serverTimestamp() }, { merge: true });
      const themes = [...new Set(puzzle.themes.filter((theme) => /^[\w-]{1,48}$/.test(theme)))];
      for (const theme of themes) tx.set(userRef.collection('themes').doc(theme), { attempts: FieldValue.increment(1), failures: FieldValue.increment(1), mistakes: FieldValue.increment(0), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return true;
    });
  }

  async progress(uid: string) {
    const userRef = this.db.collection('puzzleProgress').doc(uid);
    const [snap, ratings, themes] = await Promise.all([
      userRef.get(),
      userRef.collection('ratingHistory').orderBy('createdAt', 'desc').limit(4).get(),
      userRef.collection('themes').orderBy('mistakes', 'desc').limit(4).get(),
    ]);
    logPuzzleReadMetric(
      'progress',
      3,
      (snap.exists ? 1 : 0) + ratings.docs.length + themes.docs.length,
      1 + Math.max(1, ratings.docs.length) + Math.max(1, themes.docs.length),
    );
    return {
      puzzleRating: 1500,
      puzzlesSolved: 0,
      puzzlesAttempted: 0,
      puzzlesFailed: 0,
      successfulAttempts: 0,
      accuracy: 0,
      averageSolveTimeSeconds: 0,
      hintsUsed: 0,
      dailyPuzzlesCompleted: 0,
      currentStreak: 0,
      bestStreak: 0,
      ...(snap.data() ?? {}),
      ratingHistory: ratings.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
      themeStats: themes.docs.map((doc) => ({ theme: doc.id, ...doc.data() })),
      lastPlayedAt: snap.data()?.lastPlayedAt ?? null,
    };
  }

  async puzzleRating(uid: string): Promise<number> {
    const snapshot = await this.db.collection('puzzleProgress').doc(uid).get();
    const rating = snapshot.data()?.puzzleRating;
    logPuzzleReadMetric('rating_lookup', 1, snapshot.exists ? 1 : 0, 1);
    return typeof rating === 'number' && Number.isFinite(rating) ? rating : 1500;
  }

  async history(uid: string, limit: number, cursor?: string) {
    let query = this.db.collection('puzzleAttempts').where('userId', '==', uid).orderBy('updatedAt', 'desc').limit(limit + 1);
    if (cursor) {
      const snap = await this.db.collection('puzzleAttempts').doc(cursor).get();
      if (!snap.exists || snap.data()?.userId !== uid) throw new Error('Invalid cursor.');
      query = query.startAfter(snap);
    }
    const result = await query.get();
    logPuzzleReadMetric(
      'history',
      cursor ? 2 : 1,
      result.docs.length,
      (cursor ? 1 : 0) + Math.max(1, result.docs.length),
    );
    const docs = result.docs.slice(0, limit);
    return { attempts: docs.map((doc) => ({ id: doc.id, ...doc.data() })), nextCursor: result.docs.length > limit ? docs.at(-1)?.id ?? null : null };
  }
}
