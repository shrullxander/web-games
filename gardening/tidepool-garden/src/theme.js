// Tidepool Garden's sky life: waves, bubbles and sea spray over the shore.
export function drawThemeFx(ctx, t, seasonName) {
  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = '#bfe8ff';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i += 1) {
    const y = 120 + i * 60 + Math.sin(t * 0.8 + i * 2) * 8;
    ctx.beginPath();
    for (let x = 0; x <= 1280; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.02 + t + i) * 6);
    ctx.stroke();
  }
  ctx.restore();
  for (let i = 0; i < 10; i += 1) {
    const bx = (i * 173.3 + Math.sin(t * 0.5 + i) * 20 + 1280) % 1280;
    const by = 60 + ((i * 89.7) % 180) - ((t * 12 + i * 40) % 180) * 0 + ((i * 31) % 60);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#dff4ff';
    ctx.beginPath();
    ctx.arc(bx, by, 3 + (i % 3), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
