"use client";

import * as React from "react";
import * as THREE from "three";
import { BELT_INNER, BELT_OUTER, beltDensity, rockSize } from "./planet-orbits";
import {
  dustVertex, moonFragment, moonVertex, pointFragment, rockFragment, rockVertex,
  starVertex, surfaceMapFragment, surfaceMapVertex,
} from "./planet-shaders";

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function beltOrbits(count: number, dust: boolean) {
  const random = randomSource(dust ? 11 : 7);
  const orbit = new Float32Array(count * 4);

  for (let index = 0; index < count; index++) {
    const offset = index * 4;
    let position: number;
    do {
      position = random();
    } while (random() >= beltDensity(position));
    orbit[offset] = THREE.MathUtils.lerp(BELT_INNER, BELT_OUTER, position);
    orbit[offset + 1] = random() * Math.PI * 2;
    orbit[offset + 2] = (random() - random()) * (dust ? 0.24 : 0.17);
    const size = random();
    orbit[offset + 3] = dust ? 0.65 + size * 1.42 : rockSize(size);
  }

  return orbit;
}

function chippedRockShape() {
  const source = new THREE.IcosahedronGeometry(1, 1);
  const positions = source.getAttribute("position");
  const vertices: number[] = [];
  const faces: number[] = [];
  const vertexIndices = new Map<string, number>();
  const random = randomSource(91);
  const planes = Array.from({ length: 6 }, () => {
    const height = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(1 - height * height);
    return {
      normal: new THREE.Vector3(Math.cos(angle) * radius, height, Math.sin(angle) * radius),
      offset: 0.62 + random() * 0.28,
    };
  });
  const vertex = new THREE.Vector3();

  for (let index = 0; index < positions.count; index++) {
    vertex.fromBufferAttribute(positions, index);
    const { x, y, z } = vertex;
    const key = [x, y, z].map(value => Math.round(value * 100000)).join(",");
    const cached = vertexIndices.get(key);
    if (cached !== undefined) {
      faces.push(cached);
      continue;
    }

    vertex.multiplyScalar(1 + 0.16 * Math.sin(x * 5 + y * 4 - z * 3)
      + 0.07 * Math.sin(x * 9 - y * 6 + z * 7));
    for (const { normal, offset } of planes) {
      const protrusion = vertex.dot(normal) - offset;
      if (protrusion > 0) vertex.addScaledVector(normal, -protrusion * 0.92);
    }
    const next = vertices.length / 3;
    vertexIndices.set(key, next);
    faces.push(next);
    vertices.push(vertex.x, vertex.y, vertex.z);
  }

  source.dispose();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

function rockGeometry(count: number) {
  const spin = new Float32Array(count * 4);
  const shape = new Float32Array(count * 4);
  const random = randomSource(112);

  for (let index = 0; index < count; index++) {
    const offset = index * 4;
    const y = random() * 2 - 1;
    const azimuth = random() * Math.PI * 2;
    const radius = Math.sqrt(1 - y * y);
    spin.set([radius * Math.cos(azimuth), y, radius * Math.sin(azimuth), (random() - 0.5) * 1.03], offset);
    shape.set([0.78 + random() * 0.57, 0.66 + random() * 0.52, 0.74 + random() * 0.49, 0.27 + random() * 0.66], offset);
  }

  const geometry = chippedRockShape();
  geometry.instanceCount = count;
  geometry.setAttribute("aOrbit", new THREE.InstancedBufferAttribute(beltOrbits(count, false), 4));
  geometry.setAttribute("aSpin", new THREE.InstancedBufferAttribute(spin, 4));
  geometry.setAttribute("aShape", new THREE.InstancedBufferAttribute(shape, 4));
  return geometry;
}

function dustGeometry(count: number) {
  const random = randomSource(598);
  const opacity = Float32Array.from({ length: count }, () => 0.13 + random() ** 3 * 0.48);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aOrbit", new THREE.BufferAttribute(beltOrbits(count, true), 4));
  geometry.setAttribute("aOpacity", new THREE.BufferAttribute(opacity, 1));
  return geometry;
}

function starGeometry() {
  const random = randomSource(860);
  const count = 145;
  const position = new Float32Array(count * 3);
  const appearance = new Float32Array(count * 2);

  for (let index = 0; index < count; index++) {
    position[index * 3] = (random() - 0.5) * 7.6;
    position[index * 3 + 1] = (random() - 0.5) * 5.3;
    position[index * 3 + 2] = -3;
    appearance[index * 2] = 0.8 + random() ** 4 * 2.45;
    appearance[index * 2 + 1] = 0.10 + random() ** 2 * 0.59;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("aStar", new THREE.BufferAttribute(appearance, 2));
  return geometry;
}

function mountScene(host: HTMLDivElement) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    depth: true,
    powerPreference: "low-power",
    preserveDrawingBuffer: true,
  });
  if (!context) return;

  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const surface = new THREE.WebGLRenderTarget(768, 384, {
    wrapS: THREE.RepeatWrapping,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const surfacePass = new THREE.Scene();
  const surfaceCamera = new THREE.Camera();
  const surfaceQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: surfaceMapVertex,
      fragmentShader: surfaceMapFragment,
      depthTest: false,
      depthWrite: false,
    }),
  );
  surfaceQuad.frustumCulled = false;
  surfacePass.add(surfaceQuad);
  const frameHalfHeight = 2.22;
  const camera = new THREE.OrthographicCamera(-3, 3, frameHalfHeight, -frameHalfHeight, 0.1, 25);
  camera.position.z = 9;
  const light = new THREE.Vector3(-0.67, 0.53, 0.61).normalize();
  const ringNormal = new THREE.Vector3(0, 1, 0);
  const time = { value: 0 };
  const pixelRatio = { value: 1 };
  const lightUniform = { value: light };
  const ring = new THREE.Group();
  ring.rotation.set(0.52, 0, 0.43, "ZYX");
  ringNormal.applyEuler(ring.rotation);

  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: moonVertex,
      fragmentShader: moonFragment,
      uniforms: {
        uSurf: { value: surface.texture },
        uLight: lightUniform,
        uRingNormal: { value: ringNormal },
        uPixelRatio: pixelRatio,
      },
    }),
  );
  const rocks = new THREE.Mesh(
    rockGeometry(3100),
    new THREE.ShaderMaterial({
      vertexShader: rockVertex,
      fragmentShader: rockFragment,
      uniforms: { uTime: time, uLight: lightUniform },
    }),
  );
  rocks.frustumCulled = false;
  const dust = new THREE.Points(
    dustGeometry(4900),
    new THREE.ShaderMaterial({
      vertexShader: dustVertex,
      fragmentShader: pointFragment,
      uniforms: { uTime: time, uPixelRatio: pixelRatio, uLight: lightUniform },
      transparent: true,
      depthWrite: false,
    }),
  );
  dust.frustumCulled = false;
  const stars = new THREE.Points(
    starGeometry(),
    new THREE.ShaderMaterial({
      vertexShader: starVertex,
      fragmentShader: pointFragment,
      uniforms: { uPixelRatio: pixelRatio },
      transparent: true,
      depthWrite: false,
    }),
  );
  ring.add(rocks, dust);
  scene.add(stars, planet, ring);
  host.append(canvas);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let lastTime = 0;
  let inView = true;
  let contextLost = false;
  let canvasWidth = 0;
  let canvasHeight = 0;

  function bakeSurface() {
    renderer.setRenderTarget(surface);
    renderer.render(surfacePass, surfaceCamera);
    renderer.setRenderTarget(null);
  }

  function draw() {
    renderer.render(scene, camera);
    if (!host.hasAttribute("data-rendered")) host.dataset.rendered = "";
  }

  function tick(now: number) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    time.value += dt;
    planet.rotation.set(0.15, time.value * 0.043, -0.07);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function reconcile() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    if (contextLost || document.hidden || !inView) return;
    if (reducedMotion.matches) {
      draw();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height || contextLost) return;
    const scale = width < 500 ? 1.15 : 1.35;
    const ratio = Math.min(window.devicePixelRatio || 1, scale);
    if (canvasWidth === width && canvasHeight === height && pixelRatio.value === ratio) return;
    canvasWidth = width;
    canvasHeight = height;
    if (pixelRatio.value !== ratio) {
      pixelRatio.value = ratio;
      renderer.setPixelRatio(ratio);
    }
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfWidth = frameHalfHeight * Math.max(aspect, 1);
    const halfHeight = halfWidth / aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    if (!document.hidden) draw();
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.rendered;
    reconcile();
  }

  function onContextRestored() {
    contextLost = false;
    canvasWidth = 0;
    bakeSurface();
    resize();
    reconcile();
  }

  const intersection = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    reconcile();
  });
  const sizing = new ResizeObserver(resize);
  sizing.observe(host);
  intersection.observe(host);
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  document.addEventListener("visibilitychange", reconcile);
  reducedMotion.addEventListener("change", reconcile);
  bakeSurface();
  resize();
  reconcile();

  return () => {
    cancelAnimationFrame(frame);
    intersection.disconnect();
    sizing.disconnect();
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    document.removeEventListener("visibilitychange", reconcile);
    reducedMotion.removeEventListener("change", reconcile);
    for (const mesh of [planet, rocks, dust, stars]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    surfaceQuad.geometry.dispose();
    surfaceQuad.material.dispose();
    surface.dispose();
    renderer.dispose();
    canvas.remove();
    delete host.dataset.rendered;
  };
}

export function AsteroidBeltPlanet() {
  const host = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!host.current) return;
    // The static frame stays visible if the graphics context cannot be started.
    try {
      return mountScene(host.current);
    } catch (error) {
      console.warn("Asteroid belt preview could not start.", error);
    }
  }, []);

  return <div ref={host} className="planet-canvas" />;
}
