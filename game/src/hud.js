/** Minimal non-redundant aviation HUD overlay and tactical mission banner. */
import { renderAvionicsInstruments } from './instruments.js';
import { countActiveFires, getNearestActiveFire, RUNWAY } from './world.js';

const FONT = 'ui-monospace, Menlo, Consolas, monospace';

function textAt(c, s, x, y, col, sz, al = 'left') {
  c.fillStyle = col;
  c.font = `bold ${sz}px ${FONT}`;
  c.textAlign = al;
  c.fillText(s, x, y);
}

function drawGlassBox(c, x, y, w, h, stroke = 'rgba(72, 152, 224, 0.78)') {
  c.beginPath();
  c.roundRect(x, y, w, h, 4);
  c.fillStyle = 'rgba(7, 15, 26, 0.80)';
  c.fill();
  c.strokeStyle = stroke;
  c.lineWidth = 1.4;
  c.stroke();
  c.strokeStyle = 'rgba(180, 225, 255, 0.14)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(x + 3, y + 1.5);
  c.lineTo(x + w - 3, y + 1.5);
  c.stroke();
}

function getBanner(ac, active, tgt) {
  if (ac.stallWarning) return ['STALL WARNING - LOWER NOSE / ADD POWER', 'rgba(176, 28, 22, 0.90)', '#ff8c80'];
  if (ac.isScooping) return ['SCOOPING WATER - HOLD LEVEL SKIM', 'rgba(12, 92, 156, 0.90)', '#6be2ff'];
  if (ac.isDropping) return ['WATER DROP ACTIVE', 'rgba(14, 122, 174, 0.90)', '#86f2ff'];
  if (ac.flareCue) return ['FINAL APPROACH - FLARE & TOUCHDOWN', 'rgba(16, 118, 64, 0.90)', '#5effab'];
  if (ac.heat > 0.45) return [`HEAT ALERT - TARGET: ${tgt}`, 'rgba(168, 68, 16, 0.90)', '#ffae52'];
  if (active === 0) return ['ALL FIRES OUT - LAND ON RUNWAY', 'rgba(20, 114, 62, 0.88)', '#63ffa8'];
  if (ac.water < 15) return ['TANK LOW - SKIM LAKE TO REFILL', 'rgba(164, 70, 20, 0.88)', '#ffb266'];
  return [`TARGET: ${tgt}`, 'rgba(7, 16, 28, 0.84)', '#4ca5e8'];
}

export function renderHud(ctx, w, h, world, ac, mode) {
  ctx.clearRect(0, 0, w, h);
  if (mode === 'MENU') return;

  ctx.save();
  ctx.textBaseline = 'alphabetic';

  const headingDeg = (((ac.yaw * 180) / Math.PI) % 360 + 360) % 360;
  const altFeet = Math.max(0, Math.round(ac.y * 3.28084));
  const speedKnots = Math.round(ac.speed * 1.94384);
  const active = countActiveFires(world);
  const fire = active > 0 ? getNearestActiveFire(world, ac.x, ac.z) : null;
  const tx = fire ? fire.x : RUNWAY.x;
  const tz = fire ? fire.z : RUNWAY.zEnd;
  const targetDeg = ((Math.atan2(tx - ac.x, -(tz - ac.z)) * 180) / Math.PI + 360) % 360;
  const targetDistM = Math.round(Math.hypot(tx - ac.x, tz - ac.z));

  // Top-left compact mission & score strip (zero duplicate ALT/SPD/HDG)
  drawGlassBox(ctx, 14, 10, 296, 44);
  textAt(ctx, `MISSION: ${world.mission.shortName}`, 24, 26, '#ffd242', 11);
  const fireLbl = active === 0 ? `CLEARED ${world.fires.length}/${world.fires.length}` : `ACTIVE ${active}/${world.fires.length}`;
  textAt(ctx, fireLbl, 24, 45, active === 0 ? '#54ffa4' : '#ff9947', 12);
  textAt(ctx, `TIME ${Math.ceil(world.missionTime)}s`, 118, 45, world.missionTime < 30 ? '#ff5d45' : '#ffd242', 12);
  textAt(ctx, `PTS ${ac.score}`, 212, 45, '#eef6ff', 12);

  // Top-right compact navigation waypoint & objective strip
  const rW = 266;
  const rx = w - rW - 14;
  drawGlassBox(ctx, rx, 10, rW, 44);
  const tgtName = fire ? fire.label : 'LAKESIDE RUNWAY';
  textAt(ctx, `WPT: ${tgtName}`, rx + 11, 26, active === 0 ? '#63ffa8' : '#7ad6ff', 11);
  textAt(ctx, `${targetDistM} m`, rx + rW - 11, 26, '#ffffff', 11, 'right');
  textAt(ctx, world.mission.objective.slice(0, 38), rx + 11, 44, '#a6d2f5', 10);

  // Center tactical cue pill cleanly below the compass tape
  const [status, bg, edge] = getBanner(ac, active, fire ? fire.label : 'RUNWAY RTB');
  ctx.font = `bold 11px ${FONT}`;
  const tw = ctx.measureText(status).width + 22;
  const bx = (w - tw) * 0.5;
  ctx.beginPath();
  ctx.roundRect(bx, 45, tw, 21, 4);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  textAt(ctx, status, w * 0.5, 59, '#ffffff', 11, 'center');

  renderAvionicsInstruments(ctx, w, h, world, ac, { headingDeg, targetDeg, altFeet, speedKnots });
  ctx.restore();
}
