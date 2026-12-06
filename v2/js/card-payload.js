// Pure scorecard payload helpers. The league engine (not in this repo)
// ignores the gross and net we send when hole scores are present: it adds
// up every non-null hole, subtracts the full handicap, and auto-approves a
// league card. A blank hole therefore posts a net that is too low, and a
// nine with no scores at all posts gross 0 and a negative net. This module
// refuses both. It does not talk to the network.

export function isBlankScore(value) {
  return value == null || value === '';
}

export function scoresForPlayer(scoreMap, name, holeCount) {
  const raw = scoreMap && Object.prototype.hasOwnProperty.call(scoreMap, name)
    ? scoreMap[name]
    : null;
  const src = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < holeCount; i++) out.push(isBlankScore(src[i]) ? null : src[i]);
  return out;
}

export function summarizeScores(scores, hcp) {
  const list = scores || [];
  let played = 0;
  let gross = 0;
  for (const value of list) {
    if (isBlankScore(value)) continue;
    played++;
    gross += Number(value);
  }
  if (!played) {
    return { empty: true, complete: false, missing: list.length, gross: null, net: null };
  }
  const missing = list.length - played;
  if (missing) {
    return { empty: false, complete: false, missing, gross: null, net: null };
  }
  const handicap = +hcp || 0;
  return { empty: false, complete: true, missing: 0, gross, net: gross - handicap };
}

function nineName(side) {
  if (side === 'back') return 'back nine';
  if (side === '18') return '18 holes';
  return 'front nine';
}

export function buildSegmentEntries({ side, holes, players, scoreMap, purposes, fallbackTargetWeek }) {
  const entries = [];
  const skipped = [];
  const blocked = [];
  for (const player of players || []) {
    const scores = scoresForPlayer(scoreMap, player.name, (holes || []).length);
    const summary = summarizeScores(scores, player.hcp);
    if (summary.empty) {
      skipped.push({ name: player.name, side });
      continue;
    }
    const saved = purposes && purposes[player.name];
    const pp = saved || {
      purpose: player.purpose || 'league_night',
      targetDate: player.targetDate || null,
      targetWeek: player.targetWeek
    };
    const purpose = pp.purpose || 'league_night';
    if (!summary.complete) {
      blocked.push({ name: player.name, side, missing: summary.missing });
      continue;
    }
    const byHole = {};
    holes.forEach((hole, i) => { byHole[hole] = scores[i]; });
    entries.push({
      name: player.name,
      team: player.team,
      hcp: player.hcp,
      purpose,
      targetDate: pp.targetDate || null,
      targetWeek: purpose === 'play_ahead' ? (pp.targetWeek || fallbackTargetWeek || null) : null,
      side,
      gross: summary.gross,
      net: summary.net,
      scores: byHole
    });
  }
  return { side, entries, skipped, blocked };
}

function uniqueNames(parts, key) {
  const names = [];
  const seen = new Set();
  for (const part of parts || []) {
    for (const row of part[key] || []) {
      if (seen.has(row.name)) continue;
      seen.add(row.name);
      names.push(row.name);
    }
  }
  return names;
}

export function submitBlockReason(parts) {
  const blocked = uniqueNames(parts, 'blocked');
  const entryCount = (parts || []).reduce((n, part) => n + ((part.entries && part.entries.length) || 0), 0);
  if (!entryCount && !blocked.length) {
    return 'Enter a score for every hole before submitting. A blank hole is not a zero.';
  }
  if (!blocked.length) return '';
  const list = blocked.join(', ');
  const verb = blocked.length === 1 ? 'has' : 'have';
  return list + ' ' + verb + ' a blank hole. A blank is not a zero, and it would post a net that is too low. Fill every hole on that nine. A nine with no scores at all is left off the card.';
}

export function skippedNote(parts) {
  const entryCount = (parts || []).reduce((n, part) => n + ((part.entries && part.entries.length) || 0), 0);
  if (!entryCount) return '';
  const bits = [];
  for (const part of parts || []) {
    const names = (part.skipped || []).map(row => row.name);
    if (!names.length) continue;
    const verb = names.length === 1 ? 'has' : 'have';
    const who = names.join(', ');
    bits.push(part.side === '18'
      ? who + ' ' + verb + ' no scores, so that card is not sent'
      : who + ' ' + verb + ' no scores on the ' + nineName(part.side) + ', so that nine is not sent');
  }
  return bits.length ? bits.join('. ') + '.' : '';
}

export function cardFingerprint(payload) {
  return JSON.stringify({
    week: payload.week ?? null,
    cardType: payload.cardType || 'league_night',
    segments: (payload.segments || []).map(seg => ({
      side: seg.side,
      entries: (seg.entries || []).map(entry => ({
        name: entry.name,
        team: entry.team,
        hcp: entry.hcp,
        purpose: entry.purpose,
        targetDate: entry.targetDate ?? null,
        targetWeek: entry.targetWeek ?? null,
        side: entry.side,
        gross: entry.gross,
        net: entry.net,
        scores: entry.scores
      }))
    }))
  });
}

export function makeCardId(rand) {
  const id = rand || ((globalThis.crypto && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2));
  return 'wgl-' + id;
}

// previous is { cardId, fp } from the in-progress round. The same card keeps
// one id across retries. A changed score is a different card.
export function assembleSubmission(parts, meta, previous, rand) {
  const reason = submitBlockReason(parts);
  const note = skippedNote(parts);
  if (reason) return { ok: false, reason, note, payload: null, cardId: '', fp: '' };
  const segments = (parts || [])
    .filter(part => part.entries && part.entries.length)
    .map(part => ({ side: part.side, entries: part.entries }));
  const draft = {
    week: meta.week,
    date: meta.date,
    cardType: meta.cardType || 'league_night',
    segments
  };
  const fp = cardFingerprint(draft);
  const cardId = previous && previous.fp === fp && previous.cardId
    ? previous.cardId
    : makeCardId(rand);
  return {
    ok: true,
    reason: '',
    note,
    fp,
    cardId,
    payload: { ...draft, cardId }
  };
}
