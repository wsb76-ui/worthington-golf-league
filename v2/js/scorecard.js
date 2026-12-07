import { SCORE_EMAIL, TZ } from './config.js';
import { HOLES, holesFor, parsFor, resumeSummary, runningTotal, scoreDotClass, scoreRange, scoreShape, sideLabel, sideRange } from './course.js';
import { esc, html, raw, shortName, todayISO } from './format.js';
import { calendarOf, cardWeek, defaultCardSide, defaultSideWeek, isLeagueNight, nearestLeagueDates } from './home.js';
import { bindLive, renderBestStrip } from './live.js';
import { commit, go, readFavs, readHistory, rememberRound, roundFromSession, saveFav, saveSession, state } from './state.js';
import { submitScorecard } from './api.js';
import { bindPlayerCode, playerPanelHtml, readPlayerCode, withPlayerCode } from './passcode.js';
import { assembleSubmission, buildSegmentEntries, scoresForPlayer, skippedNote, submitBlockReason, summarizeScores } from './card-payload.js';
import { svg } from './ui.js';
import { attachStrip, gpsStripHtml, noteHole } from './gps.js';

let addOpen = false;
let addQuery = '';

function sess() { return state.session; }

function roster() {
  return (state.league && state.league.players) || {};
}

function persist() { saveSession(); }

export function renderScore() {
  if (state.submitNote) return renderSubmitted();
  if (!sess().players.length || state.scoreMode === 'setup') return renderSetup();
  if (state.scoreMode === 'review') return renderReview();
  return renderHole();
}

export function bindScore(root) {
  bindLive(root);
  root.querySelectorAll('[data-action=home]').forEach(b => b.addEventListener('click', () => go('home')));
  root.querySelectorAll('[data-action=review]').forEach(b => b.addEventListener('click', openReview));
  root.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => nav(+b.dataset.nav)));
  root.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => pick(+b.dataset.pi, +b.dataset.score)));
  root.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => setSide(b.dataset.side)));
  root.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => removePlayer(+b.dataset.remove)));
  const start = root.querySelector('[data-action=start-round]');
  if (start) start.addEventListener('click', startRound);
  const fav = root.querySelector('[data-action=save-fav]');
  if (fav) fav.addEventListener('click', () => {
    commit({ sheet: 'savefav' });
  });
  const clearRound = () => {
    sess().players = [];
    sess().scores = {};
    sess().hole = 0;
    sess().started = false;
    sess().completedSegments = [];
    sess().eighteen = false;
    sess().sideChosen = false;
    sess().cardId = '';
    sess().cardFp = '';
    persist();
    commit({ scoreMode: 'setup' });
  };
  const clear = root.querySelector('[data-action=clear]');
  if (clear) clear.addEventListener('click', clearRound);
  const discard = root.querySelector('[data-action=discard]');
  if (discard) discard.addEventListener('click', clearRound);
  const resume = root.querySelector('[data-action=resume]');
  if (resume) resume.addEventListener('click', () => {
    sess().started = true;
    state.scoreMode = 'hole';
    persist();
    commit();
  });
  root.querySelectorAll('[data-fav]').forEach(b => b.addEventListener('click', () => loadFav(+b.dataset.fav)));
  root.querySelectorAll('[data-recent]').forEach(b => b.addEventListener('click', () => loadRecent(+b.dataset.recent)));
  const search = root.querySelector('#setup-search');
  if (search) search.addEventListener('input', () => {
    const box = root.querySelector('#setup-results');
    if (box) box.innerHTML = searchResults(search.value);
    bindAdds(root);
  });
  const addBtn = root.querySelector('[data-action=add-toggle]');
  if (addBtn) addBtn.addEventListener('click', () => {
    addOpen = !addOpen;
    addQuery = '';
    commit();
  });
  const addSearch = root.querySelector('#add-search');
  if (addSearch) {
    addSearch.addEventListener('input', () => {
      addQuery = addSearch.value;
      const box = root.querySelector('#add-results');
      if (box) {
        box.innerHTML = searchResults(addQuery);
        bindAdds(root);
      }
    });
    addSearch.focus();
  }
  const back = root.querySelector('[data-action=back-hole]');
  if (back) back.addEventListener('click', () => commit({ scoreMode: 'hole' }));
  const submit = root.querySelector('[data-action=submit]');
  if (submit) submit.addEventListener('click', () => submitCard(root));
  const email = root.querySelector('[data-action=email-card]');
  if (email) email.addEventListener('click', () => emailCard());
  root.querySelectorAll('[data-purpose]').forEach(b => b.addEventListener('click', () => {
    const p = sess().players[+b.dataset.pi];
    if (!p) return;
    p.purpose = b.dataset.purpose;
    if (p.purpose !== 'league_night') p.targetDate = null;
    persist();
    commit();
  }));
  const gpsBtn = root.querySelector('[data-action=gps]');
  if (gpsBtn) gpsBtn.addEventListener('click', () => go('gps'));
  if (state.scoreMode === 'hole') attachStrip(root);
  const done = root.querySelector('[data-action=done]');
  if (done) done.addEventListener('click', () => {
    state.submitNote = '';
    commit({ scoreMode: 'setup' });
    go('home');
  });
  bindAdds(root);
  bindPlayerCode(root);
}

function bindAdds(root) {
  root.querySelectorAll('[data-add-name]').forEach(b => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', () => addPlayer(b.dataset.addName));
  });
}

function searchResults(q) {
  const query = String(q || '').trim().toLowerCase();
  if (!query) return '';
  const taken = new Set(sess().players.map(p => p.name));
  // A player with no phone cannot sign in. They still belong on a card
  // that someone else in the group submits.
  const hits = Object.entries(roster())
    .filter(([name]) => !taken.has(name) && name.toLowerCase().includes(query))
    .slice(0, 8);
  if (!hits.length) return '<div class="empty">No matching player</div>';
  return hits.map(([name, info]) => html`
    <button class="search-hit" type="button" data-add-name="${name}">
      <span>${name}</span><span class="t-small">T${info.team} · HCP ${info.hcp}</span>
    </button>`).join('');
}

function addPlayer(name, fallback) {
  const info = roster()[name] || fallback;
  if (!info || !name || sess().players.some(p => p.name === name)) return;
  const n = holesFor(sess().side).length;
  sess().players.push({
    name,
    team: info.team,
    hcp: +info.hcp || 0,
    purpose: sess().cardType || 'league_night',
    targetDate: sess().targetDate || null
  });
  sess().scores[name] = Array(n).fill(null);
  addQuery = '';
  addOpen = false;
  persist();
  commit();
}

function removePlayer(i) {
  const p = sess().players[i];
  if (!p) return;
  sess().players.splice(i, 1);
  delete sess().scores[p.name];
  persist();
  commit();
}

function setSide(side) {
  if (sess().started && hasAnyScore()) return;
  // 18 holes is front, then the back, with this same group. It is chosen here,
  // not added after the round has started.
  sess().sideChosen = true;
  sess().eighteen = side === '18';
  sess().side = side === '18' ? 'front' : side;
  sess().completedSegments = [];
  const n = holesFor(sess().side).length;
  for (const p of sess().players) {
    const prev = sess().scores[p.name] || [];
    const next = Array(n).fill(null);
    for (let i = 0; i < Math.min(prev.length, n); i++) next[i] = prev[i];
    sess().scores[p.name] = next;
  }
  sess().hole = 0;
  persist();
  commit();
}

function hasAnyScore() {
  return sess().players.some(p => (sess().scores[p.name] || []).some(v => v != null));
}

function startRound() {
  if (!sess().players.length) {
    const err = document.getElementById('setup-err');
    if (err) err.hidden = false;
    return;
  }
  sess().started = true;
  sess().hole = 0;
  state.scoreMode = 'hole';
  persist();
  commit();
}

function loadGroup(side, names) {
  sess().sideChosen = true;
  sess().eighteen = side === '18';
  sess().side = side === '18' ? 'front' : (side || 'back');
  sess().players = [];
  sess().scores = {};
  sess().started = false;
  sess().hole = 0;
  sess().completedSegments = [];
  for (const name of names || []) addPlayer(name, { team: '', hcp: 0 });
  addOpen = false;
  persist();
  commit({ scoreMode: 'setup' });
}

function loadFav(i) {
  const fav = readFavs()[i];
  if (!fav) return;
  loadGroup(fav.side, fav.players);
}

function loadRecent(i) {
  const round = readHistory()[i];
  if (!round) return;
  loadGroup(round.side, round.players);
}

function historyDate() {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric'
  }).format(new Date());
}

function pick(pi, score) {
  const p = sess().players[pi];
  if (!p) return;
  const hi = sess().hole;
  const row = sess().scores[p.name];
  row[hi] = row[hi] === score ? null : score;
  persist();
  commit();
}

function frontNineComplete() {
  const holes = holesFor('front');
  return sess().players.length > 0 && sess().players.every(p => {
    const row = sess().scores[p.name] || [];
    return holes.every((_, i) => row[i] != null && row[i] !== '');
  });
}

function rollToBackNine() {
  if (!sess().eighteen || sess().side !== 'front' || sess().completedSegments.length) return false;
  if (!frontNineComplete()) return false;
  const purposes = {};
  for (const p of sess().players) {
    purposes[p.name] = {
      purpose: p.purpose || sess().cardType || 'league_night',
      targetDate: p.targetDate || sess().targetDate || null,
      targetWeek: p.targetWeek || null
    };
  }
  sess().completedSegments.push({
    side: 'front',
    scores: JSON.parse(JSON.stringify(sess().scores)),
    purposes
  });
  sess().side = 'back';
  sess().hole = 0;
  const n = holesFor('back').length;
  for (const p of sess().players) sess().scores[p.name] = Array(n).fill(null);
  persist();
  commit({ scoreMode: 'hole', sheet: null });
  return true;
}

function nav(dir) {
  const holes = holesFor(sess().side);
  const next = sess().hole + dir;
  if (next < 0) return;
  if (next >= holes.length) {
    if (rollToBackNine()) return;
    openReview();
    return;
  }
  sess().hole = next;
  persist();
  commit();
}

function openReview() {
  if (rollToBackNine()) return;
  state.cardTypeStep = 1;
  commit({ sheet: 'cardtype' });
}

function thru(name) {
  const holes = holesFor(sess().side);
  const pars = parsFor(sess().side);
  const scores = sess().scores[name] || [];
  let gross = 0;
  let par = 0;
  let last = null;
  let n = 0;
  scores.forEach((s, i) => {
    if (s == null) return;
    gross += s;
    par += pars[i];
    last = holes[i];
    n++;
  });
  return { n, last, toPar: n ? gross - par : null, gross };
}

function renderHole() {
  const holes = holesFor(sess().side);
  const pars = parsFor(sess().side);
  const hi = Math.min(sess().hole, holes.length - 1);
  sess().hole = hi;
  const hole = holes[hi];
  noteHole(hole);
  const par = pars[hi];
  const info = HOLES[hole];
  const range = scoreRange(par);
  const night = isLeagueNight(state.league) || state.previewLive;
  const showLive = night && state.live && state.scoreMode === 'hole';
  const names = sess().players.map(p => p.name);
  const cards = sess().players.map((p, pi) => {
    const val = (sess().scores[p.name] || [])[hi];
    const t = thru(p.name);
    const btns = range.map(s => {
        const shape = scoreShape(s, par);
        const isPar = s === par;
        const sel = val === s;
        const cls = ['b', shape, isPar ? 'par' : '', sel ? 'sel' : ''].filter(Boolean).join(' ');
        // The button stays a rounded tap target. The mark is a fixed square
        // or circle drawn around the number, so par stays unmarked.
        const body = shape
          ? raw(`<span class="mk${s >= 10 ? ' two' : ''}"><span class="n">${s}</span></span>`)
          : raw(`${s}${isPar ? '<small>PAR</small>' : ''}`);
        return html`<button class="${raw(cls)}" type="button" data-pick data-pi="${pi}" data-score="${s}">${body}</button>`;
      }).join('');
      const total = runningTotal(t.n, holes.length, t.gross, p.hcp);
    return html`
      <div class="pcard ${val != null ? 'done-p' : ''}">
        <div class="pline">
          <div><span class="who">${shortName(p.name, names)}</span><span class="t-small hcp">HCP ${p.hcp}</span></div>
          <div>${total
            ? raw(`<span class="vs num">${total}</span>`)
            : raw('<span class="vs num faint">—</span>')}</div>
        </div>
        <div class="btns">${raw(btns)}</div>
      </div>`;
  }).join('');
  const prog = holes.map((_, i) => `<div class="${i < hi ? 'done' : i === hi ? 'cur' : ''}"></div>`).join('');
  const last = hi === holes.length - 1;
  const prevHole = hi > 0 ? holes[hi - 1] : null;
  const nextHole = hi < holes.length - 1 ? holes[hi + 1] : null;
  return html`
    <div class="score-top ${showLive ? 'compact' : ''}">
      <div class="hdr row between">
        <button class="back" type="button" data-action="home">‹ Home</button>
        <span class="pill sage">${sess().eighteen ? '18 holes · ' + sideLabel(sess().side) : sideLabel(sess().side)}</span>
        <button class="text-btn" type="button" data-action="review">Review</button>
      </div>
      <div class="holeinfo">
        <div>
          <div class="t-label">Hole ${hole}</div>
          <div class="serif t-display">Par ${par}</div>
        </div>
        <div class="right">
          <div class="t-head num">${info.yds} yds</div>
          <div class="t-small">Stroke index ${info.si}</div>
        </div>
      </div>
      <div class="prog">${raw(prog)}</div>
      ${raw(gpsStripHtml())}
      ${showLive ? raw(renderBestStrip(hole)) : ''}
      <div class="add-row">
        <button class="text-btn" type="button" data-action="add-toggle">${addOpen ? 'Close' : '+ Player'}</button>
      </div>
      ${addOpen ? raw(`<div class="add-panel"><input id="add-search" class="search" placeholder="Search player name" autocomplete="off" value="${esc(addQuery)}"><div id="add-results">${searchResults(addQuery)}</div></div>`) : ''}
      <div class="cards">${raw(cards)}</div>
      <div class="row gap8 nav">
        <button class="btn ghost" type="button" data-nav="-1" ${prevHole ? '' : 'disabled'}>‹ Hole ${prevHole || hole}</button>
        <button class="btn forest" type="button" data-nav="1">${last ? (sess().eighteen && sess().side === 'front' ? 'Back 9 ›' : 'Review') : ('Hole ' + nextHole + ' ›')}</button>
      </div>
    </div>`;
}

function resumeCard() {
  const s = sess();
  if (!s.started && !hasAnyScore()) return '';
  const info = resumeSummary(s);
  if (!info) return '';
  return `<div class="card pad resume-card">
    <div class="t-label">Resume round</div>
    <div class="who mt4">${esc(info.names)}</div>
    <p class="t-small mt4">${esc(info.side)} · on hole ${info.hole}</p>
    <div class="row gap8 mt12">
      <button class="btn forest" type="button" data-action="resume">Resume</button>
      <button class="btn ghost" type="button" data-action="discard">Discard</button>
    </div>
  </div>`;
}

function ensureDefaultSide() {
  const s = sess();
  if (s.sideChosen || s.started || s.eighteen || hasAnyScore() || (s.players && s.players.length)) return;
  const side = defaultCardSide(state.league, todayISO());
  if (side !== 'front' && side !== 'back') return;
  s.side = side;
  s.hole = 0;
}

function renderSetup() {
  ensureDefaultSide();
  const favs = readFavs();
  const history = readHistory();
  const players = sess().players.map((p, i) => html`
    <div class="chip">
      <div><div class="who">${p.name}</div><div class="t-small">Team ${p.team} · HCP ${p.hcp}</div></div>
      <button class="icon-btn" type="button" data-remove="${i}" aria-label="Remove">×</button>
    </div>`).join('');
  return html`
    <div class="page sheet-page">
      <div class="hdr row between">
        <button class="back" type="button" data-action="home">‹ Home</button>
        <span class="serif t-title">Your group</span>
        <span></span>
      </div>
      <p class="t-small mt8">Same one-tap card as Monday night. Names stay in the order you add them. Mixed teams are fine.</p>
      ${raw(resumeCard())}
      ${favs.length ? raw(`<div class="favs">${favs.map((f, i) => `<button class="fav" type="button" data-fav="${i}"><b>${esc(f.name)}</b><span>${esc(sideLabel(f.side))} · ${(f.players || []).length} players</span></button>`).join('')}</div>`) : ''}
      ${history.length ? raw(`<div class="t-label mt16">Recent rounds</div><div class="favs">${history.map((r, i) => `<button class="fav" type="button" data-recent="${i}"><b>${esc((r.players || []).map(n => String(n).split(' ')[0]).join(', '))}</b><span>${esc([r.date, sideLabel(r.side), r.summary].filter(Boolean).join(' · '))}</span><span>Tap to start a new card with this group</span></button>`).join('')}</div>`) : ''}
      <div class="card pad mt16">
        <input id="setup-search" class="search" placeholder="Search player name" autocomplete="off">
        <div id="setup-results"></div>
        <div class="chips">${players ? raw(players) : raw('<div class="empty">No players added yet</div>')}</div>
      </div>
      <div class="seg mt16">
        ${raw(['front', 'back', '18'].map(side => `<button type="button" class="${(sess().eighteen ? '18' : sess().side) === side ? 'on' : ''}" data-side="${esc(side)}">${side === '18' ? '18 holes' : esc(sideLabel(side))}</button>`).join(''))}
      </div>
      <p class="t-small mt8">${sess().eighteen ? 'Front 9, then the back 9. Same group.' : sideRange(sess().side)}</p>
      ${raw(weekSideNote())}
      <p id="setup-err" class="err" hidden>Add at least one player to start.</p>
      <button class="btn forest mt16" type="button" data-action="start-round">Start scoring</button>
      <div class="row gap8 mt12">
        <button class="btn ghost" type="button" data-action="save-fav">Save group</button>
        ${sess().players.length ? raw('<button class="btn ghost" type="button" data-action="clear">Clear</button>') : ''}
      </div>
    </div>`;
}

function segmentBlock(side, scoreMap, editable) {
  const pars = parsFor(side);
  const holes = holesFor(side);
  return sess().players.map(p => {
    const scores = scoresForPlayer(scoreMap, p.name, pars.length);
    const summary = summarizeScores(scores, p.hcp);
    const dots = scores.map((s, i) => {
      const wide = s != null && s !== '' && Number(s) >= 10 ? ' two' : '';
      return `<span class="hd ${scoreDotClass(s, pars[i])}${wide}">${s == null ? '·' : s}</span>`;
    }).join('');
    const tag = (p.purpose && p.purpose !== 'league_night') ? (' · ' + purposeLabel(p.purpose)) : '';
    const label = summary.empty
      ? 'No scores'
      : summary.complete
        ? (summary.gross + ' gross · ' + summary.net + ' net')
        : 'Incomplete';
    return html`
      <div class="rev">
        <div class="row between">
          <span class="who">${p.name}<span class="t-small">${tag}</span></span>
          <span class="num ${summary.complete ? '' : 'warn'}">${label}</span>
        </div>
        <div class="dots">${raw(dots)}</div>
        ${editable ? raw(`<div class="purpose-row">
          ${['league_night', 'bank_card', 'practice'].map(type => `<button type="button" class="mini ${p.purpose === type ? 'on' : ''}" data-purpose="${type}" data-pi="${sess().players.indexOf(p)}">${purposeLabel(type)}</button>`).join('')}
        </div>`) : ''}
      </div>`;
  }).join('') + html`<div class="t-small pad-note">${sideLabel(side)} · holes ${holes[0]}–${holes[holes.length - 1]}</div>`;
}

function purposeLabel(type) {
  if (type === 'bank_card') return 'Bank';
  if (type === 'practice') return 'Practice';
  return 'League';
}

function weekSideNote() {
  const week = defaultSideWeek(state.league, todayISO());
  const side = week && defaultCardSide(state.league, todayISO());
  if (!week || !side) return '';
  return html`<p class="t-small">Week ${week} plays the ${sideLabel(side)}. You can still pick a different side.</p>`;
}

function renderReview() {
  const parts = draftParts();
  const note = skippedNote(parts);
  const savedNines = sess().completedSegments.length;
  const waitingOnBack = sess().eighteen && sess().side === 'front' && !savedNines;
  const blocks = sess().completedSegments.map(seg => segmentBlock(seg.side, seg.scores, false)).join('')
    + segmentBlock(sess().side, sess().scores, true);
  const wk = cardWeek(state.league, sess().targetDate);
  const roundLabel = sess().eighteen ? '18 holes' : sideLabel(sess().side);
  const reason = waitingOnBack
    ? 'Finish the front 9, then play the back 9. An 18-hole card submits both nines together.'
    : submitBlockReason(parts);
  const needsCode = !readPlayerCode();
  const block = reason || (needsCode ? 'Enter the last 4 digits of your phone number before sending a card.' : '');
  return html`
    <div class="page sheet-page">
      <div class="hdr row between">
        <button class="back" type="button" data-action="home">‹ Home</button>
        <span class="serif t-title">Review</span>
        <button class="text-btn" type="button" data-action="back-hole">Edit</button>
      </div>
      <p class="t-small mt8">Week ${wk} · ${roundLabel} · ${sess().players.length} player${sess().players.length === 1 ? '' : 's'}</p>
      <div class="card mt16">${raw(blocks)}</div>
      ${savedNines && !sess().eighteen ? raw('<p class="t-small mt12">This saved card already has another nine on it. Submit both together, or discard the round and start a new card.</p>') : ''}
      <p class="t-small mt12" ${note ? '' : raw('hidden')}>${note}</p>
      <p class="err mt12" ${block ? '' : raw('hidden')}>${block}</p>
      ${needsCode ? raw(playerPanelHtml({ id: 'league-pass-score' })) : ''}
      <button class="btn forest mt16" type="button" data-action="submit" id="submit-btn" ${block ? raw('disabled') : ''}>Submit card to the league</button>
      <p id="submit-status" class="status-line" hidden></p>
      <button class="btn ghost mt12" type="button" data-action="email-card" id="email-backup" hidden>Email this card instead</button>
      <p class="t-small mt8">Submit sends this card to the league. Email is a backup you choose after a send that was not confirmed.</p>
    </div>`;
}

function renderSubmitted() {
  return html`
    <div class="page sheet-page">
      <h1 class="serif t-display">Card received</h1>
      <p class="mt12">${state.submitNote}</p>
      <button class="btn forest mt16" type="button" data-action="done">Done</button>
    </div>`;
}

export function renderSaveFav() {
  return `<div class="modal-scrim" data-close-sheet><div class="modal" role="dialog">
    <div class="serif t-head">Save this group</div>
    <input id="fav-name" class="search mt16" placeholder="Group name" autocomplete="off">
    <button class="btn forest mt16" type="button" data-action="save-fav-name">Save</button>
  </div></div>`;
}

export function bindSaveFav(root) {
  const btn = root.querySelector('[data-action=save-fav-name]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const name = (root.querySelector('#fav-name').value || '').trim();
    if (!name) return;
    saveFav(name);
    commit({ sheet: null });
  });
}

export function leagueDateChoices() {
  return nearestLeagueDates(calendarOf(state.league), todayISO()).map(c => ({
    date: c.date,
    label: new Date(c.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
      + (c.week ? ' · Week ' + c.week : '')
  }));
}

export function renderCardType() {
  const step = state.cardTypeStep || 1;
  const dates = leagueDateChoices();
  const body = step === 1 ? html`
      <button class="choice" type="button" data-type="league_night">League night</button>
      <p class="t-small">Counts on the Monday you pick. Play ahead is the same idea for a later Monday, if you are posting early.</p>
      <button class="choice" type="button" data-type="play_ahead">Play ahead</button>
      <button class="choice" type="button" data-type="bank_card">Bank for later</button>
      <button class="choice" type="button" data-type="practice">Practice only</button>`
    : raw(dates.map(d => `<button class="choice ${sess().targetDate === d.date ? 'on' : ''}" type="button" data-date="${esc(d.date)}">${esc(d.label)}</button>`).join('')
      + (sess().targetDate ? '<button class="btn forest mt16" type="button" data-action="confirm-date">Continue</button>' : ''));
  return html`
    <div class="modal-scrim" data-close-sheet>
      <div class="modal" role="dialog">
        <div class="row between">
          ${step === 2 ? raw('<button class="text-btn" type="button" data-action="type-back">Back</button>') : raw('<span></span>')}
          <div class="serif t-head">${step === 1 ? 'What kind of card?' : 'Which Monday?'}</div>
          <span></span>
        </div>
        <div class="choices mt16">${raw(body && body.__raw ? body.__raw : body)}</div>
      </div>
    </div>`;
}

export function bindCardType(root) {
  root.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => {
    const type = b.dataset.type;
    if (type === 'league_night' || type === 'play_ahead') {
      state.cardKind = type;
      state.cardTypeStep = 2;
      sess().targetDate = null;
      commit();
      return;
    }
    applyType(type, null);
  }));
  root.querySelectorAll('[data-date]').forEach(b => b.addEventListener('click', () => {
    sess().targetDate = b.dataset.date;
    sess().cardType = 'league_night';
    commit();
  }));
  const back = root.querySelector('[data-action=type-back]');
  if (back) back.addEventListener('click', () => { state.cardTypeStep = 1; commit(); });
  const ok = root.querySelector('[data-action=confirm-date]');
  if (ok) ok.addEventListener('click', () => applyType(state.cardKind || 'league_night', sess().targetDate));
  root.querySelectorAll('[data-close-sheet]').forEach(b => {
    if (b.classList.contains('modal-scrim')) {
      b.addEventListener('click', ev => {
        if (ev.target === b) commit({ sheet: null });
      });
    }
  });
}

function applyType(type, date) {
  const week = (type === 'league_night' || type === 'play_ahead') ? cardWeek(state.league, date) : null;
  sess().cardType = type;
  sess().targetDate = date || null;
  sess().targetWeek = week;
  for (const p of sess().players) {
    p.purpose = type;
    p.targetDate = date || null;
    p.targetWeek = type === 'play_ahead' ? week : null;
  }
  if (sess().eighteen) {
    for (const seg of sess().completedSegments) {
      const purposes = {};
      for (const p of sess().players) {
        purposes[p.name] = {
          purpose: p.purpose,
          targetDate: p.targetDate || null,
          targetWeek: p.targetWeek || null
        };
      }
      seg.purposes = purposes;
    }
  }
  persist();
  commit({ sheet: null, scoreMode: 'review' });
}

function draftParts() {
  const session = sess();
  // A new front or back card has no completed segment. An 18-hole card, or a
  // round already saved with two nines, keeps the earlier nine here and sends both.
  const chunks = [
    ...session.completedSegments.map(seg => ({
      side: seg.side,
      holes: holesFor(seg.side),
      scoreMap: seg.scores,
      purposes: seg.purposes
    })),
    {
      side: session.side,
      holes: holesFor(session.side),
      scoreMap: session.scores,
      purposes: null
    }
  ];
  return chunks.map(chunk => buildSegmentEntries({
    side: chunk.side,
    holes: chunk.holes,
    players: session.players,
    scoreMap: chunk.scoreMap,
    purposes: chunk.purposes,
    fallbackTargetWeek: session.targetWeek
  }));
}

function cardMeta() {
  return {
    week: cardWeek(state.league, sess().targetDate),
    date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    cardType: sess().cardType || 'league_night'
  };
}

function preparedCard() {
  return assembleSubmission(draftParts(), cardMeta(), {
    cardId: sess().cardId || '',
    fp: sess().cardFp || ''
  });
}

function emailBody(data) {
  let body = `WGL Card — Week ${data.week}\nDate: ${data.date}\nCard id: ${data.cardId}\n\n`;
  for (const seg of data.segments) {
    const sideLbl = seg.side === 'back' ? 'BACK 9 (Holes 10–18)' : seg.side === '18' ? '18 HOLES' : 'FRONT 9 (Holes 1–9)';
    body += `=== ${sideLbl} ===\n`;
    for (const e of seg.entries) {
      const holes = Object.keys(e.scores);
      const hstr = holes.map(h => `H${h}:${e.scores[h] ?? '?'}`).join('  ');
      body += `${e.name}  HCP ${e.hcp}${e.purpose !== 'league_night' ? ' [' + e.purpose + ']' : ''}\n${hstr}\nGross:${e.gross}  Net:${e.net}\n\n`;
    }
  }
  return body;
}

function unconfirmedMessage(err) {
  if (err && err.rejected) {
    const detail = err.body && err.body.error ? String(err.body.error) : '';
    const short = detail.length > 180 ? detail.slice(0, 177) + '…' : detail;
    return 'The league server rejected this card' + (short ? ': ' + short : '.');
  }
  if (err && err.name === 'AbortError') {
    return 'Timed out waiting for the league server. This card was not confirmed, and it may still have arrived. Sending it again can flag both copies for the commissioner. Use email only if you are sure it did not go through.';
  }
  return 'The league server did not confirm this card. It may still have arrived. Sending it again can flag both copies for the commissioner. Use email only if you are sure it did not go through.';
}

let submitLock = false;

function emailCard() {
  const built = preparedCard();
  if (!built.ok) return;
  sess().cardId = built.cardId;
  sess().cardFp = built.fp;
  persist();
  const data = built.payload;
  const sub = encodeURIComponent('WGL Card Wk' + data.week + ' – ' + data.date);
  window.location.href = `mailto:${SCORE_EMAIL}?subject=${sub}&body=${encodeURIComponent(emailBody(data))}`;
}

async function submitCard(root) {
  if (submitLock) return;
  const built = preparedCard();
  const btn = root.querySelector('#submit-btn');
  const status = root.querySelector('#submit-status');
  const emailBtn = root.querySelector('#email-backup');
  if (!built.ok) {
    if (status) {
      status.hidden = false;
      status.className = 'err mt8';
      status.textContent = built.reason;
    }
    return;
  }
  if (!readPlayerCode()) {
    if (status) {
      status.hidden = false;
      status.className = 'err mt8';
      status.textContent = 'Enter the last 4 digits of your phone number before sending a card.';
    }
    return;
  }
  submitLock = true;
  if (btn) btn.disabled = true;
  if (emailBtn) emailBtn.hidden = true;
  if (status) {
    status.hidden = false;
    status.className = 'status-line';
    status.textContent = 'Sending…';
  }
  sess().cardId = built.cardId;
  sess().cardFp = built.fp;
  persist();
  try {
    const out = await submitScorecard(withPlayerCode(built.payload));
    const rows = out.rows;
    const dupes = out.dupes;
    rememberRound(roundFromSession(sess(), historyDate()));
    state.submitNote = 'Card received — ' + (rows || 0) + ' score' + (rows === 1 ? '' : 's') + ' recorded.'
      + (dupes ? ' ' + dupes + ' flagged for the commissioner as a possible duplicate.' : '');
    sess().players = [];
    sess().scores = {};
    sess().hole = 0;
    sess().started = false;
    sess().completedSegments = [];
    sess().eighteen = false;
    sess().sideChosen = false;
    sess().cardId = '';
    sess().cardFp = '';
    persist();
    submitLock = false;
    commit({ scoreMode: 'review', sheet: null });
  } catch (err) {
    submitLock = false;
    if (btn) btn.disabled = false;
    if (status) {
      status.hidden = false;
      status.className = 'err mt8';
      status.textContent = unconfirmedMessage(err);
    }
    if (emailBtn) emailBtn.hidden = false;
  }
}
