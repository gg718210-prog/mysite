const seed = 174074637;
const speed = 1.00;
const amount = 0.42;
const direction = 1;
const travel = 14 * amount;

function phaseFor(channel: number) {
  let value = seed ^ Math.imul(channel + 1, 0x9e3779b9);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296 * Math.PI * 2;
}

const blobs = Array.from({ length: 4 }, (_, index) => {
  const phaseX = phaseFor(index * 2);
  const phaseY = phaseFor(index * 2 + 1);
  return {
    x: `--mono-x-${index}`,
    y: `--mono-y-${index}`,
    phaseX,
    phaseY,
    startX: Math.sin(phaseX),
    startY: Math.sin(phaseY),
  };
});

export function animateSlowMono(layer: HTMLElement) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let t = 0;
  let previous: number | undefined;

  function draw(now: number) {
    if (reducedMotion.matches || document.hidden) {
      syncMotion();
      return;
    }

    if (previous !== undefined) t += (now - previous) / 1000;
    previous = now;
    const ph = t * speed;
    const spin = ph * direction;

    for (const blob of blobs) {
      const x = (Math.sin(spin * 0.55 + blob.phaseX) - blob.startX) * travel;
      const y = (Math.sin(spin * 0.43 + blob.phaseY) - blob.startY) * travel;
      layer.style.setProperty(blob.x, `${x}%`);
      layer.style.setProperty(blob.y, `${y}%`);
    }

    frame = requestAnimationFrame(draw);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = undefined;

    if (reducedMotion.matches) {
      t = 0;
      for (const blob of blobs) {
        layer.style.removeProperty(blob.x);
        layer.style.removeProperty(blob.y);
      }
    } else if (!document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  reducedMotion.addEventListener("change", syncMotion);
  document.addEventListener("visibilitychange", syncMotion);
  syncMotion();
}
