import { RUNWAY } from './world.js';

const FONT = 'ui-monospace, Menlo, Consolas, monospace';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function box(c, x, y, w, h, f, s, lw = 1.5, r = 0) {
  c.beginPath(); if (r) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  if (f) { c.fillStyle = f; c.fill(); } if (s) { c.strokeStyle = s; c.lineWidth = lw; c.stroke(); }
}

function txt(c, s, x, y, col, sz = 11, al = 'center') {
  c.fillStyle = col; c.font = `bold ${sz}px ${FONT}`; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(s, x, y);
}

function seg(c, x1, y1, x2, y2, col, lw = 1.4) {
  c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}

export function drawHeadingTape(c, cx, topY, w, hdg, tgt) {
  const h = 34, x0 = cx - w * 0.5, k = 3.1, card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  c.save(); box(c, x0, topY, w, h, 'rgba(6,15,28,.85)', '#3d8ad4', 1.5, 4);
  c.save(); c.beginPath(); c.rect(x0 + 4, topY + 1, w - 8, h - 2); c.clip();
  for (let d = Math.floor(hdg / 5) * 5 - 55; d <= hdg + 55; d += 5) {
    const tx = cx + (((d - hdg + 540) % 360) - 180) * k, n = ((d % 360) + 360) % 360, m = n % 10 === 0;
    seg(c, tx, topY + h - (m ? 10 : 6), tx, topY + h - 1, m ? '#8fd8ff' : '#4a7ba8', m ? 1.5 : 1);
    if (n % 15 === 0 && Math.abs(tx - cx) > 34) txt(c, card[n] || String(n).padStart(3, '0'), tx, topY + 9, n ? '#d6eeff' : '#ff704d', 10);
  }
  if (tgt !== null) {
    const bx = clamp(cx + (((tgt - hdg + 540) % 360) - 180) * k, x0 + 10, x0 + w - 10);
    c.fillStyle = '#3eff9e'; c.beginPath(); c.moveTo(bx, topY + h - 2); c.lineTo(bx - 5, topY + h - 10); c.lineTo(bx + 5, topY + h - 10); c.fill();
  }
  c.restore(); box(c, cx - 28, topY + 2, 56, 20, '#071526', '#63d2ff', 1.5, 3);
  txt(c, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, topY + 12, '#fff', 13); c.restore();
}

export function drawPitchLadderHorizon(c, cx, cy, w, h, pitch, roll) {
  c.save(); c.beginPath(); c.rect(cx - w * 0.5, cy - h * 0.5, w, h); c.clip();
  c.translate(cx, cy); c.rotate(-roll);
  const pxRad = 225, py = pitch * pxRad;
  seg(c, -158, py, -100, py, 'rgba(72,240,195,.62)', 1.7); seg(c, 100, py, 158, py, 'rgba(72,240,195,.62)', 1.7);
  for (const deg of [-20, -10, -5, 5, 10, 20]) {
    const ry = py - (deg * Math.PI * pxRad) / 180, neg = deg < 0, col = neg ? '#ffd075' : '#9beeff';
    c.strokeStyle = col; c.lineWidth = 1.4; c.setLineDash(neg ? [4, 3] : []);
    c.beginPath(); c.moveTo(-124, ry); c.lineTo(-100, ry); c.lineTo(-100, ry + (neg ? -5 : 5));
    c.moveTo(124, ry); c.lineTo(100, ry); c.lineTo(100, ry + (neg ? -5 : 5)); c.stroke(); c.setLineDash([]);
    txt(c, String(Math.abs(deg)), -128, ry, col, 10, 'right'); txt(c, String(Math.abs(deg)), 128, ry, col, 10, 'left');
  }
  c.restore(); c.save();
  const arcR = Math.min(w, h) * 0.47, ptrA = -Math.PI * 0.5 - roll;
  c.strokeStyle = 'rgba(110,222,255,.42)'; c.lineWidth = 1.4;
  c.beginPath(); c.arc(cx, cy, arcR, -Math.PI * 0.70, -Math.PI * 0.30); c.stroke();
  c.fillStyle = '#ffd43b'; c.beginPath(); c.arc(cx + Math.cos(ptrA) * (arcR - 5), cy + Math.sin(ptrA) * (arcR - 5), 3.2, 0, Math.PI * 2); c.fill();
  c.restore();
}

export function drawSideTape(c, x, cy, w, h, val, step, pxU, title, sub, warn, wCol, left, thr = 0) {
  const y0 = cy - h * 0.5;
  c.save(); box(c, x, y0, w, h, 'rgba(6,15,28,.82)', warn ? wCol : '#3a84cc', 1.5, 4);
  c.save(); c.beginPath(); c.rect(x + 2, y0 + 18, w - 4, h - 42); c.clip();
  if (left) { c.fillStyle = 'rgba(235,55,42,.35)'; c.fillRect(x + w - 8, cy + (val - 60) * pxU, 6, 220); }
  for (let v = Math.max(0, Math.floor(val / step) * step - step * 5); v <= val + step * 5; v += step) {
    const ty = cy - (v - val) * pxU, maj = v % (step * 2) === 0;
    seg(c, left ? x + w - (maj ? 14 : 9) : x + 2, ty, left ? x + w - 2 : x + (maj ? 14 : 9), ty, (left ? v < 60 : v <= 50) ? '#ff8455' : '#8fd8ff', maj ? 1.5 : 1);
    if (maj) txt(c, String(v), left ? x + w - 17 : x + 17, ty, '#e8f5ff', 10, left ? 'right' : 'left');
  }
  c.restore(); txt(c, title, x + w * 0.5, y0 + 10, '#7cc8ff', 10);
  box(c, x + 4, cy - 13, w - 8, 26, warn ? (left ? '#5a1010' : '#0b3822') : '#08192c', warn ? wCol : '#65d6ff', 1.6, 3);
  txt(c, left ? String(Math.round(val)).padStart(3, '0') : String(Math.round(val)), x + w * 0.5, cy, '#fff', 15);
  if (left) { box(c, x + 6, y0 + h - 18, w - 12, 11, '#132a44'); box(c, x + 6, y0 + h - 18, (w - 12) * clamp(thr, 0, 1), 11, '#ffbe2e'); }
  txt(c, sub, x + w * 0.5, y0 + h - 11.5, left ? '#fff' : (warn ? '#ffd43b' : '#a7d7ff'), left ? 9 : 10); c.restore();
}

export function drawTacticalRadar(c, cx, cy, r, world, ac) {
  c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = '#04121b'; c.fill(); c.strokeStyle = '#3da0e8'; c.lineWidth = 1.8; c.stroke();
  c.beginPath(); c.arc(cx, cy, r * 0.55, 0, Math.PI * 2); c.strokeStyle = 'rgba(72,205,255,.25)'; c.lineWidth = 1; c.stroke();
  const s = r / 520, cosY = Math.cos(ac.yaw), sinY = Math.sin(ac.yaw);
  const p = (wx, wz) => {
    let rx = ((wx - ac.x) * cosY + (wz - ac.z) * sinY) * s, ry = (-(wx - ac.x) * sinY + (wz - ac.z) * cosY) * s, d = Math.hypot(rx, ry);
    if (d > r - 4) { rx *= (r - 4) / d; ry *= (r - 4) / d; } return [cx + rx, cy + ry];
  };
  const [lx, ly] = p(-45, 25); c.fillStyle = 'rgba(42,168,255,.5)'; c.beginPath(); c.arc(lx, ly, 4.5, 0, Math.PI * 2); c.fill();
  const [rx, ry] = p(RUNWAY.x, (RUNWAY.zStart + RUNWAY.zEnd) * 0.5); c.fillStyle = '#38f294'; c.fillRect(rx - 2.5, ry - 4, 5, 8);
  for (const f of world.fires) if (!f.extinguished) {
    const [fx, fy] = p(f.x, f.z); c.fillStyle = '#ff6a2b'; c.beginPath(); c.arc(fx, fy, 3.6, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#ffd43b'; c.stroke();
  }
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 5); c.lineTo(cx - 4, cy + 4); c.lineTo(cx + 4, cy + 4); c.fill(); c.restore();
}

export function drawSystemGauges(c, cx, bottomY, pW, pH, world, ac) {
  const px = cx - pW * 0.5, py = bottomY - pH, rR = Math.min(33, Math.floor(pH * 0.4));
  c.save(); box(c, px, py, pW, pH, 'rgba(6,14,24,.88)', '#3a7ec2', 1.8, 6);
  drawTacticalRadar(c, px + rR + 12, py + pH * 0.5, rR, world, ac);
  const bx = px + rR * 2 + 28, lw = 136, cw = (Math.max(180, pW - (rR * 2 + 28 + lw + 24)) - 14) * 0.5;
  const wP = (ac.water / ac.maxWater) * 100, fP = (ac.fuel / ac.maxFuel) * 100, hP = (ac.hull / ac.maxHull) * 100;
  for (const [ci, ri, nm, pct, col, wn] of [
    [0, 0, 'FUEL', fP, fP < 25 ? '#ff7b36' : '#35e28d', fP < 25], [1, 0, 'WATER', wP, ac.isDropping ? '#78f0ff' : '#29a8ff', wP < 15],
    [0, 1, 'HULL', hP, hP < 55 ? '#ff9d2e' : '#7ae858', hP < 55], [1, 1, 'RPM/THR', ac.throttle * 100, '#ffd03b', 0],
  ]) {
    const x = bx + ci * (cw + 14), y = py + 10 + ri * 34;
    txt(c, nm, x, y + 6, wn ? '#ffb454' : '#8ad8ff', 10, 'left'); txt(c, `${Math.round(pct)}%`, x + cw, y + 6, '#fff', 10, 'right');
    box(c, x, y + 14, cw, 13, '#0e2236'); box(c, x, y + 14, cw * clamp(pct / 100, 0, 1), 13, col); box(c, x, y + 14, cw, 13, 0, wn ? '#ff8b38' : '#4389c8', 1);
  }
  const lx = px + pW - lw - 10, kw = (lw - 6) * 0.5;
  for (const [ci, ri, lbl, act, bg, edge] of [
    [0, 0, 'STALL', ac.stallWarning, '#c8241b', '#ff6e66'], [1, 0, 'HEAT', ac.heat > 0.25, '#c95612', '#ffa147'],
    [0, 1, ac.isScooping ? 'SCOOP' : 'DROP', ac.isDropping || ac.isScooping, '#0f78b8', '#68e2ff'], [1, 1, 'FLARE', ac.flareCue, '#168548', '#4bff9e'],
  ]) {
    const x = lx + ci * (kw + 6), y = py + 11 + ri * 33;
    box(c, x, y, kw, 28, act ? bg : 'rgba(14,28,44,.85)', act ? edge : '#284a6e', 1.4, 3); txt(c, lbl, x + kw * 0.5, y + 14.5, act ? '#fff' : '#4a6b8a', 10);
  }
  c.restore();
}

export function renderAvionicsInstruments(c, w, h, world, ac, t) {
  const tw = w < 960 ? 64 : 74, th = clamp(h * 0.41, 140, 200);
  drawHeadingTape(c, w * 0.5, 10, clamp(w * 0.27, 250, 340), t.headingDeg, t.targetDeg);
  drawPitchLadderHorizon(c, w * 0.5, h * 0.44, 340, 146, ac.pitch, ac.roll);
  drawSideTape(c, 14, h * 0.5, tw, th, t.speedKnots, 10, 2.2, 'SPD KT', `THR ${Math.round(ac.throttle * 100)}%`, ac.stallWarning, '#ff4d42', 1, ac.throttle);
  drawSideTape(c, w - tw - 14, h * 0.5, tw, th, t.altFeet, 50, 0.45, 'ALT FT', `AGL ${Math.round(ac.agl * 3.28084)}`, ac.flareCue, '#35e88a', 0);
  drawSystemGauges(c, w * 0.5, h - 8, Math.min(620, w - tw * 2 - 48), clamp(Math.round(h * 0.175), 78, 84), world, ac);
}
