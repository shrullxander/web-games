// Emberroot Farm's sky life: drifting embers and falling autumn leaves.
export function drawThemeFx(ctx, t, seasonName) {
  for (let i = 0; i < 12; i += 1) {
    const ex = (i * 211.7 + Math.sin(t * 0.4 + i * 2.3) * 30 + 1280) % 1280;
    const ey = 60 + ((i * 97.7) % 200) + Math.sin(t * 0.6 + i) * 10;
    ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t * 1.5 + i * 1.7));
    ctx.fillStyle = i % 2 ? '#ff8a3a' : '#ffb347';
    ctx.beginPath();
    ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (seasonName === 'Autumn') {
    for (let i = 0; i < 6; i += 1) {
      const lx = (i * 307.3 + t * 18 + 1280) % 1280;
      const ly = 70 + ((i * 53.1 + t * 24) % 180);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(Math.sin(t + i) * 0.6);
      ctx.fillStyle = '#e08a3a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
