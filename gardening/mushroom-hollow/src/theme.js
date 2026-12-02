// Mushroom Hollow's sky life: drifting spores and fireflies in the dark.
export function drawThemeFx(ctx, t, seasonName) {
  for (let i = 0; i < 16; i += 1) {
    const sx = (i * 197.7 + Math.sin(t * 0.4 + i * 2.3) * 26 + 1280) % 1280;
    const sy = 60 + ((i * 83.3) % 220) + Math.cos(t * 0.6 + i) * 10;
    ctx.globalAlpha = 0.3 + 0.4 * Math.abs(Math.sin(t * 1.2 + i * 1.7));
    ctx.fillStyle = '#d9c2ff';
    ctx.beginPath();
    ctx.arc(sx, sy, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i += 1) {
    const fx = (i * 251.7 + Math.sin(t * 0.5 + i * 2.3) * 30 + 1280) % 1280;
    const fy = 200 + ((i * 131.3) % 160) + Math.cos(t * 0.7 + i) * 12;
    ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 1.5 + i * 1.7));
    ctx.fillStyle = '#9ae8a8';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
