# Apps Script auth for player codes

v2 no longer reads phone numbers from `wgl-data.json`. Each person who signs in does it with the last 4 digits of their own phone on the `Roster` tab (`Player`, `Team`, `HCP`, `Phone`). That code is also their identity: after it matches, v2 knows their name and team and uses that name everywhere it used to ask them to pick one.

Someone without a phone never signs in. Another person in the group adds them to the card and enters their scores. The roster search still lists them.

Admin PINs stay off the client. `verifyAdmin` is unchanged: a salted hash in Script Properties, and a short-lived token.

Paste this into the Apps Script project. Do not commit the engine, a phone number, a code, or a PIN.

During the beta, paste the player-code check into the **v2 copy** of the script. The original script stays the official scorer and does not grow this gate. v2 still sends `playerCode` on the official post. The current engine ignores fields it does not read, so that extra field does not change official scoring. The shadow copy checks the code. See `v2/docs/shadow-script.md`.

The original app still reads phones from `wgl-data.json` and still posts scorecards with no code. Leave both of those working until v2 replaces it. On the shadow copy, `REQUIRE_PLAYER_CODE` can be `true`. Posts tagged `source: "orig-app"` skip the code check because the forwarder already proved they came from the official script. A v2 post must match a roster phone.

## Script Properties

Project Settings → Script properties. No shared passcode. Do not create `LEAGUE_PASSCODE_SALT` or `LEAGUE_PASSCODE_HASH`.

| Property | Value |
| --- | --- |
| `ADMIN_PIN_SALT` | A random string |
| `ADMIN_PIN_HASHES` | JSON object of admin name → SHA-256 hex of `salt + pin` |
| `ADMIN_TOKEN_SECRET` | Another random string, used only to sign admin tokens |
| `ROSTER_SHEET_ID` | The spreadsheet id, if `getActive()` is not the league file. Do not commit the id. |
| `REQUIRE_PLAYER_CODE` | `false` until cutover, then `true` |

`ADMIN_PIN_HASHES` matches today’s one-PIN-per-person list. Example shape only, not a real hash:

```json
{"Commissioner":"<sha256 hex>"}
```

Apps Script’s `CacheService` refuses a lifetime over 6 hours. The admin token below is an HMAC the script can check for 12 hours without storing it. Login lockouts use `CacheService` and stay inside that 6 hour cap.

## One-time setup

Phones already live on the `Roster` tab. Do not add a `Phones` sheet or a `Code` column. The code is only the last 4 digits of `Phone`.

Run `auditPlayerCodes` from the editor. It logs how many codes collide, and the names of players who cannot log in because they have no phone. It does not log a code or a phone number. Fix any duplicate last-4 before the beta group signs in. Leave players with no phone on the roster so they can still be added to a card.

Then run `setupAuthOnce` once, with the admin PINs only in a sheet you delete afterwards.

1. Make a temporary sheet `Auth Setup`.
2. Row 1 headers: `Name` and `PIN`.
3. Each following row is one admin. Example: column A is the person’s name, column B is that person’s PIN.
4. Run `setupAuthOnce`.
5. Delete the `Auth Setup` sheet.
6. Confirm Project Settings shows the hash properties and that the PIN cells are gone.

```javascript
function setupAuthOnce() {
  var sheet = SpreadsheetApp.getActive().getSheetByName('Auth Setup');
  if (!sheet) throw new Error('Add a temporary Auth Setup sheet first.');
  var values = sheet.getDataRange().getValues();
  var pinSalt = Utilities.getUuid();
  var hashes = {};
  for (var i = 1; i < values.length; i++) {
    var name = String(values[i][0] || '').trim();
    var pin = String(values[i][1] || '').trim();
    if (!name || !pin) continue;
    hashes[name] = sha256Hex_(pinSalt + pin);
  }
  if (!Object.keys(hashes).length) throw new Error('Put at least one admin name and PIN under the header row.');
  PropertiesService.getScriptProperties().setProperties({
    ADMIN_PIN_SALT: pinSalt,
    ADMIN_PIN_HASHES: JSON.stringify(hashes),
    ADMIN_TOKEN_SECRET: Utilities.getUuid() + Utilities.getUuid(),
    REQUIRE_PLAYER_CODE: 'false'
  });
  sheet.clear();
}

function auditPlayerCodes() {
  var rows = rosterRows_();
  var byCode = {};
  var cannot = [];
  rows.forEach(function (row) {
    if (!row.code) { cannot.push(row.player); return; }
    (byCode[row.code] = byCode[row.code] || []).push(row.player);
  });
  Logger.log('Players who cannot log in (no phone): ' + cannot.length);
  cannot.forEach(function (name) { Logger.log('Cannot log in: ' + name); });
  var dupes = 0;
  Object.keys(byCode).forEach(function (code) {
    if (byCode[code].length < 2) return;
    dupes++;
    Logger.log('Duplicate last-4, players: ' + byCode[code].join(', '));
  });
  Logger.log('Duplicate last-4 groups: ' + dupes);
}
```

## Shared helpers

```javascript
function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b);
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function hashesEqual_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function digits_(value) {
  return String(value || '').replace(/\D/g, '');
}

function rosterSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('ROSTER_SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName('Roster');
  if (!sheet) throw new Error('Roster tab is missing.');
  return sheet;
}

function headerIndex_(headers, name) {
  var want = String(name).toLowerCase();
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i] || '').trim().toLowerCase() === want) return i;
  }
  return -1;
}

function rosterRows_() {
  var values = rosterSheet_().getDataRange().getValues();
  if (!values.length) return [];
  var headers = values[0];
  var playerCol = headerIndex_(headers, 'Player');
  var teamCol = headerIndex_(headers, 'Team');
  var phoneCol = headerIndex_(headers, 'Phone');
  if (playerCol < 0 || phoneCol < 0) throw new Error('Roster needs Player and Phone headers.');
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var player = String(values[i][playerCol] || '').trim();
    if (!player) continue;
    var phoneDigits = digits_(values[i][phoneCol]);
    rows.push({
      player: player,
      team: teamCol < 0 ? '' : values[i][teamCol],
      phone: String(values[i][phoneCol] || '').trim(),
      code: phoneDigits.length >= 4 ? phoneDigits.slice(-4) : ''
    });
  }
  return rows;
}

function findPlayerByCode_(raw) {
  var want = digits_(raw);
  if (want.length < 4) return null;
  want = want.slice(-4);
  var matches = [];
  rosterRows_().forEach(function (row) {
    if (row.code === want) matches.push(row);
  });
  return matches.length === 1 ? matches[0] : null;
}

function phoneBook_() {
  var book = {};
  rosterRows_().forEach(function (row) {
    if (row.phone) book[row.player] = row.phone;
  });
  return book;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
```

Use the engine’s existing JSON response helper if it already has one. v2 expects `{ ok: true, ... }` or `{ ok: false, error: "..." }`.

`findPlayerByCode_` returns null when two players share a last-4, so a collision cannot sign anybody in. `auditPlayerCodes` is how Wes sees that before it happens. The duplicate log names the players and does not print the digits.

## login

Four digits is 10,000 guesses. Failed tries are counted in `CacheService`:

- Each `deviceId` from the phone gets 5 failures, then a 15 minute lock.
- All devices together get 30 failures in a clock minute. Past that, every try is refused until the next minute.

A wrong code, a lockout, and an unknown device all return the same error. The script does not say which one it was.

```javascript
function loginBlocked_(deviceId) {
  var cache = CacheService.getScriptCache();
  var minute = String(Math.floor(Date.now() / 60000));
  if (Number(cache.get('login-global-' + minute) || '0') >= 30) return true;
  if (deviceId && cache.get('login-lock-' + deviceId)) return true;
  return false;
}

function noteLoginFailure_(deviceId) {
  var cache = CacheService.getScriptCache();
  var minute = String(Math.floor(Date.now() / 60000));
  var globalKey = 'login-global-' + minute;
  cache.put(globalKey, String(Number(cache.get(globalKey) || '0') + 1), 120);
  if (!deviceId) return;
  var failKey = 'login-fail-' + deviceId;
  var fails = Number(cache.get(failKey) || '0') + 1;
  if (fails >= 5) {
    cache.put('login-lock-' + deviceId, '1', 15 * 60);
    cache.remove(failKey);
  } else {
    cache.put(failKey, String(fails), 15 * 60);
  }
}

function clearLoginFailures_(deviceId) {
  if (!deviceId) return;
  CacheService.getScriptCache().remove('login-fail-' + deviceId);
}

function login_(data) {
  var deviceId = String(data && data.deviceId || '');
  if (loginBlocked_(deviceId)) return { ok: false, error: 'That code didn\'t match.' };
  var found = findPlayerByCode_(data && data.code);
  if (!found) {
    noteLoginFailure_(deviceId);
    return { ok: false, error: 'That code didn\'t match.' };
  }
  clearLoginFailures_(deviceId);
  return { ok: true, player: found.player, team: found.team, phones: phoneBook_() };
}
```

In `doPost`, after the payload is parsed:

```javascript
if (data.type === 'login') return jsonOut_(login_(data));
if (data.type === 'verifyAdmin') return jsonOut_(verifyAdmin_(data));
```

There is no `getPhones` action. The phone book comes back with a successful login. v2 stores the player, the code, and the phone book on the device.

## Scorecard code

v2 adds `playerCode` on the scorecard JSON it already posts (`week`, `date`, `cardType`, `segments`, `cardId`). The code identifies who is submitting. The card still lists every player in the group, including people who have no phone and cannot sign in.

```javascript
function playerCodeBlock_(data) {
  var required = String(PropertiesService.getScriptProperties().getProperty('REQUIRE_PLAYER_CODE') || '').toLowerCase() === 'true';
  if (data && data.source === 'orig-app') return null;
  if (data && data.playerCode) {
    if (!findPlayerByCode_(data.playerCode)) {
      noteLoginFailure_(data.deviceId);
      return { ok: false, error: 'That code didn\'t match.' };
    }
    return null;
  }
  if (!required) return null;
  return { ok: false, error: 'That code didn\'t match.' };
}
```

```javascript
function handleScorecard(data) {
  var blocked = playerCodeBlock_(data);
  if (blocked) return blocked;
  // ...the rest of the existing function, unchanged
}
```

While `REQUIRE_PLAYER_CODE` is `false`:

- A post with no code is accepted, so the original app keeps working.
- A post that includes `playerCode`, which is every v2 scorecard, must match a roster phone.

After cutover, set the property to `true`. Then a missing code is rejected too.

Outing signup posts are not scorecards. This check does not apply to them.

## verifyAdmin

The PIN is checked on the server. The client receives a token and an expiry, never the stored hash. Future admin actions should call `adminFromToken_` and refuse the action when it returns an empty string. v2 has no admin screen yet; `v2/js/admin-auth.js` is the client that will send `{ type: 'verifyAdmin', pin }` and then `adminToken` on later posts.

```javascript
function verifyAdmin_(data) {
  var pin = String(data && data.pin || '');
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('ADMIN_PIN_SALT') || '';
  var secret = props.getProperty('ADMIN_TOKEN_SECRET') || '';
  var book = {};
  try { book = JSON.parse(props.getProperty('ADMIN_PIN_HASHES') || '{}'); } catch (err) { book = {}; }
  if (!pin || !salt || !secret) return { ok: false, error: 'That PIN didn\'t match.' };
  var hash = sha256Hex_(salt + pin);
  var admin = '';
  Object.keys(book).forEach(function (name) {
    if (!admin && hashesEqual_(book[name], hash)) admin = name;
  });
  if (!admin) return { ok: false, error: 'That PIN didn\'t match.' };
  var exp = Date.now() + 12 * 60 * 60 * 1000;
  var body = admin + '|' + exp;
  var sig = sha256Hex_(secret + '|' + body);
  var token = Utilities.base64EncodeWebSafe(body) + '.' + sig;
  return { ok: true, token: token, admin: admin, expiresAt: exp };
}

function adminFromToken_(token) {
  var secret = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN_SECRET') || '';
  var parts = String(token || '').split('.');
  if (parts.length !== 2 || !secret) return '';
  var body = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  if (!hashesEqual_(sha256Hex_(secret + '|' + body), parts[1])) return '';
  var bits = body.split('|');
  var exp = Number(bits.pop());
  if (!exp || Date.now() > exp) return '';
  return bits.join('|');
}
```

An admin-only handler starts with:

```javascript
var admin = adminFromToken_(data && data.adminToken);
if (!admin) return { ok: false, error: 'Admin sign-in expired. Enter the PIN again.' };
```

## Rollout

1. Run `auditPlayerCodes`. Fix duplicate last-4s. Players with no phone stay on `Roster` and are listed as cannot log in. Leave `wgl-data.json` as it is, phones included, until cutover.
2. Paste the helpers, `login`, and `playerCodeBlock_`. Set `REQUIRE_PLAYER_CODE` to `false`. Deploy a new web app version of the shadow script.
3. Ship this v2 change. The first screen asks for the last 4 digits. A match shows “Welcome” and that player’s name. The phone book and the code stay on the device. A scorecard sends `playerCode`. The original app still reads phones from `wgl-data.json` and still posts cards with no code.
4. Cutover, only when v2 is the app in use: set `REQUIRE_PLAYER_CODE` to `true`, then remove `phone` from every player in `wgl-data.json`. Do not remove those phones earlier. The original roster would go blank.
5. After cutover, stop writing `phone` when the root admin page publishes. That edit is in `wgl-admin.html`, which this pull request does not change.

## Still public

The PINs in root `wgl-admin.html` are still in the page source. v2 does not ship an admin screen, and this change does not edit that file. They stay visible until a v2 admin screen checks `verifyAdmin`, or until that page is edited to stop embedding them.
