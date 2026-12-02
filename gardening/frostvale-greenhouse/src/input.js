// Keyboard and mouse: the player picks a seed or a tool, then clicks a bed. Clicks
// are answered against the rectangles the renderer registered this frame
// (world.state.ui.clickables) before any plot is hit-tested.

import { CROPS, FIELD } from './config.js';
import { plotRect } from './render.js';

function toLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * FIELD.width,
    y: ((clientY - rect.top) / rect.height) * FIELD.height,
  };
}

function hit(clickables, x, y) {
  for (let i = clickables.length - 1; i >= 0; i -= 1) {
    const c = clickables[i];
    if (c.enabled && x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c.id;
  }
  return null;
}

export function createInput(canvas, world, audio) {
  const s = world.state;

  function apply(result) {
    if (!result) return;
    if (result.msg) {
      // The footer shows the latest messages from the world's log.
      s.log.unshift(result.msg);
      if (s.log.length > 4) s.log.length = 4;
    }
    audio.play(result.ok ? result.sound : 'error');
  }

  function doPlotAction(index) {
    if (s.screen !== 'play') return;
    const plot = s.plots[index];
    if (!plot) return;
    // A ripe crop is always harvested on click, whatever tool is in hand.
    if (plot.crop && isMatureCrop(plot)) { apply(world.harvestAt(index)); return; }
    if (plot.weed || plot.pest) { apply(world.clearAt(index)); return; }
    if (plot.crop && s.tool === 'fertiliser') { apply(world.fertiliseAt(index)); return; }
    if (plot.crop && s.tool === 'water') { apply(world.waterAt(index)); return; }
    if (!plot.crop) { apply(world.plantAt(index)); return; }
    apply({ ok: false, msg: 'That crop is still growing — keep it watered.', sound: 'error' });
  }

  function isMatureCrop(plot) {
    return plot.crop && plot.crop.growth >= plot.crop.growDays;
  }

  function dispatch(id) {
    if (id === 'start') { apply(world.startGame()); return; }
    if (id === 'again') { apply(world.nextYear()); return; }
    if (id === 'title') { s.screen = 'title'; audio.play('click'); return; }
    // Gameplay buttons only answer while actually playing: the title and
    // summary screens sit over the same panels, and their buttons must not
    // leak through (the overlay's own buttons are handled above).
    if (s.screen !== 'play' && id !== 'sound' && id !== 'help' && id !== 'help-close') return;
    if (id === 'endday') { apply(world.endDay()); return; }
    if (id === 'sell') { apply(world.sellAll()); return; }
    if (id === 'sound') {
      s.muted = !s.muted;
      audio.setMuted(s.muted);
      audio.play('click');
      return;
    }
    if (id === 'help') { s.helpOpen = true; audio.play('click'); return; }
    if (id === 'help-close') { s.helpOpen = false; audio.play('click'); return; }
    if (id.startsWith('seed:')) {
      const cropId = id.slice(5);
      s.selectedSeed = cropId;
      s.tool = 'water';
      audio.play('click');
      return;
    }
    if (id.startsWith('buy:')) { apply(world.buySeed(id.slice(4))); return; }
    if (id.startsWith('tool:')) {
      world.selectTool(id.slice(5));
      audio.play('click');
      return;
    }
    if (id.startsWith('order:')) { apply(world.deliverOrder(Number(id.slice(6)))); return; }
  }

  canvas.addEventListener('mousemove', (event) => {
    s.mouse = toLogical(canvas, event.clientX, event.clientY);
  });

  canvas.addEventListener('click', (event) => {
    audio.unlock();
    const p = toLogical(canvas, event.clientX, event.clientY);
    s.mouse = p;
    if (s.helpOpen) {
      const id = hit(s.ui.clickables, p.x, p.y);
      if (id === 'help-close') dispatch(id);
      return;
    }
    const id = hit(s.ui.clickables, p.x, p.y);
    if (id) { dispatch(id); return; }
    if (s.screen !== 'play') return;
    for (let i = 0; i < s.plots.length; i += 1) {
      const r = plotRect(i);
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        doPlotAction(i);
        return;
      }
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    audio.unlock();
    if (key === 'm') {
      s.muted = !s.muted;
      audio.setMuted(s.muted);
      return;
    }
    if (key === 'h') { s.helpOpen = !s.helpOpen; audio.play('click'); return; }
    if (key === 'escape') {
      if (s.helpOpen) s.helpOpen = false;
      else if (s.screen === 'play') s.screen = 'title';
      return;
    }
    if (s.screen === 'title' && (key === 'enter' || key === ' ')) { apply(world.startGame()); return; }
    if (s.screen === 'summary' && key === 'enter') { apply(world.nextYear()); return; }
    if (s.screen !== 'play' || s.helpOpen) return;
    const crop = CROPS.find((c) => c.key === key);
    if (crop) {
      s.selectedSeed = crop.id;
      s.tool = 'water';
      audio.play('click');
      return;
    }
    if (key === 'w') { world.selectTool('water'); audio.play('click'); }
    else if (key === 'f') { world.selectTool('fertiliser'); audio.play('click'); }
    else if (key === 'x') { world.selectTool('shovel'); audio.play('click'); }
    else if (key === ' ') { event.preventDefault(); apply(world.endDay()); }
  });
}
