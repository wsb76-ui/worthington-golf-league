# Shadow script for the v2 beta

The league keeps playing on the original app. That app's Apps Script is the official result. A few people (Wes, Ellie, and the rest of the beta group) use v2. v2 also posts each card to a second script, a copy, so the two can be compared. The copy is the shadow. It never decides whether a player's card was accepted.

Nothing in this file is deployed from the repo. Wes creates the copy, pastes the snippets, and fills in the URLs. Do not commit the engine, a real web app URL, a passcode, a PIN, or a phone number.

## 1. Make the v2 script

1. Open the league Google Sheet that the official engine is bound to.
2. File → Make a copy. The bound script copies with the sheet. Name the copy so it is obvious it is the shadow, for example "WGL shadow".
3. In the copy: Extensions → Apps Script. Deploy → New deployment → Web app. Execute as the owner, access "Anyone". Copy the web app URL that ends in `/exec`.
4. On that copy only, run the auth setup in `v2/docs/apps-script-auth.md`. Set `REQUIRE_SCORE_PASSCODE` to `true` on the shadow. Leave the original script without that gate.
5. Generate one random string and store it as Script Property `SHADOW_FORWARD_SECRET` on **both** scripts (original and shadow). The forwarder sends it. The shadow rejects an `orig-app` post without it. It is not a passcode and it does not go in the app.
6. In `v2/js/config.js`, replace `SHADOW_SCRIPT_URL` with the shadow `/exec` URL. Until that replacement, the placeholder `https://example.invalid/wgl-v2-shadow` is not a real server. Setting the constant to `''` turns the shadow post off.

v2 posts the same `cardId` to both URLs, with `source: "v2-app"` and the league passcode. The original engine ignores fields it does not read, so `passcode` and `source` on the official post do not change official scoring. Do not add the passcode rejection to the original script. If that rejection is ever turned on there, a v2 card whose passcode fails the check would be refused officially.

## 2. What the v2 app does

The player's success, the 30 second timeout, the `ok: true` check, the saved `cardId`, and the email button all stay on the original script. The shadow request starts at the same time with its own 8 second timeout. A shadow error, a timeout, or a missing URL cannot change the message the player sees. A failed shadow copy is stored on the phone (`wgl2_shadow_queue`) and sent again on the next open, when the app comes back to the foreground, and again 30 seconds later.

Outing signups still go only to the original script.

## 3. Forward original-app cards

Paste this into the **original** script. `doPost` already records the card. After that save succeeds, call `queueShadowCopy_(data)` and return the official JSON as today. The call appends one row on the official sheet. It does not call the network, so a dead shadow cannot stall or fail the golfer's submit.

Apps Script's `UrlFetchApp` has no caller-set timeout. A fetch inside `doPost` would hold the original response until the shadow answered or the platform gave up. The trigger below does the fetch instead.

```javascript
function queueShadowCopy_(data) {
  try {
    if (!data || data.source === 'v2-app') return;
    if (!PropertiesService.getScriptProperties().getProperty('V2_SHADOW_URL')) return;
    var sheet = SpreadsheetApp.getActive().getSheetByName('ShadowOutbox');
    if (!sheet) {
      sheet = SpreadsheetApp.getActive().insertSheet('ShadowOutbox');
      sheet.appendRow(['queued', 'payload']);
    }
    var copy = JSON.parse(JSON.stringify(data));
    copy.source = 'orig-app';
    if (!copy.cardId) copy.cardId = shadowCardId_(copy);
    copy.forwardSecret = PropertiesService.getScriptProperties().getProperty('SHADOW_FORWARD_SECRET') || '';
    sheet.appendRow([new Date(), JSON.stringify(copy)]);
  } catch (err) {}
}

function shadowCardId_(data) {
  var raw = JSON.stringify({ week: data.week, date: data.date, segments: data.segments });
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  var hex = bytes.map(function (b) {
    var v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
  return 'orig-' + hex.slice(0, 24);
}

function flushShadowOutbox() {
  var url = PropertiesService.getScriptProperties().getProperty('V2_SHADOW_URL');
  var sheet = SpreadsheetApp.getActive().getSheetByName('ShadowOutbox');
  if (!url || !sheet) return;
  var values = sheet.getDataRange().getValues();
  for (var i = values.length - 1; i >= 1; i--) {
    try {
      var res = UrlFetchApp.fetch(url, {
        method: 'post',
        payload: { data: String(values[i][1] || '') },
        muteHttpExceptions: true,
        followRedirects: true
      });
      if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) sheet.deleteRow(i + 1);
    } catch (err) {}
  }
}

function installShadowFlush() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'flushShadowOutbox') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('flushShadowOutbox').timeBased().everyMinutes(5).create();
}
```

Store the shadow `/exec` URL as Script Property `V2_SHADOW_URL` on the original script. Run `installShadowFlush` once.

In `handleScorecard`, after the rows are written and before the success return:

```javascript
queueShadowCopy_(data);
return { ok: true, rows: rows, dupes: dupes };
```

Cards that arrived from v2 already have `source: "v2-app"`. Those are not queued, so the shadow does not receive the same card from both the phone and the forwarder.

## 4. Dedupe on the shadow

Paste into the **shadow** script, at the top of `handleScorecard`. The same `cardId` is kept once. A retry from the phone, or a second flush of the outbox, does not add another nine.

```javascript
function scorePasscodeBlock_(data) {
  var props = PropertiesService.getScriptProperties();
  if (data && data.source === 'orig-app') {
    var secret = props.getProperty('SHADOW_FORWARD_SECRET') || '';
    if (!secret || data.forwardSecret !== secret) return { ok: false, error: 'Rejected.' };
    return null;
  }
  if (!passcodeMatches_(data && data.passcode)) return { ok: false, error: 'That passcode didn\'t match.' };
  return null;
}

function alreadyHaveCard_(cardId) {
  if (!cardId) return false;
  var sheet = SpreadsheetApp.getActive().getSheetByName('CardIds');
  if (!sheet) return false;
  var ids = sheet.getRange('A:A').getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(cardId)) return true;
  }
  return false;
}

function rememberCard_(cardId) {
  if (!cardId) return;
  var sheet = SpreadsheetApp.getActive().getSheetByName('CardIds');
  if (!sheet) {
    sheet = SpreadsheetApp.getActive().insertSheet('CardIds');
    sheet.appendRow(['cardId', 'when']);
  }
  sheet.appendRow([String(cardId), new Date()]);
}
```

```javascript
function handleScorecard(data) {
  var blocked = scorePasscodeBlock_(data);
  if (blocked) return blocked;
  if (alreadyHaveCard_(data && data.cardId)) return { ok: true, rows: 0, dupes: 1 };
  // ...the existing save...
  rememberCard_(data && data.cardId);
  return { ok: true, rows: rows, dupes: dupes };
}
```

Delete `forwardSecret` from the row you write, so the secret is not sitting in the score sheet. `passcodeMatches_` is the helper from `apps-script-auth.md`.

## 5. Compare tab

Paste into the **shadow** script. It writes a sheet named `Compare`.

- Cards: missing or extra by player, week, and nine (front or back), and any hole that differs. This needs the official spreadsheet. Share that sheet with the shadow script's account and set Script Property `OFFICIAL_SHEET_ID` to its id. The score sheet on both files is the one whose first row has `Player`, `Week`, `Side`, and `H1`. If the copied engine named those columns differently, change `SCORE_HEADERS` to match the first row.
- Weekly team points: four lowest nets, plus 50 for each missing card of the four, the same rule as the app. Taken from published `wgl-data.json` weeks versus the same shape if the shadow has published a file, otherwise from the nets on the shadow score sheet.
- Handicaps: `players[name].hcp` in the official `wgl-data.json` versus the same field on the shadow's roster sheet (`Player`, `Hcp`) or, if that sheet is missing, versus the latest handicap on the shadow score sheet.

`wgl-data.json` has gross and net for a week, not hole by hole. Hole differences appear only when `OFFICIAL_SHEET_ID` is set.

```javascript
var SCORE_HEADERS = { player: 'Player', week: 'Week', side: 'Side', team: 'Team', hcp: 'Hcp', gross: 'Gross', net: 'Net' };
var OFFICIAL_JSON = 'https://raw.githubusercontent.com/wsb76-ui/worthington-golf-league/main/wgl-data.json';

function headerMap_(sheet) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h || '').trim().toLowerCase();
  });
  function col(name) {
    var i = headers.indexOf(String(name).toLowerCase());
    return i;
  }
  return col;
}

function readCards_(sheet) {
  var col = headerMap_(sheet);
  var player = col(SCORE_HEADERS.player);
  var week = col(SCORE_HEADERS.week);
  var side = col(SCORE_HEADERS.side);
  if (player < 0 || week < 0 || side < 0) return [];
  var holes = [];
  for (var h = 1; h <= 9; h++) holes.push(col('H' + h));
  var values = sheet.getDataRange().getValues();
  var cards = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var name = String(row[player] || '').trim();
    if (!name) continue;
    var scores = holes.map(function (c) { return c < 0 ? null : row[c]; });
    cards.push({
      player: name,
      week: Number(row[week]),
      side: String(row[side] || '').trim().toLowerCase(),
      team: col(SCORE_HEADERS.team) < 0 ? '' : row[col(SCORE_HEADERS.team)],
      hcp: col(SCORE_HEADERS.hcp) < 0 ? '' : row[col(SCORE_HEADERS.hcp)],
      gross: col(SCORE_HEADERS.gross) < 0 ? '' : row[col(SCORE_HEADERS.gross)],
      net: col(SCORE_HEADERS.net) < 0 ? '' : row[col(SCORE_HEADERS.net)],
      holes: scores
    });
  }
  return cards;
}

function cardKey_(card) {
  return card.week + '|' + card.player + '|' + card.side;
}

function teamPoints_(players) {
  var nets = players.map(function (p) { return Number(p.net); }).filter(function (n) { return !isNaN(n); }).sort(function (a, b) { return a - b; });
  var counting = nets.slice(0, 4);
  var missing = Math.max(0, 4 - nets.length);
  var score = counting.reduce(function (s, n) { return s + n; }, 0) + 50 * missing;
  return score;
}

function compareShadow() {
  var props = PropertiesService.getScriptProperties();
  var officialRes = UrlFetchApp.fetch(OFFICIAL_JSON + '?t=' + Date.now(), { muteHttpExceptions: true });
  var official = JSON.parse(officialRes.getContentText());
  var shadowSheet = SpreadsheetApp.getActive().getSheetByName('Scores');
  var shadowCards = shadowSheet ? readCards_(shadowSheet) : [];
  var officialCards = [];
  var officialId = props.getProperty('OFFICIAL_SHEET_ID');
  if (officialId) {
    var remote = SpreadsheetApp.openById(officialId).getSheetByName('Scores');
    if (remote) officialCards = readCards_(remote);
  }
  var lines = [['When', 'Kind', 'Week', 'Who', 'Side', 'Detail']];
  var when = new Date();
  var shadowByKey = {};
  shadowCards.forEach(function (card) { shadowByKey[cardKey_(card)] = card; });
  var officialByKey = {};
  officialCards.forEach(function (card) { officialByKey[cardKey_(card)] = card; });
  Object.keys(officialByKey).forEach(function (key) {
    if (!shadowByKey[key]) {
      var card = officialByKey[key];
      lines.push([when, 'Missing on shadow', card.week, card.player, card.side, 'Official has this nine']);
    }
  });
  Object.keys(shadowByKey).forEach(function (key) {
    if (!officialCards.length) return;
    if (!officialByKey[key]) {
      var extra = shadowByKey[key];
      lines.push([when, 'Extra on shadow', extra.week, extra.player, extra.side, 'Official has no matching nine']);
      return;
    }
    var a = officialByKey[key];
    var b = shadowByKey[key];
    for (var h = 0; h < 9; h++) {
      if (String(a.holes[h] == null ? '' : a.holes[h]) !== String(b.holes[h] == null ? '' : b.holes[h])) {
        lines.push([when, 'Hole', a.week, a.player, a.side, 'H' + (a.side === 'back' ? h + 10 : h + 1) + ' official ' + a.holes[h] + ' shadow ' + b.holes[h]]);
      }
    }
  });
  var weeks = official.weeks || {};
  Object.keys(weeks).forEach(function (wk) {
    var byTeam = {};
    (weeks[wk].players || []).forEach(function (p) {
      (byTeam[p.team] = byTeam[p.team] || []).push(p);
    });
    Object.keys(byTeam).forEach(function (team) {
      var officialPts = teamPoints_(byTeam[team]);
      var shadowPlayers = shadowCards.filter(function (c) { return String(c.week) === String(wk) && String(c.team) === String(team); });
      if (!shadowPlayers.length) return;
      var shadowPts = teamPoints_(shadowPlayers);
      if (officialPts !== shadowPts) {
        lines.push([when, 'Team points', wk, 'Team ' + team, '', 'official ' + officialPts + ' shadow ' + shadowPts]);
      }
    });
  });
  var roster = official.players || {};
  Object.keys(roster).forEach(function (name) {
    var published = roster[name] && roster[name].hcp;
    var found = shadowCards.filter(function (c) { return c.player === name && c.hcp !== '' && c.hcp != null; });
    if (!found.length || published == null || published === '') return;
    var shadowHcp = found[found.length - 1].hcp;
    if (String(published) !== String(shadowHcp)) {
      lines.push([when, 'Handicap', '', name, '', 'official ' + published + ' shadow ' + shadowHcp]);
    }
  });
  var out = SpreadsheetApp.getActive().getSheetByName('Compare');
  if (!out) out = SpreadsheetApp.getActive().insertSheet('Compare');
  out.clear();
  out.getRange(1, 1, lines.length, lines[0].length).setValues(lines);
  var email = props.getProperty('COMPARE_EMAIL');
  if (email && lines.length > 1) {
    var body = lines.slice(1).map(function (line) { return line.slice(1).join(' · '); }).join('\n');
    MailApp.sendEmail(email, 'WGL shadow differences (' + (lines.length - 1) + ')', body);
  }
  return lines.length - 1;
}

function installCompareTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'compareShadow') ScriptApp.deleteTrigger(trigger);
  });
  // Tuesday morning, after Monday league night.
  ScriptApp.newTrigger('compareShadow').timeBased().onWeekDay(ScriptApp.WeekDay.TUESDAY).atHour(8).create();
}
```

Run `installCompareTrigger` once if Wes wants the Tuesday email. `COMPARE_EMAIL` is the address that receives it. The Compare sheet is the list either way. Run `compareShadow` from the editor anytime.

The score sheet must be named `Scores` on both files, or change that name in `compareShadow`. Team points from the shadow use one row per player-week on that sheet. If a player has two nines, both nets are in the list; the official published week has one net per player. Treat a team-point row as a lead when those shapes differ, and use the hole rows for the real card diff.

## 6. Rollout

1. Make the sheet copy and deploy the shadow web app.
2. Run the auth setup on the shadow only. Share `SHADOW_FORWARD_SECRET` in Script Properties on both scripts.
3. Paste the dedupe and the Compare functions into the shadow. Run `installCompareTrigger` if the Tuesday mail is wanted.
4. Paste the outbox functions into the original script. Set `V2_SHADOW_URL`. Run `installShadowFlush` once. Add `queueShadowCopy_(data)` after a successful scorecard save.
5. Put the shadow `/exec` URL in `v2/js/config.js` `SHADOW_SCRIPT_URL` and ship this v2 build to the beta group. Everyone else stays on the original app.
6. Read the Compare sheet after league night. Official results stay the original script's.

## 7. Cutover

When v2 replaces the original app:

1. Set `SHADOW_SCRIPT_URL` to `''` and ship that v2 build. Phones stop posting to the shadow and stop retrying the queue.
2. On the original script, delete the `flushShadowOutbox` trigger and clear `V2_SHADOW_URL`. `queueShadowCopy_` then does nothing.
3. The original script remains the record until Wes points the league at a single engine. The shadow sheet is a beta log after that.

Leave `REQUIRE_SCORE_PASSCODE` off the original script for the whole beta. Phones stay in `wgl-data.json` until the cutover described in `apps-script-auth.md`.
