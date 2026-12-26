// The sorting game's rules: rounds over a list of items, ten points per right answer, and how the
// daily challenge, practice and the level test choose their items. Pure functions.
import { BANK } from './items.js';

export const ITEMS = BANK;
export const DAILY_SIZE = 5;
export const PRACTICE_SIZE = 10;
export const BASELINE_SIZE = 10;

export const initialState = (items = ITEMS) => ({ round: 0, score: 0, right: 0, items });
export const isOver = (state) => state.round >= state.items.length;

export function answer(state, binId) {
  if (isOver(state)) return { state, correct: false, points: 0, rightBin: null, item: null };
  const current = state.items[state.round];
  const correct = binId === current.bin;
  const points = correct ? 10 : 0;
  return {
    state: { ...state, round: state.round + 1, score: state.score + points, right: state.right + (correct ? 1 : 0) },
    correct,
    points,
    rightBin: current.bin,
    item: current,
  };
}

// Today's date in Amman (YYYY-MM-DD): the daily challenge changes at midnight there, not in UTC.
export function ammanDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Amman', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// A small deterministic generator seeded from a string (the same date gives the same challenge).
function seeded(text) {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h >>>= 0) % 100000) / 100000; };
}

function shuffle(list, rnd) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// The same five items for everyone on an Amman date; up to two of the week's campaign items are included.
export function dailyItems(dateStr, bank = BANK, focusIds = [], n = DAILY_SIZE) {
  const rnd = seeded(`daily-${dateStr}`);
  const focus = shuffle(bank.filter((i) => focusIds.includes(i.id)), rnd).slice(0, 2);
  const rest = shuffle(bank.filter((i) => !focus.includes(i)), rnd).slice(0, Math.max(0, n - focus.length));
  return shuffle([...focus, ...rest], rnd);
}

// Practice: the items the player missed before come first, then the others in random order.
export function practiceItems(bank = BANK, missedIds = [], rnd = Math.random, n = PRACTICE_SIZE) {
  const missed = missedIds.map((id) => bank.find((i) => i.id === id)).filter(Boolean);
  const rest = shuffle(bank.filter((i) => !missed.includes(i)), rnd);
  return [...missed, ...rest].slice(0, Math.min(n, bank.length));
}

// The level test and its re-test use the same fixed items, so the two scores compare.
export function baselineItems(bank = BANK, n = BASELINE_SIZE) {
  return bank.slice(0, n);
}
