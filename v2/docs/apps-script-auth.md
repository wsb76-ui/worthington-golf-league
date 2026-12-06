# Apps Script auth for the league passcode

v2 no longer reads phone numbers from `wgl-data.json`. It asks for one shared league passcode, posts that code to the scoring engine, and keeps the returned phone book on the phone. A scorecard from v2 includes the same passcode. Admin PINs stay off the client: the script checks a salted hash and returns a short-lived token.

This file is the change to paste into the Apps Script project. Do not commit the engine, the hashes, the passcode, the PINs, or any phone numbers.

During the beta, paste this into the **v2 copy** of the script only. The original script stays the official scorer and does not grow a passcode gate. v2 still sends `passcode` on the official post; the current engine ignores fields it does not read, so that extra field does not change official scoring. The shadow copy is the one that checks it. See `v2/docs/shadow-script.md`.

The original app still reads phones from `wgl-data.json` and still posts scorecards with no passcode. Leave both of those working until v2 replaces it. On the shadow copy, `REQUIRE_SCORE_PASSCODE` can be `true` once the forwarder below is in place, because original-app copies are tagged `source: "orig-app"` and skip the passcode check. A v2 post must match.

## Script Properties

In the Apps Script project: Project Settings → Script properties. Add these keys. Values are hex SHA-256 hashes and random salts, never the passcode or a PIN.

| Property | Value |
| --- | --- |
| `LEAGUE_PASSCODE_SALT` | Random string, at least 16 characters |
| `LEAGUE_PASSCODE_HASH` | SHA-256 hex of `salt + passcode` |
| `ADMIN_PIN_SALT` | A different random string |
| `ADMIN_PIN_HASHES` | JSON object of admin name → SHA-256 hex of `salt + pin` |
| `ADMIN_TOKEN_SECRET` | Another random string, used only to sign admin tokens |
| `ROSTER_SHEET_ID` | The spreadsheet id the engine already uses, if `getActive()` is not that file |
| `REQUIRE_SCORE_PASSCODE` | `false` until cutover, then `true` |

`ADMIN_PIN_HASHES` matches today’s one-PIN-per-person list. Example shape only, not a real hash:

```json
{"Commissioner":"<sha256 hex>"}
```

Apps Script’s `CacheService` refuses a lifetime over 6 hours. The token below is an HMAC the script can check for 12 hours without storing it.

## One-time setup

Add a sheet named `Phones` on the league spreadsheet. Row 1 is `Name` and `Phone`. Each following row is one player, with the same spelling the roster uses. This sheet is the private phone list. It is not published.

Then run this once from the script editor, with the plaintext only in a sheet you delete afterwards. Do not save the plaintext into the script.

1. Make a temporary sheet `Auth Setup`.
2. Put the league passcode in `A1`.
3. Put each admin on the next rows: name in column A, PIN in column B. Example: `A2` = the person’s name, `B2` = that person’s PIN.
4. Run `setupAuthOnce`.
5. Delete the `Auth Setup` sheet.
6. Confirm Project Settings shows the hash properties and that `A1` is gone.

```javascript
function setupAuthOnce() {
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName('Auth Setup');
  if (!sheet) throw new Error('Add a temporary Auth Setup sheet first.');
  var values = sheet.getDataRange().getValues();
  var passcode = String(values[0][0] || '').trim();
  if (!passcode) throw new Error('Put the league passcode in Auth Setup!A1.');
  var passSalt = Utilities.getUuid();
  var pinSalt = Utilities.getUuid();
  var hashes = {};
  for (var i = 1; i < values.length; i++) {
    var name = String(values[i][0] || '').trim();
    var pin = String(values[i][1] || '').trim();
    if (!name || !pin) continue;
    hashes[name] = sha256Hex_(pinSalt + pin);
  }
  if (!Object.keys(hashes).length) throw new Error('Put at least one admin name and PIN under the passcode.');
  PropertiesService.getScriptProperties().setProperties({
    LEAGUE_PASSCODE_SALT: passSalt,
    LEAGUE_PASSCODE_HASH: sha256Hex_(passSalt + passcode),
    ADMIN_PIN_SALT: pinSalt,
    ADMIN_PIN_HASHES: JSON.stringify(hashes),
    ADMIN_TOKEN_SECRET: Utilities.getUuid() + Utilities.getUuid(),
    REQUIRE_SCORE_PASSCODE: 'false'
  });
  sheet.clear();
}
```

`sha256Hex_` and `hashesEqual_` are below. Paste them with the handlers.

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

function passcodeMatches_(passcode) {
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('LEAGUE_PASSCODE_SALT') || '';
  var expected = props.getProperty('LEAGUE_PASSCODE_HASH') || '';
  if (!salt || !expected || !passcode) return false;
  return hashesEqual_(sha256Hex_(salt + String(passcode)), expected);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
```

Use the engine’s existing JSON response helper if it already has one. The objects below are what v2 expects: `{ ok: true, ... }` or `{ ok: false, error: "..." }`.

## getPhones

In `doPost`, after the payload is parsed and before scorecard handling:

```javascript
if (data.type === 'getPhones') return jsonOut_(getPhones_(data));
if (data.type === 'verifyAdmin') return jsonOut_(verifyAdmin_(data));
```

```javascript
function phonesSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('ROSTER_SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName('Phones');
  if (!sheet) throw new Error('Add a Phones sheet with Name and Phone columns.');
  return sheet;
}

function getPhones_(data) {
  if (!passcodeMatches_(data && data.passcode)) {
    return { ok: false, error: 'That passcode didn\'t match.' };
  }
  var rows = phonesSheet_().getDataRange().getValues();
  var phones = {};
  for (var i = 1; i < rows.length; i++) {
    var name = String(rows[i][0] || '').trim();
    var phone = String(rows[i][1] || '').trim();
    if (name && phone) phones[name] = phone;
  }
  return { ok: true, phones: phones };
}
```

A wrong code returns `ok: false`. v2 shows “That passcode didn’t match. Try again.” and does not cache it.

## Scorecard passcode

v2 adds `passcode` on the scorecard JSON it already posts (`week`, `date`, `cardType`, `segments`, `cardId`). Call this at the top of `handleScorecard` and return its object instead of saving when it is not null.

```javascript
function scorePasscodeBlock_(data) {
  var required = String(PropertiesService.getScriptProperties().getProperty('REQUIRE_SCORE_PASSCODE') || '').toLowerCase() === 'true';
  if (data && data.passcode) {
    if (!passcodeMatches_(data.passcode)) return { ok: false, error: 'That passcode didn\'t match.' };
    return null;
  }
  // The original app posts no passcode. Allow that until cutover.
  if (!required) return null;
  return { ok: false, error: 'Enter the league passcode.' };
}
```

```javascript
function handleScorecard(data) {
  var blocked = scorePasscodeBlock_(data);
  if (blocked) return blocked;
  // ...the rest of the existing function, unchanged
}
```

While `REQUIRE_SCORE_PASSCODE` is `false`:

- A post with no passcode is accepted, so the original app keeps working.
- A post that includes a passcode, which is every v2 scorecard, must match.

After cutover, set the property to `true`. Then a missing passcode is rejected too.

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

Do these in order. Skipping ahead takes phones off the original app, or rejects its scorecards, before v2 is the app people open.

1. Add the `Phones` sheet and fill it from the current roster. Leave `wgl-data.json` as it is, phones included.
2. Paste the helpers and the three handlers. Set `REQUIRE_SCORE_PASSCODE` to `false`. Deploy a new web app version.
3. Ship this v2 change. v2 asks for the passcode, caches phones on the device, and sends the passcode with a scorecard. The original app still reads phones from `wgl-data.json` and still posts cards with no passcode.
4. Tell the league the passcode. Each phone enters it once. Wrong code shows an error and stores nothing. Settings can replace or clear it.
5. Cutover, only when v2 is the app in use: set `REQUIRE_SCORE_PASSCODE` to `true`, then remove `phone` from every player in `wgl-data.json`. Do not remove those phones earlier. The original roster would go blank.
6. After cutover, stop writing `phone` when the root admin page publishes. That edit is in `wgl-admin.html`, which this pull request does not change. Until that edit, a later admin publish can put phones back into the public file.

## Still public

The PINs in root `wgl-admin.html` are still in the page source. v2 does not ship an admin screen, and this change does not edit that file. They stay visible until a v2 admin screen checks `verifyAdmin`, or until that page is edited to stop embedding them. The hashes in Script Properties are the copy the new check uses. Removing the PINs from the HTML is a separate edit Wes makes by hand.
