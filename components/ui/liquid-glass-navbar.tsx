"use client";

import * as React from "react";
import { createLiquidMotion } from "./liquid-motion";
import { createLiquidWater, type LiquidRipple } from "./liquid-water";

const iconMotion: Record<string, Keyframe[]> = {
  glow: [
    { transform: "none", filter: "none" },
    { offset: .36, transform: "translateY(-3px) scale(1.08)", filter: "drop-shadow(0 0 3px #f4e3b697)" },
    { transform: "none", filter: "none" },
  ],
  wave: [
    { transform: "none" },
    { offset: .26, transform: "rotate(-12deg)" },
    { offset: .52, transform: "rotate(9deg)" },
    { offset: .74, transform: "rotate(-4deg)" },
    { transform: "none" },
  ],
};

function mountNavigation(nav: HTMLElement, surface: HTMLElement, canvas: HTMLCanvasElement) {
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a[href]"));
  const dropElements = Array.from(surface.querySelectorAll<HTMLSpanElement>(".liquid-nav-drop"));
  const rippleElements = Array.from(surface.querySelectorAll<HTMLSpanElement>(".liquid-nav-ripple"));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motion = createLiquidMotion();
  let selected: HTMLAnchorElement | undefined;
  let water: ReturnType<typeof createLiquidWater>;
  let attemptedWater = false;
  let icon: Animation | undefined;
  let ripples: LiquidRipple[] = [];
  let activationTimer: number | undefined;
  let frame = 0;
  let lastTime = 0;
  let moving = false;

  function targetFor(link: HTMLAnchorElement) {
    const bounds = surface.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    return {
      x: item.left - bounds.left + item.width / 2,
      y: item.top - bounds.top + item.height / 2,
      width: item.width - 4,
      radius: item.height / 2 - 4,
      scale: 1,
    };
  }

  function addRipple(x: number, y: number, strength: number) {
    ripples = [...ripples.slice(-2), { x, y, progress: 0, strength }];
  }

  function paint() {
    if (!selected) return;
    const drops = motion.drops();
    if (!attemptedWater && !reducedMotion.matches) {
      attemptedWater = true;
      water = createLiquidWater(canvas);
    }

    const rendered = !reducedMotion.matches && water?.draw(surface.getBoundingClientRect(), drops, ripples);
    if (rendered) {
      if (!surface.hasAttribute("data-water")) surface.dataset.water = "on";
    } else if (surface.hasAttribute("data-water")) {
      delete surface.dataset.water;
    }

    dropElements.forEach((element, index) => {
      const drop = drops[index];
      if (!drop) {
        element.style.opacity = "0";
        return;
      }
      const { x, y, width, radius, scale } = drop;
      element.style.cssText = `width:${width}px;height:${radius * 2}px;opacity:1;transform:translate(${x - width / 2}px,${y - radius}px) scaleY(${scale})`;
    });

    if (!rendered) {
      rippleElements.forEach((element, index) => {
        const ripple = ripples[index];
        if (!ripple) {
          element.style.opacity = "0";
          return;
        }
        const { x, y, progress, strength } = ripple;
        const alpha = Math.min(progress * 7, 1) * (1 - progress) * strength * .43;
        element.style.cssText = `opacity:${alpha};transform:translate(${x}px,${y}px) translate(-50%,-50%) scale(${.23 + progress * 1.31})`;
      });
    }
  }

  function tick(now: number) {
    frame = 0;
    const dt = Math.max(0, Math.min((now - lastTime) / 1000, .2));
    lastTime = now;
    ripples = ripples.filter(ripple => {
      ripple.progress += dt / .42;
      return ripple.progress < 1;
    });

    // Keep the spring timing on slower renderers without stepping over a split.
    let remaining = dt;
    while (moving && remaining > .0001) {
      const step = Math.min(remaining, 1 / 120);
      remaining -= step;
      const next = motion.step(step);
      moving = next.moving;
      if (next.merged && selected) {
        const { x, y } = targetFor(selected);
        addRipple(x, y, .48);
      }
    }
    paint();
    if (moving || ripples.length) frame = requestAnimationFrame(tick);
  }

  function align() {
    cancelAnimationFrame(frame);
    frame = 0;
    moving = false;
    ripples = [];
    if (reducedMotion.matches) icon?.cancel();
    if (selected) motion.snap(targetFor(selected));
    paint();
  }

  function restoreWater() {
    water = undefined;
    attemptedWater = false;
    paint();
  }

  function loseWater(event: Event) {
    event.preventDefault();
    delete surface.dataset.water;
    paint();
  }

  function syncCurrentLocation() {
    for (const link of links) {
      if (link.getAttribute("href") === window.location.hash) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }

  function onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || !links.includes(link)) return;

    window.clearTimeout(activationTimer);
    const animate = !reducedMotion.matches;
    const first = links[0];
    const last = links.at(-1);
    const longJump = links.length > 2 && ((selected === first && link === last) || (selected === last && link === first));
    selected = link;
    const target = targetFor(link);
    if (animate) {
      motion.move(target, longJump);
      moving = true;
      const bounds = surface.getBoundingClientRect();
      addRipple(event.detail ? event.clientX - bounds.left : target.x,
        event.detail ? event.clientY - bounds.top : target.y, .86);
      const glyph = link.querySelector<SVGElement>("svg[data-nav-fx]");
      const effect = glyph?.dataset.navFx;
      icon?.cancel();
      if (glyph?.animate && effect && iconMotion[effect]) {
        icon = glyph.animate(iconMotion[effect], { duration: 540, easing: "ease-in-out" });
      }
      if (!frame) {
        lastTime = performance.now();
        frame = requestAnimationFrame(tick);
      }
    } else {
      align();
    }

    const href = link.getAttribute("href");
    if (!animate || !href?.startsWith("#")) return;
    const section = document.getElementById(href.slice(1));
    if (!section) return;
    event.preventDefault();
    // Let the active drop start moving before the header scrolls out of view.
    activationTimer = window.setTimeout(() => {
      if (window.location.hash === href) section.scrollIntoView();
      else window.location.hash = href;
    }, longJump ? 325 : 145);
  }

  selected = links.find(link => link.getAttribute("href") === window.location.hash);
  align();
  syncCurrentLocation();

  const resize = new ResizeObserver(align);
  resize.observe(nav);
  for (const link of links) resize.observe(link);
  nav.addEventListener("click", onClick);
  canvas.addEventListener("webglcontextlost", loseWater);
  canvas.addEventListener("webglcontextrestored", restoreWater);
  window.addEventListener("hashchange", syncCurrentLocation);
  reducedMotion.addEventListener("change", align);
  return () => {
    resize.disconnect();
    icon?.cancel();
    cancelAnimationFrame(frame);
    water?.dispose();
    delete surface.dataset.water;
    window.clearTimeout(activationTimer);
    nav.removeEventListener("click", onClick);
    canvas.removeEventListener("webglcontextlost", loseWater);
    canvas.removeEventListener("webglcontextrestored", restoreWater);
    window.removeEventListener("hashchange", syncCurrentLocation);
    reducedMotion.removeEventListener("change", align);
  };
}

export function LiquidGlassNavbar() {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const surface = canvas?.parentElement;
    const nav = surface?.closest("nav");
    if (canvas && surface && nav) return mountNavigation(nav, surface, canvas);
  }, []);

  return (
    <>
      {[0, 1, 2, 3, 4].map(index => <span key={index} className="liquid-nav-drop" />)}
      {[0, 1, 2].map(index => <span key={index} className="liquid-nav-ripple" />)}
      <canvas className="liquid-nav-water" ref={canvasRef} />
    </>
  );
}
