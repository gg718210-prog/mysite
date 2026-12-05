import { createRoot } from "react-dom/client";
import { AsteroidBeltPlanet } from "@/components/ui/asteroid-belt-planet";
import { LiquidGlassNavbar } from "@/components/ui/liquid-glass-navbar";
import { animateSlowMono } from "@/components/ui/slow-mono";
import "./project-filters";

const planet = document.querySelector<HTMLElement>("#planet-scene");
if (planet) createRoot(planet).render(<AsteroidBeltPlanet />);

const liquidNav = document.querySelector<HTMLElement>("#liquid-nav-effect");
if (liquidNav) createRoot(liquidNav).render(<LiquidGlassNavbar />);

const slowMono = document.querySelector<HTMLElement>(".slow-mono");
if (slowMono) animateSlowMono(slowMono);
