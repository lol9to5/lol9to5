// Background type that scatters away from the cursor, like a damaged printout.
(() => {
  const canvas = document.querySelector('canvas.field');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const words = 'Your music on your own label. Send us your songs. Keep your artists, releases and royalties in one place. Artist. Label. Business. Max.'.split(' ');
  let chars = [], mouse = null, frame = 0, seed, width, height;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function build() {
    ({ width, height } = canvas.getBoundingClientRect());
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
    const step = ctx.measureText('m').width, column = width < 700 ? width / 2 : width / 4;
    chars = [];
    seed = 925;
    let word = 0;
    for (let x = 16; x < width; x += column) {
      for (let y = 20; y < height; y += 22) {
        let line = '';
        const length = ((column - 32) / step) * (0.4 + random() * 0.6);
        while (line.length < length) line += `${words[word++ % words.length]}${random() < 0.12 ? '        ' : ' '}`;
        [...line.slice(0, length)].forEach((c, i) => {
          if (c !== ' ' && random() > 0.04) chars.push({ c, hx: x + i * step, hy: y, x: x + i * step, y, vx: 0, vy: 0 });
        });
      }
    }
    draw();
  }

  function draw() {
    frame = 0;
    let moving = false;
    ctx.clearRect(0, 0, width, height);
    for (const p of chars) {
      if (mouse) {
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy) || 1;
        if (d < 140) {
          const force = (1 - d / 140) ** 2 * 5;
          p.vx += (dx / d) * force;
          p.vy += (dy / d) * force;
        }
      }
      p.vx = (p.vx + (p.hx - p.x) * 0.05) * 0.84;
      p.vy = (p.vy + (p.hy - p.y) * 0.05) * 0.84;
      p.x += p.vx;
      p.y += p.vy;
      const away = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
      if (away > 0.3 || Math.abs(p.vx) + Math.abs(p.vy) > 0.05) moving = true;
      ctx.fillStyle = away > 14 ? '#ff3b22' : away > 2 ? 'rgba(241,241,238,.6)' : 'rgba(241,241,238,.1)';
      ctx.fillText(p.c, p.x, p.y);
    }
    if (moving) wake();
  }
  const wake = () => { frame ||= requestAnimationFrame(draw); };

  const area = canvas.parentElement;
  area.addEventListener('pointermove', (e) => {
    if (still.matches || e.pointerType !== 'mouse') return;
    const box = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - box.left, y: e.clientY - box.top };
    wake();
  });
  area.addEventListener('pointerleave', () => { mouse = null; wake(); });
  new ResizeObserver(build).observe(canvas);
})();
