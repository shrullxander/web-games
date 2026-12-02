// Dustbowl Garden's sky life: drifting dust, heat shimmer and the rare rain.
// Drawn behind the panels, so it tints the garden's edges without covering play.

export function drawThemeFx(ctx, t, seasonName) {
  // Heat shimmer: pale gold bands rising over the cracked earth.
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#ffd166';
  for (let i = 0; i < 3; i += 1) {
    const wob = Math.sin(t * 0.7 + i * 2) * 24;
    ctx.beginPath();
    ctx.moveTo(0, 120 + i * 110 + wob);
    ctx.lineTo(1280, 180 + i * 130 - wob);
    ctx.lineTo(1280, 230 + i * 130 - wob);
    ctx.lineTo(0, 170 + i * 110 + wob);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Dust motes drifting sideways on the dry wind.
  for (let i = 0; i < 14; i += 1) {
    const dx = (i * 197.7 + t * 26 + 1280) % 1280;
    const dy = 60 + ((i * 83.3) % 220) + Math.sin(t * 0.6 + i) * 8;
    ctx.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(t * 1.1 + i * 1.7));
    ctx.fillStyle = '#d8b078';
    ctx.beginPath();
    ctx.arc(dx, dy, 2 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // A rare rain shower: thin blue streaks, only in Winter and Spring.
  if (seasonName === 'Winter' || seasonName === 'Spring') {
    ctx.strokeStyle = 'rgba(150, 200, 255, 0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 10; i += 1) {
      const rx = (i * 173.3 + t * 30) % 1280;
      const ry = 60 + ((i * 113.3 + t * 90) % 200);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 18);
      ctx.stroke();
    }
  }
}
