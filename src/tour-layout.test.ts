import { expect, test } from 'bun:test';
import { placeTour } from './tour-layout';

const card = { width: 350, height: 220 };

test('places the tour beside a visible desktop panel without scrolling', () => {
  const placement = placeTour({ width: 1200, height: 800 }, card,
    { top: 120, right: 320, bottom: 520, left: 20 }, 0, 400);

  expect(placement).toEqual({ left: 336, top: 210, scrollBy: 0 });
});

test('scrolls back to an earlier panel and leaves room below for the card', () => {
  const placement = placeTour({ width: 390, height: 750 }, card,
    { top: -420, right: 374, bottom: -180, left: 16 }, 570, 900);

  expect(placement).toEqual({ left: 20, top: 272, scrollBy: -436 });
});

test('keeps the terminal visible with the card above it at the end of the page', () => {
  const placement = placeTour({ width: 390, height: 640 }, card,
    { top: 396, right: 374, bottom: 620, left: 16 }, 900, 900);

  expect(placement).toEqual({ left: 20, top: 160, scrollBy: 0 });
});

test('keeps the top of a tall panel visible on a short screen', () => {
  const placement = placeTour({ width: 390, height: 400 }, card,
    { top: 200, right: 374, bottom: 600, left: 16 }, 0, 900);

  expect(placement).toEqual({ left: 20, top: 164, scrollBy: 184 });
});
