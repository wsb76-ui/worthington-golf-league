// Hiland green survey used by the live rangefinder (Garmin GLO 2, 2026-07-19).
// f front, c center, r back, l left, rt right. e is green elevation in feet.
// Hole 11 also keeps the 2027 green as *b points; the in-play green is f/c/r.
// Pars are not stored here. They live in course.js and match the live card.

export const GREENS = {
  1:{f:[40.883456,-79.811061],c:[40.883358,-79.811058],r:[40.883247,-79.811053],rt:[40.883358,-79.811177],l:[40.883337,-79.810930],e:1374,ee:{l:1374.3,r:1374.3,c:1372.7,f:1372.4}},
  2:{f:[40.881382,-79.810896],c:[40.881279,-79.810925],r:[40.881171,-79.810914],rt:[40.881273,-79.811010],l:[40.881289,-79.810839],e:1351,ee:{f:1350.0,l:1353.7,r:1350.1,c:1351.0,rt:1350.7}},
  3:{f:[40.882251,-79.811561],c:[40.882359,-79.811553],r:[40.882447,-79.811588],rt:[40.882372,-79.811447],l:[40.882334,-79.811630],e:1367,ee:{l:1360.2,f:1363.8,c:1366.8,r:1369.8,rt:1371.1}},
  4:{f:[40.885704,-79.811864],c:[40.885835,-79.811874],r:[40.885952,-79.811876],rt:[40.885848,-79.811774],l:[40.885830,-79.811969],e:1373,ee:{f:1369.8,rt:1372.7,c:1372.0,l:1375.3,r:1376.3}},
  5:{f:[40.882645,-79.812263],c:[40.882469,-79.812276],r:[40.882343,-79.812270],rt:[40.882437,-79.812360],l:[40.882449,-79.812173],e:1339,ee:{f:1327.3,c:1339.2,rt:1338.3,r:1339.9,l:1338.6}},
  6:{f:[40.879461,-79.812466],c:[40.879420,-79.812584],r:[40.879328,-79.812674],rt:[40.879479,-79.812656],l:[40.879346,-79.812507],e:1309,ee:{f:1300.2,l:1303.1,c:1312.0,r:1311.0,rt:1309.4}},
  7:{f:[40.883623,-79.813058],c:[40.883708,-79.813070],r:[40.883813,-79.813066],rt:[40.883726,-79.812948],l:[40.883715,-79.813181],e:1360,ee:{rt:1352.0,f:1357.6,l:1360.2,r:1363.2,c:1360.9}},
  8:{f:[40.886142,-79.813231],c:[40.886270,-79.813217],r:[40.886399,-79.813207],rt:[40.886265,-79.813089],l:[40.886289,-79.813348],e:1365,ee:{rt:1367.5,c:1367.8,r:1360.2,l:1361.9,f:1365.2}},
  9:{f:[40.886654,-79.811050],c:[40.886664,-79.810942],r:[40.886667,-79.810806],rt:[40.886508,-79.810937],l:[40.886783,-79.810904],e:1365,ee:{f:1354.3,l:1362.2,r:1365.5,c:1365.5,rt:1365.2}},
  10:{f:[40.882063,-79.809924],c:[40.881932,-79.809937],r:[40.881831,-79.809942],rt:[40.881916,-79.810063],l:[40.881927,-79.809849],e:1320,ee:{f:1325.0,c:1320.7,r:1314.7,l:1317.5,rt:1319.5}},
  11:{f:[40.879182,-79.811157],c:[40.879003,-79.811256],r:[40.878914,-79.811393],rt:[40.879057,-79.811339],l:[40.878976,-79.811202],
      fb:[40.878513,-79.811797],cb:[40.878391,-79.811885],rb:[40.878274,-79.811964],rtb:[40.878424,-79.811955],lb:[40.878354,-79.811807],e:1344,ee:{f:1379.0,rt:1349.0,c:1343.8,l:1336.3,r:1330.7}},
  12:{f:[40.878785,-79.808851],c:[40.878756,-79.808751],r:[40.878692,-79.808645],rt:[40.878697,-79.808802],l:[40.878815,-79.808653],e:1303,ee:{rt:1298.6,r:1300.9,l:1303.1,c:1306.8,f:1305.8}},
  13:{f:[40.880099,-79.809841],c:[40.880156,-79.809937],r:[40.880234,-79.810009],rt:[40.880213,-79.809900],l:[40.880097,-79.809988],e:1334,ee:{f:1334.0,l:1339.9,c:1336.3,r:1330.4,rt:1329.1}},
  14:{f:[40.880882,-79.806277],c:[40.880802,-79.806164],r:[40.880704,-79.806087],rt:[40.880746,-79.806233],l:[40.880839,-79.806105],e:1314,ee:{l:1312.3,r:1311.0,rt:1314.6,c:1314.0,f:1316.3}},
  15:{f:[40.882740,-79.806516],c:[40.882817,-79.806591],r:[40.882910,-79.806627],rt:[40.882884,-79.806491],l:[40.882732,-79.806681],e:1331,ee:{f:1323.8,rt:1325.5,r:1330.7,c:1333.0,l:1331.0}},
  16:{f:[40.882426,-79.808887],c:[40.882390,-79.808990],r:[40.882349,-79.809128],rt:[40.882462,-79.809010],l:[40.882329,-79.808948],e:1346,ee:{f:1344.2,l:1345.8,r:1347.1,c:1347.4,rt:1343.5}},
  17:{f:[40.883468,-79.807968],c:[40.883489,-79.807868],r:[40.883504,-79.807739],rt:[40.883412,-79.807845],l:[40.883581,-79.807891],e:1329,ee:{rt:1332.3,r:1328.7,l:1328.1,c:1329.4,f:1330.7}},
  18:{f:[40.885923,-79.809815],c:[40.885977,-79.809888],r:[40.886044,-79.809892],rt:[40.885980,-79.809767],l:[40.885939,-79.810003],e:1353,ee:{f:1354.0,rt:1351.7,r:1353.0,c:1350.7,l:1354.7}}
};

export function haversineYards(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.09361);
}

// Front is the nearest of the front, left, and right edges. Same rule as the live app.
export function yardages(green, lat, lon) {
  if (!green || lat == null || lon == null) return null;
  const edges = [green.f, green.l, green.rt].filter(Boolean);
  return {
    front: Math.min(...edges.map(e => haversineYards(lat, lon, e[0], e[1]))),
    center: haversineYards(lat, lon, green.c[0], green.c[1]),
    back: haversineYards(lat, lon, green.r[0], green.r[1])
  };
}

let topoSeq = 0;

function det3(m) {
  return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
    - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
}

// Top-down green from the four edge points and a plane through the surveyed
// elevations. The arrow points downhill. Five points show the overall slope.
export function greenTopo(g) {
  const keys = ['f', 'rt', 'r', 'l'];
  if (!g || !g.ee || !g.c || keys.some(k => !g[k])) return '';
  const lat0 = g.c[0];
  const mPerLat = 110540;
  const mPerLon = 111320 * Math.cos(lat0 * Math.PI / 180);
  const P = {};
  for (const k of ['f', 'rt', 'r', 'l', 'c']) {
    if (!g[k]) continue;
    P[k] = [(g[k][1] - g.c[1]) * mPerLon, (g[k][0] - g.c[0]) * mPerLat];
  }
  const ang = Math.atan2(P.r[1] - P.f[1], P.r[0] - P.f[0]) - Math.PI / 2;
  const rot = ([x, y]) => [x * Math.cos(-ang) - y * Math.sin(-ang), x * Math.sin(-ang) + y * Math.cos(-ang)];
  const Q = {};
  for (const k of Object.keys(P)) {
    const r = rot(P[k]);
    Q[k] = [r[0], -r[1]];
  }
  const pts = Object.keys(Q).filter(k => g.ee[k] != null).map(k => [Q[k][0], Q[k][1], g.ee[k]]);
  if (pts.length < 3) return '';
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sxz = 0, syz = 0, sz = 0;
  for (const [x, y, z] of pts) {
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sxz += x * z; syz += y * z; sz += z;
  }
  const n = pts.length;
  const M = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
  const V = [sxz, syz, sz];
  const D = det3(M);
  if (!D) return '';
  const replace = (col, values) => M.map((row, r) => row.map((cell, j) => j === col ? values[r] : cell));
  const A = det3(replace(0, V)) / D;
  const B = det3(replace(1, V)) / D;
  const C = det3(replace(2, V)) / D;
  const gradeFtPerM = Math.hypot(A, B);
  const gradePct = gradeFtPerM / 3.28084 * 100;
  const xs = keys.map(k => Q[k][0]);
  const ys = keys.map(k => Q[k][1]);
  const minX = Math.min(...xs) - 4;
  const maxX = Math.max(...xs) + 4;
  const minY = Math.min(...ys) - 4;
  const maxY = Math.max(...ys) + 4;
  const W = 280;
  const H = 190;
  const sc = Math.min(W / (maxX - minX), H / (maxY - minY));
  const tx = ([x, y]) => [
    (x - minX) * sc + (W - (maxX - minX) * sc) / 2,
    (y - minY) * sc + (H - (maxY - minY) * sc) / 2
  ];
  const cc = tx(Q.c);
  const O = keys.map(k => tx(Q[k]));
  let path = 'M ' + O[0][0].toFixed(1) + ' ' + O[0][1].toFixed(1);
  for (let i = 0; i < O.length; i++) {
    const p0 = O[(i - 1 + O.length) % O.length];
    const p1 = O[i];
    const p2 = O[(i + 1) % O.length];
    const p3 = O[(i + 2) % O.length];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 5, p1[1] + (p2[1] - p0[1]) / 5];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 5, p2[1] - (p3[1] - p1[1]) / 5];
    path += ' C ' + c1[0].toFixed(1) + ' ' + c1[1].toFixed(1) + ', ' + c2[0].toFixed(1) + ' ' + c2[1].toFixed(1) + ', ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
  }
  path += ' Z';
  const zs = pts.map(p => A * p[0] + B * p[1] + C);
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);
  const span = zMax - zMin;
  const step = span > 6 ? Math.ceil(span / 6) : 1;
  const clip = 'gclip' + (++topoSeq);
  let contours = '';
  if (span >= 1 && gradeFtPerM > 0.001) {
    for (let level = Math.ceil(zMin); level <= Math.floor(zMax); level += step) {
      const gx = A / gradeFtPerM;
      const gy = B / gradeFtPerM;
      const px = -gy;
      const py = gx;
      const d = (level - C) / gradeFtPerM;
      const R = 200;
      const a = tx([gx * d - px * R, gy * d - py * R]);
      const b = tx([gx * d + px * R, gy * d + py * R]);
      contours += '<line x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '" stroke="rgba(255,255,255,.5)" stroke-width="1" stroke-dasharray="1 3"/>';
    }
  }
  let arrow = '';
  if (gradeFtPerM > 0.001) {
    const dx = -A / gradeFtPerM;
    const dy = -B / gradeFtPerM;
    const len = 26;
    arrow = '<line x1="' + cc[0].toFixed(1) + '" y1="' + cc[1].toFixed(1) + '" x2="' + (cc[0] + dx * len).toFixed(1) + '" y2="' + (cc[1] + dy * len).toFixed(1) + '" stroke="#fff" stroke-width="2.5" marker-end="url(#ah' + clip + ')"/>';
  }
  const yd = (a, b) => Math.round(Math.hypot(Q[a][0] - Q[b][0], Q[a][1] - Q[b][1]) * 1.09361);
  const gradeTxt = gradePct > 10 ? '10%+ (rough GPS est.)' : gradePct.toFixed(1) + '% grade';
  return '<svg viewBox="0 0 280 210" class="green-topo" role="img" aria-label="Green slope">'
    + '<defs><marker id="ah' + clip + '" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#fff"/></marker>'
    + '<clipPath id="' + clip + '"><path d="' + path + '"/></clipPath></defs>'
    + '<g transform="translate(0,12)">'
    + '<path d="' + path + '" fill="#3a7d44" stroke="#a5d6a7" stroke-width="2"/>'
    + '<g clip-path="url(#' + clip + ')">' + contours + '</g>'
    + arrow
    + '<circle cx="' + cc[0].toFixed(1) + '" cy="' + cc[1].toFixed(1) + '" r="3" fill="#fff"/>'
    + '<text x="140" y="4" text-anchor="middle" font-size="9" fill="currentColor" opacity=".55">BACK · ' + yd('f', 'r') + ' yds deep · ' + yd('l', 'rt') + ' yds wide</text>'
    + '<text x="140" y="204" text-anchor="middle" font-size="9" fill="currentColor" opacity=".55">FRONT · arrow = downhill · ' + gradeTxt + '</text>'
    + '</g></svg>';
}

export function playsLike(green, altMeters, centerYds) {
  if (!green || green.e == null || altMeters == null || centerYds == null) return null;
  const deltaFt = Math.round((green.e - altMeters * 3.28084) / 5) * 5;
  const adj = Math.round(deltaFt / 3);
  return { deltaFt, adj, plays: centerYds + adj };
}
