// What each crop looks like at each growth stage, drawn with canvas paths only —
// no image files, so the game loads nothing over the network and nothing at all
// outside game/. Stage 0 is seed, 1 sprout, 2 growing, 3 budding, 4 mature.

import { STAGE_COUNT } from './config.js';

export function stageOf(crop) {
  // growth runs 0..growDays; stage is the fraction of that, in five bands.
  if (crop.growth <= 0) return 0;
  const band = Math.min(STAGE_COUNT - 1, Math.floor((crop.growth / crop.growDays) * STAGE_COUNT));
  return crop.growth >= crop.growDays ? STAGE_COUNT - 1 : Math.max(1, band);
}

export function isMature(crop) {
  return crop.growth >= crop.growDays;
}

function petal(ctx, x, y, r, angle, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.ellipse(x + Math.cos(angle) * r * 0.55, y + Math.sin(angle) * r * 0.55, r * 0.55, r * 0.3, angle, 0, Math.PI * 2);
  ctx.fill();
}

function leaves(ctx, x, y, s, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.ellipse(x - s * 0.32, y + s * 0.12, s * 0.34, s * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + s * 0.32, y + s * 0.12, s * 0.34, s * 0.16, 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draw one crop plant centred at (x, y) — the soil line is y + s * 0.45 — at the
 * given stage, `s` being its size in pixels and `t` the animation clock in seconds
 * (a fixed t makes screenshots deterministic).
 */
export function drawCrop(ctx, def, stage, x, y, s, t) {
  const sway = Math.sin(t * 1.4 + x * 0.05) * s * 0.02;
  if (stage === 0) {
    // Seeds: three dots resting on the soil.
    ctx.fillStyle = '#e8d9a8';
    for (const dx of [-0.22, 0, 0.22]) {
      ctx.beginPath();
      ctx.arc(x + dx * s, y + s * 0.38, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  // Stem.
  const top = y - s * (0.18 + stage * 0.12);
  ctx.strokeStyle = def.stem;
  ctx.lineWidth = Math.max(2, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.42);
  ctx.quadraticCurveTo(x + sway, y, x + sway, top);
  ctx.stroke();
  leaves(ctx, x + sway * 0.5, y + s * (0.3 - stage * 0.03), s * (0.5 + stage * 0.12), def.stem);
  if (stage === 1) return;
  if (stage === 2) {
    leaves(ctx, x + sway * 0.5, y - s * 0.05, s * 0.7, def.stem);
    return;
  }
  if (stage === 3) {
    // Bud: a closed head.
    ctx.fillStyle = def.petal;
    ctx.beginPath();
    ctx.arc(x + sway, top - s * 0.05, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.centre;
    ctx.beginPath();
    ctx.arc(x + sway, top - s * 0.05, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Mature: open flower or fruit, with a soft glow.
  const glow = ctx.createRadialGradient(x + sway, top, 0, x + sway, top, s * 0.55);
  glow.addColorStop(0, def.centre + '55');
  glow.addColorStop(1, def.centre + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x + sway, top, s * 0.55, 0, Math.PI * 2);
  ctx.fill();
  const r = s * 0.26;
  for (let i = 0; i < 6; i += 1) petal(ctx, x + sway, top, r, (i / 6) * Math.PI * 2, def.petal);
  ctx.fillStyle = def.centre;
  ctx.beginPath();
  ctx.arc(x + sway, top, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  // Sparkles.
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i += 1) {
    const a = t * 0.8 + i * 2.1;
    const sx = x + sway + Math.cos(a) * s * 0.42;
    const sy = top + Math.sin(a * 1.3) * s * 0.3;
    const tw = 0.5 + 0.5 * Math.sin(t * 3 + i * 2);
    ctx.globalAlpha = 0.35 + 0.6 * tw;
    ctx.fillRect(sx - 1, sy - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
}

/** A small round icon of a crop, for seed lists, inventories and orders. */
export function drawCropIcon(ctx, def, x, y, r) {
  ctx.fillStyle = def.petal;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = def.centre;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = def.stem;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.lineTo(x, y + r * 1.6);
  ctx.stroke();
}
