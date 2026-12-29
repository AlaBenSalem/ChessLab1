import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GameOverOverlay } from './GameOverOverlay';

const base = {
  open: true,
  title: 'You Won!',
  reason: 'By Checkmate',
  moveCount: 24,
  duration: '4:12',
  showRematch: true,
  onClose: vi.fn(),
  onReview: vi.fn(),
  onNewGame: vi.fn(),
  onRematch: vi.fn(),
  onRetrySave: vi.fn(),
};

function markup(props: Partial<React.ComponentProps<typeof GameOverOverlay>> = {}) {
  return renderToStaticMarkup(createElement(GameOverOverlay, { ...base, ...props }));
}

describe('GameOverOverlay', () => {
  it('renders the result and available actions accessibly', () => {
    const html = markup();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('You Won!');
    expect(html).toContain('By Checkmate');
    expect(html).toContain('Review Game');
    expect(html).toContain('New Game');
    expect(html).toContain('Rematch');
    expect(html).toContain('sm:p-7');
  });

  it('bounds tall result content to the viewport and makes it scrollable', () => {
    const html = markup();
    expect(html).toContain('max-h-[calc(100dvh-1.5rem)]');
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('overscroll-contain');
  });

  it('omits ELO for casual and guest games and hides unsupported rematches', () => {
    const html = markup({ showRematch: false });
    expect(html).not.toContain('Computer ELO');
    expect(html).not.toContain('Rematch');
  });

  it('uses the authoritative rating snapshot and displays provisional status', () => {
    const snapshot = {
      rated: true,
      ratingType: 'computer',
      playerRatingBefore: 1200,
      playerRatingAfter: 1224,
      ratingChange: 24,
      opponentRating: 1200,
      ratingSystemVersion: 'chesslab-elo-v1',
      opponentProfileId: 'medium',
      engineConfigVersion: 'stockfish-config-v1',
      provisional: true,
    } as const;
    const html = markup({ ratingSnapshot: snapshot });
    expect(html).toContain('Computer ELO');
    expect(html).toContain('1200');
    expect(html).toContain('1224');
    expect(html).toContain('+24');
    expect(html).toContain('Provisional rating');
    const lossHtml = markup({ ratingSnapshot: { ...snapshot, playerRatingAfter: 1182, ratingChange: -18 } });
    expect(lossHtml).toContain('1182');
    expect(lossHtml).toContain('-18');
  });

  it('shows pending and failed save states without fabricating rating values', () => {
    const pending = markup({ ratingPending: true });
    expect(pending).toContain('confirming Computer ELO');
    expect(pending).not.toContain('1200');
    const failed = markup({ ratingError: 'Game save failed.' });
    expect(failed).toContain('Game save failed.');
    expect(failed).toContain('Retry save');
    expect(failed).not.toContain('Computer ELO');
  });

  it('updates Brilliant, Best, and Blunder counters from completed quick analysis', () => {
    const html = markup({
      quickStatus: 'complete',
      quickStage: 'quick',
      quickPartial: true,
      analyzedPlies: 18,
      totalPlies: 42,
      stats: { brilliant: 1, best: 7, blunder: 2, whiteAccuracy: 81.4, blackAccuracy: 72.2 },
    });
    expect(html).toContain('Quick Analysis');
    expect(html).toContain('18/42 moves sampled');
    expect(html).toContain('Brilliant');
    expect(html).toContain('Best');
    expect(html).toContain('Blunder');
    expect(html).toContain('81.4%');
  });

  it('offers retry when quick analysis is unavailable', () => {
    const html = markup({ quickStatus: 'unavailable', quickError: 'Stockfish did not start.' });
    expect(html).toContain('Stockfish did not start.');
    expect(html).toContain('Retry quick analysis');
  });
});
