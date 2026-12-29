import { describe, expect, it } from 'vitest';
import { getAccountMenuPosition } from './accountMenuPosition';

const viewports = [
  [320, 640], [375, 667], [390, 844], [430, 932],
  [768, 1024], [1024, 768], [1280, 720], [1440, 900], [1920, 1080],
] as const;

describe('account popover viewport placement', () => {
  it.each(viewports)('keeps the menu within %i by %i viewport bounds', (width, height) => {
    const position = getAccountMenuPosition(
      { top: 16, bottom: 60, left: 8, right: 52 },
      { width, height },
      { width: 256, height: 300 },
    );
    const fittedWidth = Math.min(256, width - 16);
    const fittedHeight = Math.min(300, height - 16);

    expect(position.left).toBeGreaterThanOrEqual(8);
    expect(position.top).toBeGreaterThanOrEqual(8);
    expect(position.left + fittedWidth).toBeLessThanOrEqual(width - 8);
    expect(position.top + fittedHeight).toBeLessThanOrEqual(height - 8);
  });

  it('reanchors below the compact horizontal rail and clamps in short landscape windows', () => {
    const position = getAccountMenuPosition(
      { top: 4, bottom: 48, left: 280, right: 324 },
      { width: 390, height: 320 },
      { width: 256, height: 360 },
    );
    expect(position).toEqual({ top: 8, left: 126 });
  });
});
