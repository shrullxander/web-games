// Starfall Orchard's sky life: twinkling stars and the odd shooting star.
export function drawThemeFx(ctx, t, seasonName) {
  for (let i = 0; i < 40; i += 1) {
    const sx = (i * 173.3) % 1280;
    const sy = (i * 97.7) % 260;
    ctx.globalAlpha = 0.3 + 0.6 * Math.abs(Math.sin(t * 0.7 + i));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  const phase = (t % 9) / 9;
  if (phase < 0.25) {
    const sx = 200 + phase * 4 * 500;
    const sy = 60 + phase * 4 * 120;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 40, sy - 18);
    ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(sx, sy, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
