import { countActiveFires, getNearestActiveFire, RUNWAY } from './world.js';

function drawDialBase(ctx, cx, cy, r, label) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#09131f';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#3d76ad';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(110, 215, 255, 0.35)';
  ctx.stroke();

  ctx.fillStyle = '#8ad8ff';
  ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - r * 0.42);
  ctx.restore();
}

function drawNeedle(ctx, cx, cy, angle, length, color = '#ffbe2e') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(0, -length);
  ctx.lineTo(4, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#eef6ff';
  ctx.fill();
  ctx.restore();
}

function drawAirspeedGauge(ctx, cx, cy, r, speed) {
  drawDialBase(ctx, cx, cy, r, 'SPD KTS');
  const knots = speed * 1.94384;
  for (let i = 0; i <= 8; i++) {
    const a = (-135 + i * 33.75) * (Math.PI / 180);
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (r - 12), cy - Math.cos(a) * (r - 12));
    ctx.lineTo(cx + Math.sin(a) * (r - 5), cy - Math.cos(a) * (r - 5));
    ctx.strokeStyle = i >= 6 ? '#ff6a45' : '#9edbff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  const frac = Math.min(1, Math.max(0, knots / 180));
  const needleAngle = (-135 + frac * 270) * (Math.PI / 180);
  drawNeedle(ctx, cx, cy, needleAngle, r - 10, '#ffd43b');

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(knots)).padStart(3, '0'), cx, cy + r * 0.56);
}

function drawHorizonGauge(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchOffset = pitch * (r * 1.1);

  ctx.fillStyle = '#1f74bd';
  ctx.fillRect(-r * 2, -r * 2 + pitchOffset, r * 4, r * 2);
  ctx.fillStyle = '#734824';
  ctx.fillRect(-r * 2, pitchOffset, r * 4, r * 2);

  ctx.beginPath();
  ctx.moveTo(-r * 1.5, pitchOffset);
  ctx.lineTo(r * 1.5, pitchOffset);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Fixed aircraft wings reference + bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#3d76ad';
  ctx.stroke();

  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy);
  ctx.lineTo(cx - 5, cy);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx + 5, cy);
  ctx.lineTo(cx + 16, cy);
  ctx.stroke();
  ctx.restore();
}

function drawAltimeterGauge(ctx, cx, cy, r, altMeters) {
  drawDialBase(ctx, cx, cy, r, 'ALT FT');
  const altFeet = Math.max(0, altMeters * 3.28084);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (r - 12), cy - Math.cos(a) * (r - 12));
    ctx.lineTo(cx + Math.sin(a) * (r - 5), cy - Math.cos(a) * (r - 5));
    ctx.strokeStyle = '#9edbff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  const hundredsAngle = ((altFeet % 1000) / 1000) * Math.PI * 2;
  drawNeedle(ctx, cx, cy, hundredsAngle, r - 9, '#49e2ff');

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(altFeet)), cx, cy + r * 0.56);
}

function drawCompassGauge(ctx, cx, cy, r, headingDeg, targetDeg) {
  drawDialBase(ctx, cx, cy, r, 'HDG');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-headingDeg * Math.PI) / 180);

  const dirs = ['N', 'E', 'S', 'W'];
  ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.fillStyle = i === 0 ? '#ff6a45' : '#cce9ff';
    ctx.fillText(dirs[i], Math.sin(a) * (r - 11), -Math.cos(a) * (r - 11));
  }

  // Target bearing bug
  if (targetDeg !== null) {
    const ta = (targetDeg * Math.PI) / 180;
    ctx.fillStyle = '#4bff9e';
    ctx.beginPath();
    ctx.arc(Math.sin(ta) * (r - 6), -Math.cos(ta) * (r - 6), 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0'), cx, cy + r * 0.56);
}

export function renderHud(ctx, width, height, world, aircraft, mode) {
  ctx.clearRect(0, 0, width, height);
  if (mode === 'MENU') return;

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const headingDeg = ((aircraft.yaw * 180) / Math.PI % 360 + 360) % 360;
  const altFeet = Math.max(0, Math.round(aircraft.y * 3.28084));
  const speedKnots = Math.round(aircraft.speed * 1.94384);
  const activeFires = countActiveFires(world);

  // Target bearing (nearest active fire, or lakeside runway once fires are out)
  let targetDeg = null;
  let targetLabel = 'RUNWAY RTB';
  if (activeFires > 0) {
    const fire = getNearestActiveFire(world, aircraft.x, aircraft.z);
    if (fire) {
      targetDeg = ((Math.atan2(fire.x - aircraft.x, -(fire.z - aircraft.z)) * 180) / Math.PI + 360) % 360;
      targetLabel = fire.label;
    }
  } else {
    targetDeg = ((Math.atan2(RUNWAY.x - aircraft.x, -(RUNWAY.zEnd - aircraft.z)) * 180) / Math.PI + 360) % 360;
  }

  // Top-left primary telemetry pill (ALT / SPD / HDG)
  ctx.fillStyle = 'rgba(7, 16, 28, 0.78)';
  ctx.fillRect(14, 12, 310, 52);
  ctx.strokeStyle = '#33699e';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(14, 12, 310, 52);

  ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = '#80c8ff';
  ctx.fillText('ALT', 26, 29);
  ctx.fillText('SPD', 128, 29);
  ctx.fillText('HDG', 232, 29);

  ctx.font = 'bold 20px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${altFeet} ft`, 26, 53);
  ctx.fillText(`${speedKnots} kt`, 128, 53);
  ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, 232, 53);

  // Top-right mission status box (Water Tank, Fires, Timer, Score)
  const rightW = 290;
  const rx = width - rightW - 14;
  ctx.fillStyle = 'rgba(7, 16, 28, 0.78)';
  ctx.fillRect(rx, 12, rightW, 66);
  ctx.strokeStyle = '#33699e';
  ctx.strokeRect(rx, 12, rightW, 66);

  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = '#8ad8ff';
  ctx.fillText(`FIRES: ${activeFires}/${world.fires.length}`, rx + 12, 31);
  ctx.fillStyle = world.missionTime < 30 ? '#ff6a45' : '#ffd43b';
  ctx.fillText(`TIME ${Math.ceil(world.missionTime)}s`, rx + 125, 31);
  ctx.fillStyle = '#e8f4ff';
  ctx.fillText(`PTS ${aircraft.score}`, rx + 210, 31);

  // Water tank gauge bar
  const tankFrac = Math.max(0, Math.min(1, aircraft.water / aircraft.maxWater));
  ctx.fillStyle = '#142b44';
  ctx.fillRect(rx + 12, 42, rightW - 24, 18);
  ctx.fillStyle = aircraft.isDropping ? '#78e8ff' : tankFrac > 0.2 ? '#29a8ff' : '#d95b2b';
  ctx.fillRect(rx + 12, 42, (rightW - 24) * tankFrac, 18);
  ctx.strokeStyle = '#6ec6ff';
  ctx.strokeRect(rx + 12, 42, rightW - 24, 18);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`WATER TANK: ${Math.round(aircraft.water)}%`, rx + 20, 55);

  // Center-top status banner
  let statusText = `TARGET: ${targetLabel}`;
  let statusBg = 'rgba(9, 20, 34, 0.72)';
  let statusCol = '#d9eeff';
  if (aircraft.isScooping) {
    statusText = 'SCOOPING WATER';
    statusBg = 'rgba(13, 95, 160, 0.88)';
    statusCol = '#ffffff';
  } else if (aircraft.isDropping) {
    statusText = 'WATER DROP ACTIVE';
    statusBg = 'rgba(20, 128, 178, 0.88)';
    statusCol = '#ffffff';
  } else if (activeFires === 0) {
    statusText = 'ALL FIRES OUT - LAND ON RUNWAY';
    statusBg = 'rgba(22, 118, 66, 0.86)';
    statusCol = '#ffffff';
  } else if (aircraft.water < 15) {
    statusText = 'TANK LOW - SKIM LAKE TO REFILL';
    statusBg = 'rgba(170, 74, 22, 0.84)';
    statusCol = '#fff6e8';
  }

  const bannerY = width < 940 ? 84 : 12;
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  const tw = ctx.measureText(statusText).width + 24;
  const bx = (width - tw) * 0.5;
  ctx.fillStyle = statusBg;
  ctx.fillRect(bx, bannerY, tw, 26);
  ctx.strokeStyle = 'rgba(170, 225, 255, 0.45)';
  ctx.strokeRect(bx, bannerY, tw, 26);
  ctx.fillStyle = statusCol;
  ctx.textAlign = 'center';
  ctx.fillText(statusText, width * 0.5, bannerY + 17);
  ctx.textAlign = 'left';

  // Bottom illuminated instrument panel strip
  const panelH = Math.min(104, Math.max(82, Math.round(height * 0.21)));
  const panelW = Math.min(540, width - 24);
  const px = (width - panelW) * 0.5;
  const py = height - panelH - 8;

  ctx.fillStyle = 'rgba(8, 16, 26, 0.86)';
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeStyle = '#336699';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, panelW, panelH);

  const dialR = Math.min(40, Math.floor(panelH * 0.41));
  const cy = py + panelH * 0.5;
  const slot = panelW / 4;

  drawAirspeedGauge(ctx, px + slot * 0.5, cy, dialR, aircraft.speed);
  drawHorizonGauge(ctx, px + slot * 1.5, cy, dialR, aircraft.pitch, aircraft.roll);
  drawAltimeterGauge(ctx, px + slot * 2.5, cy, dialR, aircraft.y);
  drawCompassGauge(ctx, px + slot * 3.5, cy, dialR, headingDeg, targetDeg);
  ctx.restore();
}
