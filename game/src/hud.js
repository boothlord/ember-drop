import { renderAvionicsInstruments } from './instruments.js';
import { countActiveFires, getNearestActiveFire, RUNWAY } from './world.js';

const FONT = 'ui-monospace, Menlo, Consolas, monospace';
const textAt = (c, s, x, y, col, sz, al = 'left') => { c.fillStyle = col; c.font = `bold ${sz}px ${FONT}`; c.textAlign = al; c.fillText(s, x, y); };

function getBanner(ac, active, tgt) {
  if (ac.stallWarning) return ['STALL WARNING - LOWER NOSE / ADD POWER', 'rgba(182,32,22,0.9)', '#ff8b80'];
  if (ac.isScooping) return ['SCOOPING WATER - HOLD LEVEL SKIM', 'rgba(13,95,160,0.9)', '#6be0ff'];
  if (ac.isDropping) return ['WATER DROP ACTIVE', 'rgba(18,128,178,0.9)', '#86f2ff'];
  if (ac.flareCue) return ['FINAL APPROACH - FLARE & TOUCHDOWN', 'rgba(18,124,68,0.9)', '#5effab'];
  if (ac.heat > 0.45) return [`HEAT ALERT - TARGET: ${tgt}`, 'rgba(176,72,18,0.9)', '#ffae52'];
  if (active === 0) return ['ALL FIRES OUT - LAND ON RUNWAY', 'rgba(22,118,66,0.88)', '#63ffa8'];
  if (ac.water < 15) return ['TANK LOW - SKIM LAKE TO REFILL', 'rgba(170,74,22,0.88)', '#ffb266'];
  return [`TARGET: ${tgt}`, 'rgba(7,18,32,0.84)', '#4ca5e8'];
}

export function renderHud(ctx, w, h, world, ac, mode) {
  ctx.clearRect(0, 0, w, h);
  if (mode === 'MENU') return;
  ctx.save(); ctx.textBaseline = 'alphabetic';
  const headingDeg = ((ac.yaw * 180) / Math.PI % 360 + 360) % 360, altFeet = Math.max(0, Math.round(ac.y * 3.28084)), speedKnots = Math.round(ac.speed * 1.94384);
  const active = countActiveFires(world), fire = active > 0 ? getNearestActiveFire(world, ac.x, ac.z) : null;
  const tx = fire ? fire.x : RUNWAY.x, tz = fire ? fire.z : RUNWAY.zEnd;
  const targetDeg = ((Math.atan2(tx - ac.x, -(tz - ac.z)) * 180) / Math.PI + 360) % 360;

  ctx.fillStyle = 'rgba(6,15,28,0.85)'; ctx.fillRect(14, 10, 326, 68); ctx.strokeStyle = '#3b82c4'; ctx.lineWidth = 1.6; ctx.strokeRect(14, 10, 326, 68);
  textAt(ctx, `MISSION: ${world.mission.shortName}`, 24, 26, '#ffd43b', 11);
  textAt(ctx, 'ALT', 24, 43, '#7ed0ff', 11); textAt(ctx, 'SPD', 132, 43, '#7ed0ff', 11); textAt(ctx, 'HDG', 240, 43, '#7ed0ff', 11);
  textAt(ctx, `${altFeet} ft`, 24, 67, '#fff', 21); textAt(ctx, `${speedKnots} kt`, 132, 67, '#fff', 21); textAt(ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`, 240, 67, '#fff', 21);

  const rW = 304, rx = w - rW - 14;
  ctx.fillStyle = 'rgba(6,15,28,0.85)'; ctx.fillRect(rx, 10, rW, 74); ctx.strokeRect(rx, 10, rW, 74);
  textAt(ctx, `FIRES ${active}/${world.fires.length}`, rx + 12, 27, active === 0 ? '#4effa0' : '#ff9947', 12);
  textAt(ctx, `TIME ${Math.ceil(world.missionTime)}s`, rx + 114, 27, world.missionTime < 30 ? '#ff5d45' : '#ffd43b', 12);
  textAt(ctx, `PTS ${ac.score}`, rx + 212, 27, '#f2f8ff', 12);
  textAt(ctx, world.mission.objective.slice(0, 44), rx + 12, 43, '#a8d6fa', 10);

  const frac = Math.max(0, Math.min(1, ac.water / ac.maxWater));
  ctx.fillStyle = '#10263e'; ctx.fillRect(rx + 12, 51, rW - 24, 17);
  ctx.fillStyle = ac.isDropping ? '#78f0ff' : frac > 0.2 ? '#29a8ff' : '#d95b2b';
  ctx.fillRect(rx + 12, 51, (rW - 24) * frac, 17);
  ctx.strokeStyle = '#6ec6ff'; ctx.strokeRect(rx + 12, 51, rW - 24, 17);
  textAt(ctx, `WATER TANK: ${Math.round(ac.water)}%`, rx + 20, 64, '#fff', 11);

  const [status, bg, edge] = getBanner(ac, active, fire ? fire.label : 'RUNWAY RTB');
  ctx.font = `bold 12px ${FONT}`;
  const tw = ctx.measureText(status).width + 24, bx = (w - tw) * 0.5;
  ctx.fillStyle = bg; ctx.fillRect(bx, 50, tw, 24); ctx.strokeStyle = edge; ctx.lineWidth = 1.4; ctx.strokeRect(bx, 50, tw, 24);
  textAt(ctx, status, w * 0.5, 66, '#fff', 12, 'center');

  renderAvionicsInstruments(ctx, w, h, world, ac, { headingDeg, targetDeg, altFeet, speedKnots });
  ctx.restore();
}
