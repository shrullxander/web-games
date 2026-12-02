// Everything the player sees, painted on one canvas: the moonlit garden, the beds,
// the seed and harvest inventory, the season calendar, the market orders and the
// screens. The renderer also registers every clickable rectangle in
// world.state.ui.clickables, so input.js can answer clicks without knowing layout.

import {
  FIELD, SEASONS, CROPS, CROP_BY_ID, LAYOUT, TOOLS, DAYS_PER_SEASON,
  BEDS, PLOTS_PER_BED, STAGE_COUNT, THEME, MECHANIC,
  GAME_TITLE_UPPER, GAME_TAGLINE, GAME_INTRO, GAME_INTRO_2, SKY_ICON,
} from './config.js';
import { drawThemeFx } from './theme.js';
import { mechanicNote } from './mechanics.js';
import { drawCrop, drawCropIcon, stageOf, isMature } from './crops.js';
import { FERTILISER_PRICE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_SUMMARY = 'summary';

export function plotRect(index) {
  const bed = Math.floor(index / PLOTS_PER_BED);
  const col = index % PLOTS_PER_BED;
  return {
    x: LAYOUT.gardenX + col * (LAYOUT.plotW + LAYOUT.plotGap),
    y: LAYOUT.gardenY + bed * (LAYOUT.bedH + LAYOUT.bedGap),
    w: LAYOUT.plotW,
    h: LAYOUT.bedH,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = THEME.panel, stroke = 'rgba(255,255,255,0.14)') {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = '#f2f0e4', weight = 'bold', align = 'left') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function button(ctx, clickables, id, x, y, w, h, label, enabled, accent = '#e8b25a') {
  clickables.push({ id, x, y, w, h, enabled });
  ctx.fillStyle = enabled ? accent : 'rgba(120,120,110,0.5)';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.fillStyle = enabled ? '#201a08' : '#d8d8cc';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

/** A watering can, drawn `s` pixels tall with its centre at (x + s/2, y + s/2). */
export function drawWateringCan(ctx, x, y, s, tilt = -0.25) {
  ctx.save();
  ctx.translate(x + s * 0.5, y + s * 0.5);
  ctx.rotate(tilt);
  // Everything below is in local coordinates, centred on the origin: the
  // translate above is the only absolute position, so the can lands where
  // the caller asked for it.
  ctx.fillStyle = THEME.can;
  roundRect(ctx, -s * 0.31, -s * 0.25, s * 0.62, s * 0.55, s * 0.08);
  ctx.fill();
  ctx.fillStyle = THEME.canDark;
  roundRect(ctx, -s * 0.23, -s * 0.38, s * 0.46, s * 0.2, s * 0.06);
  ctx.fill();
  ctx.strokeStyle = THEME.can;
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.moveTo(s * 0.31, -s * 0.2);
  ctx.quadraticCurveTo(s * 0.64, -s * 0.4, s * 0.67, -s * 0.08);
  ctx.stroke();
  ctx.fillStyle = '#9ec2a2';
  ctx.beginPath();
  ctx.arc(s * 0.67, -s * 0.04, s * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6fa8d8';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(s * (0.71 + i * 0.05), s * (0.12 + i * 0.1), s * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeed(ctx, x, y, s) {
  ctx.strokeStyle = '#2e5d2e';
  ctx.lineWidth = 3;
  for (const dx of [-0.3, -0.1, 0.12, 0.3]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y);
    ctx.quadraticCurveTo(x + dx * s * 1.4, y - s * 0.5, x + dx * s * 1.8, y - s * 0.8);
    ctx.stroke();
  }
}

function drawPest(ctx, x, y, s, t) {
  const wob = Math.sin(t * 4 + x) * 2;
  ctx.fillStyle = '#8ad94a';
  for (const dx of [-0.25, 0, 0.25]) {
    ctx.beginPath();
    ctx.arc(x + dx * s + wob, y - s * 0.15 + (dx === 0 ? -s * 0.12 : 0), s * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#2e4a1e';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('APHIDS!', x, y - s * 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = FIELD.width;
  const H = FIELD.height;

  function drawBackground(season, t) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, season.skyTop);
    sky.addColorStop(0.6, season.skyBottom);
    sky.addColorStop(1, season.ground);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // Stars.
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 70; i += 1) {
      const sx = (i * 173.3) % W;
      const sy = (i * 97.7) % 220;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.7 + i));
      ctx.globalAlpha = tw * 0.7;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    // No moon here: the panels cover the sky almost entirely, and a moon
    // behind them only peeks out as a stray crescent. The header draws one.
    // Hills.
    ctx.fillStyle = season.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, 300);
    ctx.quadraticCurveTo(320, 220, 640, 290);
    ctx.quadraticCurveTo(960, 350, 1280, 260);
    ctx.lineTo(1280, 720);
    ctx.lineTo(0, 720);
    ctx.closePath();
    ctx.fill();
    drawThemeFx(ctx, t, season.name);
    ctx.globalAlpha = 1;
  }

  function drawHeader(world, t) {
    const s = world.state;
    panel(ctx, 8, 6, W - 16, 48, 'rgba(10, 16, 12, 0.66)');
    ctx.font = 'bold 22px system-ui, -apple-system, "Segoe UI", sans-serif';
    const titleW = ctx.measureText(GAME_TITLE_UPPER).width;
    text(ctx, GAME_TITLE_UPPER, 22, 38, 22, '#ffe9a8');
    // The tagline sits right after the title, however long the title is, so
    // a long name never prints over it — and it is dropped entirely when it
    // would run into the centred season text.
    ctx.font = 'normal 13px system-ui, -apple-system, "Segoe UI", sans-serif';
    const tagW = ctx.measureText(GAME_TAGLINE).width;
    if (36 + titleW + tagW < 420) text(ctx, GAME_TAGLINE, 36 + titleW, 38, 13, '#cfe8c9', 'normal');
    const season = world.season();
    text(ctx, `${season.name} · Day ${Math.min(s.day, 28)} of ${28} · Year ${s.year}`, 560, 38, 16, '#ffffff', 'bold', 'center');
    text(ctx, `◉ ${s.coins} coins`, 830, 38, 18, '#ffd166');
    // A small sun or moon in the header, between the coins and End Day.
    ctx.fillStyle = season.moon;
    ctx.beginPath();
    ctx.arc(982, 32, 11, 0, Math.PI * 2);
    ctx.fill();
    if (SKY_ICON === 'sun') {
      ctx.strokeStyle = season.moon;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(982 + Math.cos(a) * 14, 32 + Math.sin(a) * 14);
        ctx.lineTo(982 + Math.cos(a) * 19, 32 + Math.sin(a) * 19);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = 'rgba(10, 16, 12, 0.9)';
      ctx.beginPath();
      ctx.arc(978, 29, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    const clickables = s.ui.clickables;
    button(ctx, clickables, 'endday', 1010, 14, 108, 32, 'End Day ⏾', s.screen === 'play', '#e8b25a');
    button(ctx, clickables, 'sound', 1126, 14, 44, 32, s.muted ? '🔇' : '🔊', true, '#5a7a9e');
    button(ctx, clickables, 'help', 1178, 14, 44, 32, '?', true, '#5a7a9e');
    void t;
  }

  function drawLeftPanel(world) {
    const s = world.state;
    const clickables = s.ui.clickables;
    const x = LAYOUT.leftX;
    const w = LAYOUT.leftW;
    // Fixed zones, so a full harvest never pushes the tools out of the panel:
    // seeds 96..296, harvest 308..428, tools 444..556, panel ends at 590.
    panel(ctx, x, 66, w, 524);
    text(ctx, 'SEEDS  (click + to buy)', x + 12, 88, 12, '#9ec2a2');
    let y = 96;
    for (const def of CROPS) {
      const selected = s.selectedSeed === def.id;
      if (selected) {
        ctx.fillStyle = 'rgba(232, 178, 90, 0.22)';
        roundRect(ctx, x + 6, y - 4, w - 12, 38, 8);
        ctx.fill();
      }
      drawCropIcon(ctx, def, x + 22, y + 13, 10);
      text(ctx, def.name, x + 40, y + 11, 13, '#f2f0e4');
      text(ctx, `x${s.seeds[def.id] ?? 0} · ${def.seedPrice}c · ${def.seasonName}`, x + 40, y + 27, 11, '#b8c9b0', 'normal');
      text(ctx, `[${def.key}]`, x + w - 46, y + 11, 12, '#ffd166');
      clickables.push({ id: `seed:${def.id}`, x: x + 6, y: y - 4, w: w - 12, h: 38, enabled: true });
      button(ctx, clickables, `buy:${def.id}`, x + w - 42, y + 16, 30, 20, '+', s.coins >= def.seedPrice, '#79c25f');
      y += 40;
    }
    text(ctx, 'HARVEST', x + 12, 320, 12, '#9ec2a2');
    let hy2 = 334;
    let anyHarvest = false;
    let shown = 0;
    for (const def of CROPS) {
      const n = s.harvest[def.id] ?? 0;
      if (n === 0 || shown >= 3) continue;
      anyHarvest = true;
      shown += 1;
      drawCropIcon(ctx, def, x + 22, hy2 + 8, 9);
      text(ctx, `${def.name} x${n} · ${def.sellPrice}c`, x + 40, hy2 + 12, 12, '#f2f0e4');
      hy2 += 22;
    }
    if (!anyHarvest) text(ctx, 'Nothing yet — harvest a ripe crop.', x + 12, hy2 + 10, 11, '#8a9a86', 'normal');
    button(ctx, clickables, 'sell', x + 12, 398, w - 24, 30, 'Sell All Harvest', anyHarvest, '#79c25f');
    text(ctx, 'TOOLS', x + 12, 456, 12, '#9ec2a2');
    const tools = [
      ['water', 'Watering Can', 'W'],
      ['fertiliser', 'Fertiliser · 3c', 'F'],
      ['shovel', 'Shovel', 'X'],
    ];
    let ty2 = 468;
    for (const [id, name, key] of tools) {
      const selected = s.tool === id;
      ctx.fillStyle = selected ? 'rgba(232, 178, 90, 0.3)' : 'rgba(255,255,255,0.06)';
      roundRect(ctx, x + 6, ty2, w - 12, 30, 8);
      ctx.fill();
      if (id === 'water') drawWateringCan(ctx, x + 12, ty2 + 2, 24, -0.15);
      text(ctx, name, x + (id === 'water' ? 44 : 16), ty2 + 20, 12, selected ? '#ffe9a8' : '#e8e6da');
      // The selected tool shows IN HAND instead of its key, so the two never collide.
      if (selected) text(ctx, 'IN HAND', x + w - 62, ty2 + 20, 10, '#e8b25a');
      else text(ctx, `[${key}]`, x + w - 34, ty2 + 20, 12, '#ffd166');
      clickables.push({ id: `tool:${id}`, x: x + 6, y: ty2, w: w - 12, h: 30, enabled: true });
      ty2 += 34;
    }
    text(ctx, 'Ripe crops: click them to harvest.', x + 12, ty2 + 10, 11, '#8a9a86', 'normal');
  }

  function drawGarden(world, t) {
    const s = world.state;
    const season = world.season();
    panel(ctx, LAYOUT.gardenX - 8, LAYOUT.gardenY - 8, LAYOUT.gardenW + 16, LAYOUT.gardenH + 16, 'rgba(10, 18, 10, 0.5)');
    for (let bed = 0; bed < BEDS; bed += 1) {
      const bedY = LAYOUT.gardenY + bed * (LAYOUT.bedH + LAYOUT.bedGap);
      text(ctx, `Bed ${bed + 1}`, LAYOUT.gardenX, bedY - 4, 11, '#cfe8c9', 'bold');
      for (let col = 0; col < PLOTS_PER_BED; col += 1) {
        const index = bed * PLOTS_PER_BED + col;
        const r = plotRect(index);
        const plot = s.plots[index];
        const hovered = s.mouse && s.mouse.x >= r.x && s.mouse.x <= r.x + r.w && s.mouse.y >= r.y && s.mouse.y <= r.y + r.h;
        // Soil.
        ctx.fillStyle = plot.weed ? THEME.soilDark : THEME.soil;
        roundRect(ctx, r.x, r.y, r.w, r.h, 12);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let fx = 0; fx < 4; fx += 1) {
          ctx.fillRect(r.x + 14 + fx * 48, r.y + r.h - 16, 26, 4);
        }
        ctx.strokeStyle = hovered ? '#ffe9a8' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = hovered ? 3 : 1;
        roundRect(ctx, r.x, r.y, r.w, r.h, 12);
        ctx.stroke();
        // Water droplets.
        for (let d = 0; d < plot.water; d += 1) {
          ctx.fillStyle = '#6fa8d8';
          ctx.beginPath();
          ctx.arc(r.x + 18 + d * 16, r.y + 16, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (plot.weed) drawWeed(ctx, r.x + 34, r.y + r.h - 22, 26);
        // Aphids live at the bottom-right, away from the stage label up top.
        if (plot.pest) drawPest(ctx, r.x + r.w - 40, r.y + r.h - 28, 22, t);
        if (plot.crop) {
          const def = CROP_BY_ID[plot.crop.id];
          const stage = stageOf(plot.crop);
          drawCrop(ctx, def, stage, r.x + r.w / 2, r.y + r.h - 34, 74, t);
          const label = isMature(plot.crop) ? 'READY!' : `Stage ${stage + 1}/${STAGE_COUNT}`;
          ctx.fillStyle = isMature(plot.crop) ? '#ffd166' : 'rgba(242,240,228,0.85)';
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(label, r.x + r.w / 2, r.y + 20);
          ctx.textAlign = 'left';
          if (plot.crop.fertilised) {
            ctx.fillStyle = '#9ed68a';
            ctx.fillText('✦ fed', r.x + 10, r.y + 20);
          }
        } else {
          ctx.fillStyle = 'rgba(242,240,228,0.45)';
          ctx.font = '12px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(plot.weed ? 'weedy — shovel it' : 'empty soil', r.x + r.w / 2, r.y + r.h / 2 + 4);
          ctx.textAlign = 'left';
        }
      }
    }
    // Watering can in hand: drawn at the mouse when the water tool is selected.
    if (s.tool === 'water' && s.mouse) {
      drawWateringCan(ctx, s.mouse.x + 6, s.mouse.y - 34, 44, -0.3);
    }
  }

  function drawRightPanel(world) {
    const s = world.state;
    const clickables = s.ui.clickables;
    const x = LAYOUT.rightX;
    const w = LAYOUT.rightW;
    panel(ctx, x, 66, w, 524);
    text(ctx, 'SEASON CALENDAR', x + 12, 88, 12, '#9ec2a2');
    let y = 98;
    for (let si = 0; si < SEASONS.length; si += 1) {
      const season = SEASONS[si];
      const current = si === world.seasonIndex();
      text(ctx, season.name, x + 12, y + 14, 12, current ? '#ffe9a8' : '#b8c9b0');
      for (let d = 0; d < DAYS_PER_SEASON; d += 1) {
        const dayNo = si * DAYS_PER_SEASON + d + 1;
        const cx = x + 78 + d * 16;
        const isToday = dayNo === s.day;
        const isPast = dayNo < s.day;
        ctx.fillStyle = isToday ? '#e8b25a' : isPast ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)';
        roundRect(ctx, cx, y, 13, 16, 3);
        ctx.fill();
        ctx.fillStyle = isToday ? '#201a08' : '#e8e6da';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(d + 1), cx + 6.5, y + 12);
        ctx.textAlign = 'left';
      }
      y += 26;
    }
    text(ctx, world.season().blurb, x + 12, y + 12, 11, '#8a9a86', 'normal');
    text(ctx, MECHANIC.line, x + 12, y + 28, 10, THEME.accentSoft, 'normal');
    const note = mechanicNote(s);
    if (note) text(ctx, note, x + 12, y + 42, 10, '#ffe9a8', 'normal');
    const oy = y + (note ? 58 : 44);
    text(ctx, 'MARKET ORDERS', x + 12, oy, 12, '#9ec2a2');
    let oy2 = oy + 10;
    s.orders.forEach((order, i) => {
      const def = CROP_BY_ID[order.cropId];
      const have = s.harvest[order.cropId] ?? 0;
      const ready = have >= order.qty;
      panel(ctx, x + 8, oy2, w - 16, 62, ready ? 'rgba(121, 194, 95, 0.2)' : 'rgba(255,255,255,0.05)');
      drawCropIcon(ctx, def, x + 26, oy2 + 22, 11);
      text(ctx, `${def.name}  ${Math.min(have, order.qty)}/${order.qty}`, x + 44, oy2 + 18, 12, '#f2f0e4');
      text(ctx, `+${order.reward} coins · ${order.daysLeft}d left`, x + 44, oy2 + 36, 11, '#b8c9b0', 'normal');
      button(ctx, clickables, `order:${i}`, x + w - 74, oy2 + 34, 62, 22, 'Deliver', ready, '#79c25f');
      oy2 += 70;
    });
    const gy = oy2 + 6;
    text(ctx, `Season goal: ${world.goalCoins()} coins`, x + 12, gy, 12, '#ffe9a8');
    const earned = s.stats.earned;
    const frac = Math.min(1, earned / world.goalCoins());
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, x + 12, gy + 8, w - 24, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#e8b25a';
    roundRect(ctx, x + 12, gy + 8, (w - 24) * frac, 10, 5);
    ctx.fill();
    text(ctx, `${earned} earned this year`, x + 12, gy + 34, 11, '#b8c9b0', 'normal');
  }

  function drawFooter(world) {
    const s = world.state;
    panel(ctx, 8, LAYOUT.footerY, W - 16, LAYOUT.footerH, 'rgba(10, 16, 12, 0.6)');
    const tool = s.tool === 'water' ? TOOLS.water : TOOLS[s.tool];
    const seedName = CROP_BY_ID[s.selectedSeed].name;
    text(ctx, `Tool: ${tool.name} — ${tool.hint}  ·  Seed selected: ${seedName} [${CROP_BY_ID[s.selectedSeed].key}]`, 22, LAYOUT.footerY + 22, 13, '#ffe9a8', 'bold');
    text(ctx, 'Keys: 1–5 seeds · W water · F fertiliser · X shovel · Space end day · M sound · H help', 22, LAYOUT.footerY + 44, 12, '#cfe8c9', 'normal');
    s.log.slice(0, 2).forEach((line, i) => {
      text(ctx, line, 22, LAYOUT.footerY + 68 + i * 20, 12, '#b8c9b0', 'normal');
    });
  }

  function drawTitle(world, t) {
    const s = world.state;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 290, 120, 700, 420, 'rgba(12, 20, 14, 0.88)');
    const titleWords = GAME_TITLE_UPPER.split(' ');
    text(ctx, titleWords[0], 640, 200, 54, THEME.accent, 'bold', 'center');
    text(ctx, titleWords.slice(1).join(' '), 640, 252, 54, '#ffe9a8', 'bold', 'center');
    text(ctx, GAME_INTRO, 640, 292, 16, '#e8e6da', 'normal', 'center');
    text(ctx, GAME_INTRO_2, 640, 316, 16, '#e8e6da', 'normal', 'center');
    text(ctx, 'Plant with keys 1–5 · Water with W · End the day with Space', 640, 352, 14, '#9ec2a2', 'normal', 'center');
    const pulse = 0.7 + 0.3 * Math.sin(t * 2.5);
    ctx.globalAlpha = pulse;
    button(ctx, s.ui.clickables, 'start', 520, 386, 240, 52, '▶  Start Gardening', true, '#e8b25a');
    ctx.globalAlpha = 1;
    if (s.stats.bestCoins > 0) text(ctx, `Best year so far: ${s.stats.bestCoins} coins`, 640, 470, 14, '#ffd166', 'normal', 'center');
    text(ctx, 'An original game — art, names and sounds made for this garden.', 640, 500, 12, '#8a9a86', 'normal', 'center');
  }

  function drawSummary(world) {
    const s = world.state;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.6)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 330, 110, 620, 440, 'rgba(12, 20, 14, 0.92)');
    text(ctx, `Year ${s.year} complete!`, 640, 170, 34, '#ffe9a8', 'bold', 'center');
    text(ctx, world.rating(), 640, 212, 24, '#c9a8ff', 'bold', 'center');
    const rows = [
      ['Coins in hand', `${s.coins}`],
      ['Coins earned this year', `${s.stats.earned}`],
      ['Crops planted', `${s.stats.planted}`],
      ['Crops harvested', `${s.stats.harvested}`],
      ['Beds watered', `${s.stats.watered}`],
      ['Market orders filled', `${s.stats.ordersDone}`],
    ];
    let y = 258;
    for (const [label, value] of rows) {
      text(ctx, label, 420, y, 16, '#e8e6da', 'normal');
      text(ctx, value, 860, y, 16, '#ffd166', 'bold', 'right');
      y += 30;
    }
    text(ctx, s.stats.earned >= world.goalCoins() ? 'Season goal smashed! The market loves your garden.' : `Season goal was ${world.goalCoins()} coins — plant for the orders next year.`, 640, y + 14, 13, '#9ec2a2', 'normal', 'center');
    button(ctx, s.ui.clickables, 'again', 470, 480, 170, 46, 'Next Year →', true, '#79c25f');
    button(ctx, s.ui.clickables, 'title', 670, 480, 170, 46, 'Title Screen', true, '#5a7a9e');
  }

  function drawHelp(world) {
    const s = world.state;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.65)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 340, 130, 600, 400, 'rgba(12, 20, 14, 0.94)');
    text(ctx, 'How to play', 640, 180, 28, '#ffe9a8', 'bold', 'center');
    const lines = [
      '1–5  Choose a seed, then click empty soil to plant it.',
      'W  Watering can — click a crop to water it (3 drops).',
      'F  Fertiliser (3 coins) — one extra growth stage tomorrow.',
      'X  Shovel — clear weeds and aphids.',
      'Click a ripe crop (READY!) to harvest it.',
      'Sell harvests, or Deliver them to market orders for more.',
      'Space  End the day. Crops grow only on watered days.',
      'Each crop loves one season and grows twice as fast in it.',
      'M  Sound on/off · H  This help · Esc  Title screen',
    ];
    let y = 220;
    for (const line of lines) {
      text(ctx, line, 380, y, 15, '#e8e6da', 'normal');
      y += 30;
    }
    button(ctx, s.ui.clickables, 'help-close', 560, 480, 160, 40, 'Close', true, '#e8b25a');
  }

  return {
    draw(world, t) {
      const s = world.state;
      s.ui.clickables = [];
      const season = world.season();
      drawBackground(season, t);
      drawHeader(world, t);
      drawLeftPanel(world);
      drawGarden(world, t);
      drawRightPanel(world);
      drawFooter(world);
      if (s.screen === SCREEN_TITLE) drawTitle(world, t);
      else if (s.screen === SCREEN_SUMMARY) drawSummary(world);
      if (s.helpOpen) drawHelp(world);
      // Hide the system cursor when the watering can is in hand; the can is the cursor.
      canvas.style.cursor = s.tool === 'water' && s.screen === 'play' ? 'none' : 'default';
    },
  };
}
