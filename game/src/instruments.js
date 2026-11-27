/** Illuminated physical cockpit avionics: attitude indicator, HSI radar, segmented gauges, and PFD tapes. */
import { RUNWAY } from './world.js';

const FONT = 'ui-monospace, Menlo, Consolas, monospace';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function box(c, x, y, w, h, f, s, lw = 1.4, r = 0) {
  c.beginPath();
  if (r) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  if (f) { c.fillStyle = f; c.fill(); }
  if (s) { c.strokeStyle = s; c.lineWidth = lw; c.stroke(); }
}

function txt(c, s, x, y, col, sz = 11, al = 'center') {
  c.fillStyle = col;
  c.font = `bold ${sz}px ${FONT}`;
  c.textAlign = al;
  c.textBaseline = 'middle';
  c.fillText(s, x, y);
}

function seg(c, x1, y1, x2, y2, col, lw = 1.4) {
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

export function drawHeadingTape(c, cx, topY, w, hdg, tgt) {
  const h = 30;
  const x0 = cx - w * 0.5;
  const k = 3.0;
  const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  c.save();
  box(c, x0, topY, w, h, 'rgba(7,15,26,.82)', 'rgba(72,152,224,.78)', 1.4, 4);
  c.save();
  c.beginPath();
  c.rect(x0 + 4, topY + 1, w - 8, h - 2);
  c.clip();
  for (let d = Math.floor(hdg / 5) * 5 - 55; d <= hdg + 55; d += 5) {
    const tx = cx + (((d - hdg + 540) % 360) - 180) * k;
    const n = ((d % 360) + 360) % 360;
    const m = n % 10 === 0;
    seg(c, tx, topY + h - (m ? 9 : 5), tx, topY + h - 1, m ? '#8fd8ff' : '#4a7ba8', m ? 1.4 : 1);
    if (n % 15 === 0 && Math.abs(tx - cx) > 34) {
      txt(c, card[n] || String(n).padStart(3, '0'), tx, topY + 9, n ? '#d6eeff' : '#ff704d', 10);
    }
  }
  if (tgt !== null) {
    const bx = clamp(cx + (((tgt - hdg + 540) % 360) - 180) * k, x0 + 10, x0 + w - 10);
    c.fillStyle = '#3eff9e';
    c.beginPath();
    c.moveTo(bx, topY + h - 2);
    c.lineTo(bx - 4.5, topY + h - 9);
    c.lineTo(bx + 4.5, topY + h - 9);
    c.fill();
  }
  c.restore();
  box(c, cx - 26, topY + 2, 52, 18, '#081728', '#68d4ff', 1.4, 3);
  txt(c, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, topY + 11.5, '#fff', 12);
  c.restore();
}

export function drawPitchLadderHorizon(c, cx, cy, w, h, pitch, roll) {
  c.save();
  c.beginPath();
  c.rect(cx - w * 0.5, cy - h * 0.5, w, h);
  c.clip();
  c.translate(cx, cy);
  c.rotate(-roll);
  const pxRad = 220;
  const py = pitch * pxRad;
  seg(c, -166, py, -118, py, 'rgba(92,248,198,.50)', 1.5);
  seg(c, 118, py, 166, py, 'rgba(92,248,198,.50)', 1.5);
  for (const deg of [-20, -10, -5, 5, 10, 20]) {
    const ry = py - (deg * Math.PI * pxRad) / 180;
    const neg = deg < 0;
    const col = neg ? 'rgba(255,208,117,.74)' : 'rgba(148,236,255,.74)';
    c.strokeStyle = col;
    c.lineWidth = 1.3;
    c.setLineDash(neg ? [4, 3] : []);
    c.beginPath();
    c.moveTo(-142, ry); c.lineTo(-118, ry); c.lineTo(-118, ry + (neg ? -4 : 4));
    c.moveTo(142, ry); c.lineTo(118, ry); c.lineTo(118, ry + (neg ? -4 : 4));
    c.stroke();
    c.setLineDash([]);
    txt(c, String(Math.abs(deg)), -146, ry, col, 9.5, 'right');
    txt(c, String(Math.abs(deg)), 146, ry, col, 9.5, 'left');
  }
  c.restore();
  c.save();
  const arcR = 112;
  const ptrA = -Math.PI * 0.5 - roll;
  c.strokeStyle = 'rgba(116,226,255,.36)';
  c.lineWidth = 1.3;
  c.beginPath();
  c.arc(cx, cy, arcR, -Math.PI * 0.68, -Math.PI * 0.32);
  c.stroke();
  c.fillStyle = '#ffd43b';
  c.beginPath();
  c.arc(cx + Math.cos(ptrA) * (arcR - 4), cy + Math.sin(ptrA) * (arcR - 4), 2.8, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

export function drawSideTape(c, x, cy, w, h, val, step, pxU, title, sub, warn, wCol, left, thr = 0) {
  const y0 = cy - h * 0.5;
  c.save();
  box(c, x, y0, w, h, 'rgba(7,15,26,.78)', warn ? wCol : 'rgba(66,144,216,.78)', 1.4, 4);
  c.save();
  c.beginPath();
  c.rect(x + 2, y0 + 18, w - 4, h - 42);
  c.clip();
  if (left) {
    c.fillStyle = 'rgba(235,55,42,.34)';
    c.fillRect(x + w - 7, cy + (val - 60) * pxU, 5, 220);
  }
  for (let v = Math.max(0, Math.floor(val / step) * step - step * 5); v <= val + step * 5; v += step) {
    const ty = cy - (v - val) * pxU;
    const maj = v % (step * 2) === 0;
    seg(c, left ? x + w - (maj ? 13 : 8) : x + 2, ty, left ? x + w - 2 : x + (maj ? 13 : 8), ty, (left ? v < 60 : v <= 50) ? '#ff8455' : '#8fd8ff', maj ? 1.4 : 1);
    if (maj) txt(c, String(v), left ? x + w - 16 : x + 16, ty, '#e8f5ff', 9.5, left ? 'right' : 'left');
  }
  c.restore();
  txt(c, title, x + w * 0.5, y0 + 10, '#7cc8ff', 10.5);
  box(c, x + 3, cy - 14, w - 6, 28, warn ? (left ? '#5a1010' : '#0b3822') : '#08192c', warn ? wCol : '#68d6ff', 1.7, 3);
  txt(c, left ? String(Math.round(val)).padStart(3, '0') : String(Math.round(val)), x + w * 0.5, cy + 0.5, '#fff', 16);
  if (left) {
    box(c, x + 6, y0 + h - 18, w - 12, 11, '#122840');
    box(c, x + 6, y0 + h - 18, (w - 12) * clamp(thr, 0, 1), 11, '#ffbe2e');
  }
  txt(c, sub, x + w * 0.5, y0 + h - 11.5, left ? '#fff' : warn ? '#ffd43b' : '#a7d7ff', left ? 8.5 : 9.5);
  c.restore();
}

function drawAttitudeIndicator(c, cx, cy, r, pitch, roll) {
  c.save();
  // Metallic outer instrument bezel
  c.beginPath(); c.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
  c.fillStyle = '#090e15'; c.fill();
  c.strokeStyle = '#4c6782'; c.lineWidth = 2; c.stroke();

  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  c.translate(cx, cy);
  c.rotate(-roll);
  const py = clamp(pitch, -0.58, 0.58) * (r * 1.45);
  const skyGrad = c.createLinearGradient(0, -r * 2, 0, py);
  skyGrad.addColorStop(0, '#0f4c92');
  skyGrad.addColorStop(1, '#3b9be3');
  c.fillStyle = skyGrad;
  c.fillRect(-r * 2, -r * 2.4, r * 4, r * 2.4 + py);

  const gndGrad = c.createLinearGradient(0, py, 0, r * 2);
  gndGrad.addColorStop(0, '#784822');
  gndGrad.addColorStop(1, '#321c0b');
  c.fillStyle = gndGrad;
  c.fillRect(-r * 2, py, r * 4, r * 2.4);

  seg(c, -r * 1.5, py, r * 1.5, py, '#ffffff', 1.6);
  for (const deg of [-20, -10, 10, 20]) {
    const dy = py - (deg * Math.PI * r * 1.45) / 180;
    const hw = Math.abs(deg) === 10 ? 8 : 13;
    seg(c, -hw, dy, hw, dy, 'rgba(255,255,255,0.82)', 1.2);
  }
  c.restore();

  // Fixed bank ticks + amber aircraft reference wings + subtle glass glint
  for (const aDeg of [-45, -30, 0, 30, 45]) {
    const a = (-90 + aDeg) * (Math.PI / 180);
    seg(c, cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4), cx + Math.cos(a) * r, cy + Math.sin(a) * r, aDeg === 0 ? '#ffd23b' : '#cbddee', 1.3);
  }
  c.strokeStyle = '#ffb81c'; c.lineWidth = 2.2;
  c.beginPath();
  c.moveTo(cx - 16, cy); c.lineTo(cx - 6, cy); c.lineTo(cx, cy + 4); c.lineTo(cx + 6, cy); c.lineTo(cx + 16, cy);
  c.stroke();
  c.fillStyle = '#ffd84d'; c.beginPath(); c.arc(cx, cy, 2.2, 0, Math.PI * 2); c.fill();

  const glare = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  glare.addColorStop(0, 'rgba(255,255,255,0.16)');
  glare.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  c.fillStyle = glare;
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  c.restore();
}

export function drawTacticalRadar(c, cx, cy, r, world, ac) {
  c.save();
  c.beginPath(); c.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
  c.fillStyle = '#070c12'; c.fill();
  c.strokeStyle = '#4c6782'; c.lineWidth = 2; c.stroke();

  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = '#03131d'; c.fill();
  c.strokeStyle = 'rgba(68,195,255,.22)'; c.lineWidth = 1;
  c.beginPath(); c.arc(cx, cy, r * 0.56, 0, Math.PI * 2); c.stroke();
  seg(c, cx - r + 2, cy, cx + r - 2, cy, 'rgba(68,195,255,.14)', 1);
  seg(c, cx, cy - r + 2, cx, cy + r - 2, 'rgba(68,195,255,.14)', 1);

  const s = r / 520, cosY = Math.cos(ac.yaw), sinY = Math.sin(ac.yaw);
  const p = (wx, wz) => {
    let rx = ((wx - ac.x) * cosY + (wz - ac.z) * sinY) * s;
    let ry = (-(wx - ac.x) * sinY + (wz - ac.z) * cosY) * s;
    const d = Math.hypot(rx, ry);
    if (d > r - 4) { rx *= (r - 4) / d; ry *= (r - 4) / d; }
    return [cx + rx, cy + ry];
  };
  const [lx, ly] = p(-45, 25);
  c.fillStyle = 'rgba(42,168,255,.52)'; c.beginPath(); c.arc(lx, ly, 4.5, 0, Math.PI * 2); c.fill();
  const [rx, ry] = p(RUNWAY.x, (RUNWAY.zStart + RUNWAY.zEnd) * 0.5);
  c.fillStyle = '#38f294'; c.fillRect(rx - 2.5, ry - 4, 5, 8);
  for (const f of world.fires) {
    if (f.extinguished) continue;
    const [fx, fy] = p(f.x, f.z);
    c.fillStyle = '#ff6a2b'; c.beginPath(); c.arc(fx, fy, 3.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffd43b'; c.lineWidth = 1.2; c.stroke();
  }
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 5); c.lineTo(cx - 4, cy + 4); c.lineTo(cx + 4, cy + 4); c.fill();
  c.restore();
}

export function drawSystemGauges(c, cx, bottomY, pW, pH, world, ac) {
  const px = cx - pW * 0.5;
  const py = bottomY - pH;
  const rR = Math.min(33, Math.floor(pH * 0.39));

  c.save();
  // Anodized gunmetal cockpit bezel
  const chassisGrad = c.createLinearGradient(px, py, px, py + pH);
  chassisGrad.addColorStop(0, 'rgba(18, 26, 36, 0.94)');
  chassisGrad.addColorStop(1, 'rgba(8, 13, 20, 0.95)');
  box(c, px, py, pW, pH, chassisGrad, '#3c5d80', 1.7, 7);
  box(c, px + 3, py + 3, pW - 6, pH - 6, 0, 'rgba(120,175,230,0.14)', 1, 5);

  // Corner hex bolts
  for (const [sx, sy] of [[px + 7, py + 7], [px + pW - 7, py + 7], [px + 7, py + pH - 7], [px + pW - 7, py + pH - 7]]) {
    c.fillStyle = '#384c61'; c.beginPath(); c.arc(sx, sy, 2, 0, Math.PI * 2); c.fill();
  }

  // Dual flight dials: Attitude Indicator + Tactical HSI Radar
  const dial1X = px + rR + 14;
  const dial2X = dial1X + rR * 2 + 12;
  drawAttitudeIndicator(c, dial1X, py + pH * 0.5, rR, ac.pitch, ac.roll);
  drawTacticalRadar(c, dial2X, py + pH * 0.5, rR, world, ac);

  // Segmented backlit digital bargraph meters
  const bx = dial2X + rR + 16;
  const lw = 140;
  const cw = (Math.max(170, px + pW - lw - 16 - bx) - 12) * 0.5;
  const wP = (ac.water / ac.maxWater) * 100;
  const fP = (ac.fuel / ac.maxFuel) * 100;
  const hP = (ac.hull / ac.maxHull) * 100;
  for (const [ci, ri, nm, pct, col, wn] of [
    [0, 0, 'FUEL', fP, fP < 25 ? '#ff7b36' : '#32e68c', fP < 25],
    [1, 0, 'WATER', wP, ac.isDropping ? '#7ef4ff' : '#26acff', wP < 15],
    [0, 1, 'HULL', hP, hP < 55 ? '#ff9d2e' : '#7ae858', hP < 55],
    [1, 1, 'THR', ac.throttle * 100, '#ffd03b', 0],
  ]) {
    const x = bx + ci * (cw + 12);
    const y = py + 11 + ri * 34;
    txt(c, nm, x, y + 6, wn ? '#ffb454' : '#8ed8ff', 9.5, 'left');
    txt(c, `${Math.round(pct)}%`, x + cw, y + 6, '#fff', 10, 'right');
    box(c, x, y + 14, cw, 12, '#06111c', wn ? '#ff8b38' : '#2f5980', 1, 2);
    const fillW = Math.max(0, (cw - 2) * clamp(pct / 100, 0, 1));
    if (fillW > 0) box(c, x + 1, y + 15, fillW, 10, col);
    for (let t = 1; t < 8; t++) seg(c, x + (cw * t) / 8, y + 14, x + (cw * t) / 8, y + 26, 'rgba(6,16,28,0.65)', 1);
  }

  // Physical backlit annunciator push-lenses
  const lx = px + pW - lw - 12;
  const kw = (lw - 6) * 0.5;
  for (const [ci, ri, lbl, act, bg, edge] of [
    [0, 0, 'STALL', ac.stallWarning, '#cf241b', '#ff7066'],
    [1, 0, 'HEAT', ac.heat > 0.25, '#cf5812', '#ffa147'],
    [0, 1, ac.isScooping ? 'SCOOP' : 'DROP', ac.isDropping || ac.isScooping, '#0f78b8', '#68e2ff'],
    [1, 1, 'FLARE', ac.flareCue, '#168548', '#4bff9e'],
  ]) {
    const x = lx + ci * (kw + 6);
    const y = py + 12 + ri * 32;
    box(c, x, y, kw, 27, act ? bg : '#0c1622', act ? edge : '#2b445e', act ? 1.6 : 1.1, 3);
    txt(c, lbl, x + kw * 0.5, y + 14, act ? '#fff' : '#4a6884', 9.5);
  }
  c.restore();
}

export function renderAvionicsInstruments(c, w, h, world, ac, t) {
  const tw = w < 960 ? 60 : 66;
  const th = clamp(h * 0.37, 136, 180);
  drawHeadingTape(c, w * 0.5, 10, clamp(w * 0.25, 240, 320), t.headingDeg, t.targetDeg);
  drawPitchLadderHorizon(c, w * 0.5, h * 0.44, 340, 146, ac.pitch, ac.roll);
  drawSideTape(c, 14, h * 0.49, tw, th, t.speedKnots, 10, 2.2, 'SPD KT', `THR ${Math.round(ac.throttle * 100)}%`, ac.stallWarning, '#ff4d42', 1, ac.throttle);
  drawSideTape(c, w - tw - 14, h * 0.49, tw, th, t.altFeet, 50, 0.45, 'ALT FT', `AGL ${Math.round(ac.agl * 3.28084)}`, ac.flareCue, '#35e88a', 0);
  drawSystemGauges(c, w * 0.5, h - 8, Math.min(688, w - tw * 2 - 42), clamp(Math.round(h * 0.18), 80, 86), world, ac);
}
