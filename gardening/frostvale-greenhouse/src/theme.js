// Frostvale Greenhouse's sky life: falling snow and frost sparkles.
export function drawThemeFx(ctx, t, seasonName) {
  for (let i = 0; i < 24; i += 1) {
    const sx = (i * 167.7 + Math.sin(t * 0.5 + i) * 16 + 1280) % 1280;
    const sy = 20 + ((i * 113.3 + t * 22) % 260);
    ctx.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(t + i));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, 2 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (seasonName === 'Winter') {
    ctx.strokeStyle = 'rgba(190, 232, 255, 0.7)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i += 1) {
      const fx = 120 + i * 320;
      const fy = 90;
      for (let a = 0; a < 6; a += 1) {
        const ang = (a / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(ang) * 12, fy + Math.sin(ang) * 12);
        ctx.stroke();
      }
    }
  }
}
