// What each crop looks like at each growth stage, drawn with canvas paths only —
// no image files, so the game loads nothing over the network and nothing at all
// outside game/. Stage 0 is seed, 1 sprout, 2 growing, 3 budding, 4 mature.
// Each crop's `shape` (flower, fruit, root, pumpkin, herb, tree, mushroom, stalk)
// changes what the mature plant looks like, so every garden reads differently.

import { STAGE_COUNT } from './config.js';

export function stageOf(crop) {
  // growth runs 0..growDays; stage is the fraction of that, in five bands.
  // The top band is reserved for maturity: a crop one day short of ripe shows
  // the budding stage, never the mature head.
  if (crop.growth >= crop.growDays) return STAGE_COUNT - 1;
  if (crop.growth <= 0) return 0;
  const band = Math.min(STAGE_COUNT - 2, Math.floor((crop.growth / crop.growDays) * STAGE_COUNT));
  return Math.max(1, band);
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

function glow(ctx, x, y, r, colour) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour + '55');
  g.addColorStop(1, colour + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function sparkles(ctx, x, y, s, t) {
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i += 1) {
    const a = t * 0.8 + i * 2.1;
    const sx = x + Math.cos(a) * s * 0.42;
    const sy = y + Math.sin(a * 1.3) * s * 0.3;
    const tw = 0.5 + 0.5 * Math.sin(t * 3 + i * 2);
    ctx.globalAlpha = 0.35 + 0.6 * tw;
    ctx.fillRect(sx - 1, sy - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
}

/** The mature head of a plant, by shape. Stem and leaves are drawn by the caller. */
function drawMatureHead(ctx, def, x, top, s, t) {
  const shape = def.shape ?? 'flower';
  const sway = Math.sin(t * 1.4 + x * 0.05) * s * 0.02;
  const cx = x + sway;
  if (shape === 'pumpkin') {
    glow(ctx, cx, top + s * 0.1, s * 0.6, def.centre);
    ctx.fillStyle = def.petal;
    ctx.beginPath();
    ctx.ellipse(cx, top + s * 0.12, s * 0.34, s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    for (const dx of [-0.16, 0, 0.16]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx * s, top + s * 0.12, s * 0.1, s * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = def.stem;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, top - s * 0.12);
    ctx.quadraticCurveTo(cx + 6, top - s * 0.22, cx + 2, top - s * 0.3);
    ctx.stroke();
    return;
  }
  if (shape === 'fruit') {
    glow(ctx, cx, top, s * 0.5, def.centre);
    for (const [dx, dy, r] of [[-0.2, 0.05, 0.2], [0.18, -0.06, 0.18], [0.02, 0.16, 0.16]]) {
      ctx.fillStyle = def.petal;
      ctx.beginPath();
      ctx.arc(cx + dx * s, top + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(cx + dx * s - r * s * 0.3, top + dy * s - r * s * 0.3, r * s * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (shape === 'root') {
    // A carrot top above the soil, with the orange root peeking out below the line.
    glow(ctx, cx, top, s * 0.5, def.centre);
    ctx.fillStyle = def.petal;
    ctx.beginPath();
    ctx.moveTo(cx, top + s * 0.34);
    ctx.lineTo(cx - s * 0.14, top - s * 0.02);
    ctx.lineTo(cx + s * 0.14, top - s * 0.02);
    ctx.closePath();
    ctx.fill();
    leaves(ctx, cx, top - s * 0.05, s * 0.7, def.stem);
    return;
  }
  if (shape === 'tree') {
    glow(ctx, cx, top - s * 0.1, s * 0.62, def.centre);
    ctx.fillStyle = def.stem;
    ctx.beginPath();
    ctx.arc(cx, top - s * 0.08, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.petal;
    for (const [dx, dy] of [[-0.18, -0.22], [0.16, -0.26], [0, -0.05]]) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, top + dy * s, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (shape === 'mushroom') {
    glow(ctx, cx, top, s * 0.5, def.centre);
    ctx.fillStyle = '#f2ead8';
    ctx.fillRect(cx - s * 0.07, top - s * 0.02, s * 0.14, s * 0.3);
    ctx.fillStyle = def.petal;
    ctx.beginPath();
    ctx.arc(cx, top, s * 0.3, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy] of [[-0.14, -0.12], [0.1, -0.2], [0.2, -0.06]]) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, top + dy * s, s * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (shape === 'herb') {
    glow(ctx, cx, top, s * 0.5, def.centre);
    ctx.strokeStyle = def.petal;
    ctx.lineWidth = 3;
    for (const dx of [-0.22, -0.07, 0.08, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * s, top + s * 0.2);
      ctx.quadraticCurveTo(cx + dx * s * 1.2, top - s * 0.2, cx + dx * s * 1.5, top - s * 0.34);
      ctx.stroke();
    }
    return;
  }
  if (shape === 'stalk') {
    glow(ctx, cx, top, s * 0.5, def.centre);
    ctx.fillStyle = def.petal;
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.12, top + s * 0.08, s * 0.12, s * 0.26, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.12, top + s * 0.08, s * 0.12, s * 0.26, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.centre;
    ctx.beginPath();
    ctx.arc(cx, top - s * 0.1, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // flower (default): open bloom with a soft glow.
  glow(ctx, cx, top, s * 0.55, def.centre);
  const r = s * 0.26;
  for (let i = 0; i < 6; i += 1) petal(ctx, cx, top, r, (i / 6) * Math.PI * 2, def.petal);
  ctx.fillStyle = def.centre;
  ctx.beginPath();
  ctx.arc(cx, top, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  sparkles(ctx, cx, top, s, t);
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
  drawMatureHead(ctx, def, x, top, s, t);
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
