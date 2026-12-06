# Shadow script for the v2 beta

The league keeps playing on the original app. That app's Apps Script is the official result. A few people (Wes, Ellie, and the rest of the beta group) use v2. v2 also posts each card to a second script, a copy, so the two can be compared. The copy is the shadow. It never decides whether a player's card was accepted.

Nothing in this file is deployed from the repo. Wes creates the copy, pastes the snippets, and fills in the URLs. Do not commit the engine, a real web app URL, a player code, a PIN, or a phone number.

## 1. Make the v2 script

1. Open the league Google Sheet that the official engine is bound to.
2. File → Make a copy. The bound script copies with the sheet. Name the copy so it is obvious it is the shadow, for example "WGL shadow".
3. In the copy: Extensions → Apps Script. Deploy → New deployment → Web app. Execute as the owner, access "Anyone". Copy the web app URL that ends in `/exec`.
4. On that copy only, run the auth setup in `v2/docs/apps-script-auth.md`. Set `REQUIRE_PLAYER_CODE` to `true` on the shadow. Leave the original script without that gate. A player's code is the last 4 digits of the Phone cell on the `Roster` tab. A player with no phone cannot sign in. Someone else in the group still adds them to the card and enters their scores.
5. Generate one random string and store it as Script Property `SHADOW_FORWARD_SECRET` on **both** scripts (original and shadow). The forwarder sends it. The shadow rejects an `orig-app` post without it. It is not a player code and it does not go in the app.
6. In `v2/js/config.js`, replace `SHADOW_SCRIPT_URL` with the shadow `/exec` URL. Until that replacement, the placeholder `https://example.invalid/wgl-v2-shadow` is not a real server. Setting the constant to `''` turns the shadow post off.

v2 posts the same `cardId` to both URLs, with `source: "v2-app"` and `playerCode` (the signed-in player's last 4). The original engine ignores fields it does not read, so `playerCode` and `source` on the official post do not change official scoring. Do not turn on `REQUIRE_PLAYER_CODE` on the original script. The shadow copy checks the code the same way as `login`.

## 2. What the v2 app does

The player's success, the 30 second timeout, the `ok: true` check, the saved `cardId`, and the email button all stay on the original script. The shadow request starts at the same time with its own 8 second timeout. A shadow error, a timeout, or a missing URL cannot change the message the player sees. A failed shadow copy is stored on the phone (`wgl2_shadow_queue`) and sent again on the next open, when the app comes back to the foreground, and again 30 seconds later.

Outing signups still go only to the original script.

The official workbook records a nine on the `Incoming Cards` tab. Columns, in order:

`Received`, `Week`, `Player`, `Team`, `HCP Used`, `Side`, `Gross`, `Net`, `Card Type`, `Group`, `Holes`, `Status`

`Holes` is a JSON string keyed by hole number, such as `{"1":4,"2":5}` on the front and `{"10":4,"11":5,"18":6}` on the back. `Side` is `front` or `back`. `Card Type` is the purpose on the post, such as `bank_card`. `Status` is the engine's word for that row, such as `Banked`. `Week` is blank for a bank card. There is no `cardId` column yet. Add one trailing header, `cardId`, after `Status`. Compare uses it when the cell is filled, and otherwise pairs rows on Player + Week + Side + Received.

Other tabs on the same workbook: `Score History` (Week, Player, Team, HCP Used, Gross, Net, Counted, Group), `Week Results` (Week, Team, Team Score, Penalty, Cards In, Counted Players), `Weekly Winners` (Week, Type, Player, Hole, Score, Notes), `Roster` (Player, Team, HCP, Phone), `Season Calendar` (Week, Date), `League Settings` (Setting, Value), and `Outing Signups`. Phones stay on `Roster`. This compare does not read them.

## 3. Forward original-app cards

Paste this into the **original** script. `doPost` already records the card on `Incoming Cards`. After that save succeeds, call `queueShadowCopy_(data)` and return the official JSON as today. The call appends one queue row. It does not call the network, so a dead shadow cannot stall or fail the golfer's submit.

The flush posts that JSON to the shadow web app. The shadow then appends `Incoming Cards` in the columns above (snippet in the next section). Apps Script's `UrlFetchApp` has no caller-set timeout. A fetch inside `doPost` would hold the original response until the shadow answered or the platform gave up. The trigger does the fetch instead.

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
function playerCodeBlock_(data) {
  var props = PropertiesService.getScriptProperties();
  if (data && data.source === 'orig-app') {
    var secret = props.getProperty('SHADOW_FORWARD_SECRET') || '';
    if (!secret || data.forwardSecret !== secret) return { ok: false, error: 'Rejected.' };
    return null;
  }
  if (!findPlayerByCode_(data && data.playerCode)) return { ok: false, error: 'That code didn\'t match.' };
  return null;
}

function alreadyHaveCard_(cardId) {
  if (!cardId) return false;
  var sheet = SpreadsheetApp.getActive().getSheetByName('Incoming Cards');
  if (!sheet || sheet.getLastRow() < 2) return false;
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var idCol = -1;
  for (var c = 0; c < headers.length; c++) {
    if (String(headers[c] || '').trim().toLowerCase() === 'cardid') idCol = c;
  }
  if (idCol < 0) return false;
  var ids = sheet.getRange(2, idCol + 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(cardId)) return true;
  }
  return false;
}
```

```javascript
function handleScorecard(data) {
  var blocked = playerCodeBlock_(data);
  if (blocked) return blocked;
  if (alreadyHaveCard_(data && data.cardId)) return { ok: true, rows: 0, dupes: 1 };
  // ...the existing save, which appends Incoming Cards...
  // Set the trailing cardId cell on those new rows when the header exists.
  return { ok: true, rows: rows, dupes: dupes };
}
```

Do not write `forwardSecret` onto `Incoming Cards`. `findPlayerByCode_` is the helper from `apps-script-auth.md`.

The copied engine already appends `Incoming Cards`. Keep that write. Add a trailing `cardId` header if it is not there, and set it on each row you just saved. Use the function below only when a path does not already append that tab. One row per player-nine. `Holes` is the JSON object of hole number to score. `Week` stays blank for a bank card. `Status` stays whatever the engine already uses (`Banked` for a bank card).

```javascript
var INCOMING_HEADERS = ['Received','Week','Player','Team','HCP Used','Side','Gross','Net','Card Type','Group','Holes','Status','cardId'];

function appendIncomingCards_(data) {
  var sheet = SpreadsheetApp.getActive().getSheetByName('Incoming Cards');
  if (!sheet) throw new Error('Incoming Cards tab is missing.');
  var headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  if (headers.indexOf('cardId') < 0) {
    sheet.getRange(1, headers.length + 1).setValue('cardId');
    headers.push('cardId');
  }
  var segments = (data && data.segments) || [];
  segments.forEach(function (seg) {
    (seg.entries || []).forEach(function (entry) {
      var purpose = entry.purpose || data.cardType || '';
      var values = {
        'Received': new Date(),
        'Week': data.week || '',
        'Player': entry.name || '',
        'Team': entry.team || '',
        'HCP Used': entry.hcp == null ? '' : entry.hcp,
        'Side': seg.side || entry.side || '',
        'Gross': entry.gross == null ? '' : entry.gross,
        'Net': entry.net == null ? '' : entry.net,
        'Card Type': purpose,
        'Group': entry.group || data.group || '',
        'Holes': JSON.stringify(entry.scores || {}),
        'Status': entry.status || data.status || (purpose === 'bank_card' ? 'Banked' : ''),
        'cardId': data.cardId || ''
      };
      sheet.appendRow(headers.map(function (header) {
        return Object.prototype.hasOwnProperty.call(values, header) ? values[header] : '';
      }));
    });
  });
}
```

## 5. Compare tab

Paste into the **shadow** script. It writes a sheet named `Compare`. Share the official spreadsheet with the shadow script's account and set Script Property `OFFICIAL_SHEET_ID` to that file's id. Do not put the id in the repo. The shadow file is the active spreadsheet. Both are full copies, so the diff is tab against tab:

- `Incoming Cards`: missing or extra nines, then `Gross`, `Net`, `HCP Used`, and each hole in the `Holes` JSON. A filled `cardId` pairs with Player and Side. Otherwise the pair is Player + Week + Side + Received. Week may be blank.
- `Score History`: Week, Player, Team, HCP Used, Gross, Net, Counted, Group.
- `Week Results`: Team Score, Penalty, Cards In, Counted Players.
- `Weekly Winners`: Type, Player, Hole, Score, Notes.

`Roster` is the phone list and is not compared. `Season Calendar`, `League Settings`, and `Outing Signups` are not part of this diff. The published `wgl-data.json` is not read. It has no hole JSON, no Counted flag, and no Week Results row.

```javascript
var COMPARE_TABS = ['Incoming Cards', 'Score History', 'Week Results', 'Weekly Winners'];

function colIndex_(headers, name) {
  var want = String(name || '').trim().toLowerCase();
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i] || '').trim().toLowerCase() === want) return i;
  }
  return -1;
}

function sheetHeaders_(sheet) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return [];
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

function cell_(headers, row, name) {
  var i = colIndex_(headers, name);
  return i < 0 ? '' : row[i];
}

function asText_(value) {
  if (value instanceof Date) return String(value.getTime());
  if (value == null) return '';
  return String(value).trim();
}

function holeMap_(cell) {
  if (cell && typeof cell === 'object' && !(cell instanceof Date)) return cell;
  try {
    var parsed = JSON.parse(String(cell || '{}'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    return {};
  }
}

function incomingKey_(headers, row) {
  var cardId = asText_(cell_(headers, row, 'cardId'));
  var player = asText_(cell_(headers, row, 'Player'));
  var side = asText_(cell_(headers, row, 'Side')).toLowerCase();
  if (cardId) return 'id|' + cardId + '|' + player + '|' + side;
  return 'row|' + player + '|' + asText_(cell_(headers, row, 'Week')) + '|' + side + '|' + asText_(cell_(headers, row, 'Received'));
}

function historyKey_(headers, row) {
  return asText_(cell_(headers, row, 'Week')) + '|' + asText_(cell_(headers, row, 'Player')) + '|' + asText_(cell_(headers, row, 'Group'));
}

function resultsKey_(headers, row) {
  return asText_(cell_(headers, row, 'Week')) + '|' + asText_(cell_(headers, row, 'Team'));
}

function winnersKey_(headers, row) {
  return asText_(cell_(headers, row, 'Week')) + '|' + asText_(cell_(headers, row, 'Type')) + '|' + asText_(cell_(headers, row, 'Player')) + '|' + asText_(cell_(headers, row, 'Hole'));
}

function indexRows_(sheet, keyFn) {
  var map = {};
  if (!sheet || sheet.getLastRow() < 2) return { headers: sheetHeaders_(sheet), map: map };
  var headers = sheetHeaders_(sheet);
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
  values.forEach(function (row) {
    var key = keyFn(headers, row);
    if (key.replace(/\|/g, '')) map[key] = row;
  });
  return { headers: headers, map: map };
}

function pushDiff_(lines, when, kind, week, who, side, detail) {
  lines.push([when, kind, week, who, side, detail]);
}

function diffIncoming_(lines, when, officialSheet, shadowSheet) {
  var official = indexRows_(officialSheet, incomingKey_);
  var shadow = indexRows_(shadowSheet, incomingKey_);
  function emit(kind, headers, row, detail) {
    pushDiff_(lines, when, kind, asText_(cell_(headers, row, 'Week')), asText_(cell_(headers, row, 'Player')), asText_(cell_(headers, row, 'Side')), detail);
  }
  Object.keys(official.map).forEach(function (key) {
    if (!shadow.map[key]) emit('Missing on shadow', official.headers, official.map[key], 'Incoming Cards');
  });
  Object.keys(shadow.map).forEach(function (key) {
    if (!official.map[key]) {
      emit('Extra on shadow', shadow.headers, shadow.map[key], 'Incoming Cards');
      return;
    }
    var a = official.map[key];
    var b = shadow.map[key];
    ['Gross', 'Net', 'HCP Used'].forEach(function (field) {
      var left = asText_(cell_(official.headers, a, field));
      var right = asText_(cell_(shadow.headers, b, field));
      if (left !== right) emit(field, official.headers, a, 'official ' + left + ' shadow ' + right);
    });
    var leftHoles = holeMap_(cell_(official.headers, a, 'Holes'));
    var rightHoles = holeMap_(cell_(shadow.headers, b, 'Holes'));
    var seen = {};
    Object.keys(leftHoles).concat(Object.keys(rightHoles)).forEach(function (hole) { seen[hole] = true; });
    Object.keys(seen).sort(function (x, y) { return Number(x) - Number(y); }).forEach(function (hole) {
      var left = asText_(leftHoles[hole]);
      var right = asText_(rightHoles[hole]);
      if (left !== right) emit('Hole', official.headers, a, 'H' + hole + ' official ' + left + ' shadow ' + right);
    });
  });
}

function diffKeyed_(lines, when, tab, officialSheet, shadowSheet, keyFn, fields) {
  var official = indexRows_(officialSheet, keyFn);
  var shadow = indexRows_(shadowSheet, keyFn);
  function who(headers, row) {
    return asText_(cell_(headers, row, 'Player')) || asText_(cell_(headers, row, 'Team')) || asText_(cell_(headers, row, 'Type'));
  }
  Object.keys(official.map).forEach(function (key) {
    if (!shadow.map[key]) pushDiff_(lines, when, 'Missing on shadow', asText_(cell_(official.headers, official.map[key], 'Week')), who(official.headers, official.map[key]), tab, key);
  });
  Object.keys(shadow.map).forEach(function (key) {
    if (!official.map[key]) {
      pushDiff_(lines, when, 'Extra on shadow', asText_(cell_(shadow.headers, shadow.map[key], 'Week')), who(shadow.headers, shadow.map[key]), tab, key);
      return;
    }
    fields.forEach(function (field) {
      var left = asText_(cell_(official.headers, official.map[key], field));
      var right = asText_(cell_(shadow.headers, shadow.map[key], field));
      if (left !== right) {
        pushDiff_(lines, when, field, asText_(cell_(official.headers, official.map[key], 'Week')), who(official.headers, official.map[key]), tab, 'official ' + left + ' shadow ' + right);
      }
    });
  });
}

function compareShadow() {
  var props = PropertiesService.getScriptProperties();
  var officialId = props.getProperty('OFFICIAL_SHEET_ID');
  var lines = [['When', 'Kind', 'Week', 'Who', 'Side', 'Detail']];
  var when = new Date();
  if (!officialId) {
    pushDiff_(lines, when, 'Setup', '', '', '', 'Set Script Property OFFICIAL_SHEET_ID to the official spreadsheet id.');
  } else {
    var officialSs = SpreadsheetApp.openById(officialId);
    var shadowSs = SpreadsheetApp.getActive();
    diffIncoming_(lines, when, officialSs.getSheetByName('Incoming Cards'), shadowSs.getSheetByName('Incoming Cards'));
    diffKeyed_(lines, when, 'Score History', officialSs.getSheetByName('Score History'), shadowSs.getSheetByName('Score History'), historyKey_, ['Team', 'HCP Used', 'Gross', 'Net', 'Counted', 'Group']);
    diffKeyed_(lines, when, 'Week Results', officialSs.getSheetByName('Week Results'), shadowSs.getSheetByName('Week Results'), resultsKey_, ['Team Score', 'Penalty', 'Cards In', 'Counted Players']);
    diffKeyed_(lines, when, 'Weekly Winners', officialSs.getSheetByName('Weekly Winners'), shadowSs.getSheetByName('Weekly Winners'), winnersKey_, ['Type', 'Player', 'Hole', 'Score', 'Notes']);
  }
  var out = SpreadsheetApp.getActive().getSheetByName('Compare');
  if (!out) out = SpreadsheetApp.getActive().insertSheet('Compare');
  out.clear();
  if (lines.length === 1) lines.push([when, 'None', '', '', '', 'No differences']);
  out.getRange(1, 1, lines.length, lines[0].length).setValues(lines);
  var email = props.getProperty('COMPARE_EMAIL');
  var diffs = lines.length - 1;
  if (email && lines[1][1] !== 'None') {
    var body = lines.slice(1).map(function (line) { return line.slice(1).join(' · '); }).join('\n');
    MailApp.sendEmail(email, 'WGL shadow differences (' + diffs + ')', body);
  }
  return lines[1][1] === 'None' ? 0 : diffs;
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

Until `cardId` is filled on both workbooks, two saves of the same nine at different times will not pair, because Received differs. They show as one missing row and one extra row. Filling the trailing `cardId` column is what makes a replay of the same card match.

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

Leave `REQUIRE_PLAYER_CODE` off the original script for the whole beta. Phones stay in `wgl-data.json` until the cutover described in `apps-script-auth.md`.
