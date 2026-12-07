// Hiland Golf Course, white tees. Yardages match the live app's on-course card.
// Stroke indexes are the published white-tee handicap column (1 = hardest).
export const HOLES = {
  1:  { par: 4, yds: 272, si: 17 },
  2:  { par: 4, yds: 295, si: 16 },
  3:  { par: 3, yds: 180, si: 12 },
  4:  { par: 4, yds: 425, si: 5 },
  5:  { par: 4, yds: 415, si: 2 },
  6:  { par: 4, yds: 375, si: 10 },
  7:  { par: 5, yds: 531, si: 7 },
  8:  { par: 4, yds: 275, si: 18 },
  9:  { par: 3, yds: 225, si: 4 },
  10: { par: 5, yds: 501, si: 14 },
  11: { par: 4, yds: 370, si: 6 },
  12: { par: 4, yds: 364, si: 8 },
  13: { par: 4, yds: 344, si: 11 },
  14: { par: 4, yds: 416, si: 3 },
  15: { par: 3, yds: 230, si: 9 },
  16: { par: 4, yds: 285, si: 15 },
  17: { par: 3, yds: 142, si: 13 },
  18: { par: 4, yds: 446, si: 1 }
};

export const FRONT = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const BACK = [10, 11, 12, 13, 14, 15, 16, 17, 18];
export const ALL = [...FRONT, ...BACK];

function oppositeSide(side) {
  return side === 'back' ? 'front' : 'back';
}

// Paper rotation: odd weeks are the back nine, even weeks the front.
// settings.sideRotation can change that without editing this rule:
//   shifts: [5] flips week 5 and every later week (a rainout that moves the rotation)
//   shifts: [5, 12] flips again from week 12, so the later stretch is back to normal
//   overrides: { "7": "front" } flips only that week and wins over the shifts
// A calendar row may also set side to "front" or "back" for that week only.
export function sideForWeek(week, rotation, calendar) {
  const n = +week;
  if (!n) return 'back';
  let side = (n % 2 === 1) ? 'back' : 'front';
  const book = rotation || {};
  const shifts = Array.isArray(book.shifts) ? book.shifts : [];
  let flips = 0;
  for (const start of shifts) {
    if (n >= +start) flips++;
  }
  if (flips % 2 === 1) side = oppositeSide(side);
  const overrides = book.overrides || {};
  const named = overrides[n] != null ? overrides[n] : overrides[String(n)];
  if (named === 'front' || named === 'back') return named;
  const row = (calendar || []).find(c => c && +c.week === n && (c.side === 'front' || c.side === 'back'));
  if (row) return row.side;
  return side;
}

export function leagueSide(league, week) {
  const settings = league && league.settings;
  return sideForWeek(week, settings && settings.sideRotation, league && league.calendar);
}

export function holesFor(side) {
  if (side === 'back') return BACK;
  if (side === '18') return ALL;
  return FRONT;
}

export function parsFor(side) {
  return holesFor(side).map(n => HOLES[n].par);
}

export function resumeSummary(session) {
  if (!session || !(session.players || []).length) return null;
  const holes = holesFor(session.side);
  const idx = Math.min(Math.max(+session.hole || 0, 0), Math.max(holes.length - 1, 0));
  return {
    names: session.players.map(p => String(p.name || '').trim().split(/\s+/)[0]).filter(Boolean).join(', '),
    side: session.eighteen ? '18 holes' : sideLabel(session.side),
    hole: holes[idx]
  };
}

export function sideLabel(side) {
  if (side === 'back') return 'Back 9';
  if (side === '18') return '18 holes';
  return 'Front 9';
}

export function sideRange(side) {
  if (side === 'back') return 'Holes 10–18';
  if (side === '18') return 'Holes 1–18';
  return 'Holes 1–9';
}

export function nineTitle(side) {
  if (side === 'back') return 'Back nine';
  if (side === '18') return '18 holes';
  return 'Front nine';
}

// Scorecard mark for a gross score against par. The same class is used on the
// score buttons and the review dots.
//   eagle   <= -2   two circles
//   birdie  == -1   one circle
//   (none)  ==  0   plain, no shape
//   bogey   == +1   one square
//   dbl     >= +2   two squares (double bogey or worse)
export function scoreShape(score, par) {
  if (score == null || score === '' || par == null || par === '') return '';
  const delta = Number(score) - Number(par);
  if (!Number.isFinite(delta)) return '';
  if (delta <= -2) return 'eagle';
  if (delta === -1) return 'birdie';
  if (delta === 1) return 'bogey';
  if (delta >= 2) return 'dbl';
  return '';
}

// Review-dot class. Same shapes as scoreShape, plus plain par and a blank hole.
export function scoreDotClass(score, par) {
  if (score == null || score === '') return 'miss';
  return scoreShape(score, par) || 'par';
}

export function runningTotal(count, holeCount, gross, hcp) {
  if (!count) return '';
  if (count === holeCount) return gross + ' net ' + (gross - (+hcp || 0));
  return 'thru ' + count + ' · ' + gross;
}

// One-tap range: eagle (par−2, floored at 1) through double par.
export function scoreRange(par) {
  const lo = Math.max(1, par - 2);
  const hi = par * 2;
  const out = [];
  for (let s = lo; s <= hi; s++) out.push(s);
  return out;
}
