import { BELT_GAPS, BELT_INNER, BELT_OUTER, ORBIT_K } from "./planet-orbits";

const surfaceNoise = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 u = fract(p);
    u = u * u * (3.0 - 2.0 * u);
    float a = mix(mix(hash13(i), hash13(i + vec3(1,0,0)), u.x),
                  mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), u.x), u.y);
    float b = mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), u.x),
                  mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), u.x), u.y);
    return mix(a, b, u.z);
  }
`;

const lighting = /* glsl */ `
  uniform vec3 uLight;

  float planetShadow(vec3 point) {
    float alongLight = dot(point, uLight);
    if (alongLight > 0.0) return 1.0;
    float distanceFromRay = length(point - alongLight * uLight);
    return smoothstep(0.96, 1.04, distanceFromRay);
  }
`;

const bumpMapping = /* glsl */ `
  vec3 reliefNormal(vec3 normal, vec3 world, float height) {
    vec3 dx = dFdx(world);
    vec3 dy = dFdy(world);
    vec3 acrossX = cross(dy, normal);
    vec3 acrossY = cross(normal, dx);
    float determinant = dot(dx, acrossX);
    vec3 gradient = sign(determinant) * (dFdx(height) * acrossX + dFdy(height) * acrossY);
    return normalize(max(abs(determinant), 0.0000001) * normal - gradient);
  }
`;

const orbitalMotion = /* glsl */ `
  uniform float uTime;
  attribute vec4 aOrbit;

  vec3 orbitalCenter() {
    float angle = aOrbit.y + uTime * ${ORBIT_K} / pow(aOrbit.x, 1.5);
    return vec3(cos(angle) * aOrbit.x, aOrbit.z, -sin(angle) * aOrbit.x);
  }

  vec3 rotateAround(vec3 vertex, vec3 axis, float angle) {
    return vertex * cos(angle) + cross(axis, vertex) * sin(angle)
      + axis * dot(axis, vertex) * (1.0 - cos(angle));
  }
`;

const beltGapShadows = BELT_GAPS.map(({ center, width, depth }) => /* glsl */ `
    gap = (position - ${center}) / ${width};
    band *= 1.0 - ${depth} * exp(-gap * gap);
`).join("");

export const surfaceMapVertex = /* glsl */ `
  varying vec2 vMapUv;
  void main() {
    vMapUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const surfaceMapFragment = surfaceNoise + /* glsl */ `
  varying vec2 vMapUv;
  const float PI = 3.14159265;

  vec2 craterTerrain(vec3 direction) {
    float height = 0.0;
    float ejecta = 0.0;
    for (int i = 0; i < 72; i++) {
      float index = float(i);
      float y = 1.0 - 2.0 * (index + 0.5) / 72.0;
      float azimuth = index * 2.399963 + 0.35;
      float radius = sqrt(1.0 - y*y);
      vec3 center = vec3(cos(azimuth) * radius, y, sin(azimuth) * radius);
      float seed = hash13(vec3(index, 6.3, 18.0));
      float size = i < 14 ? mix(0.105, 0.258, seed) : mix(0.025, 0.115, seed * seed);
      vec3 delta = direction - center;
      float distance = length(delta) / size;
      if (distance > 1.82) continue;

      float edge = noise3(direction * (7.0 / size) + index);
      float d = distance * mix(0.93, 1.10, edge);
      float floorBowl = 1.0 - smoothstep(0.23, 0.94, d);
      float rim = smoothstep(0.70, 0.95, d) * (1.0 - smoothstep(0.98, 1.30, d));
      float terraces = (sin(d * 33.0) + 1.0) * 0.5
        * smoothstep(0.33, 0.50, d) * (1.0 - smoothstep(0.77, 1.01, d));
      float centerPeak = (1.0 - smoothstep(0.0, 0.24, d)) * smoothstep(0.11, 0.19, size);
      height += size * (-floorBowl * 0.120 + rim * 0.109 + terraces * 0.017 + centerPeak * 0.047);

      vec3 tangent = normalize(cross(center, vec3(0.0, 1.0, 0.0)));
      float rayAngle = atan(dot(delta, tangent), dot(delta, cross(center, tangent)));
      float rays = 0.45 + 0.55 * pow(abs(sin(rayAngle * 8.0 + index)), 5.0);
      ejecta += rays * smoothstep(0.75, 0.97, d) * (1.0 - smoothstep(1.02, 1.76, d))
        * mix(0.045, 0.135, seed);
    }
    return vec2(height, ejecta);
  }

  void main() {
    float longitude = (vMapUv.x - 0.5) * 2.0 * PI;
    float latitude = (vMapUv.y - 0.5) * PI;
    vec3 surface = vec3(cos(latitude) * cos(longitude), sin(latitude), cos(latitude) * sin(longitude));
    vec2 terrain = craterTerrain(surface);
    vec3 warped = surface * 3.0 + vec3(noise3(surface * 5.1), noise3(surface * 6.7), noise3(surface * 4.3)) * 0.65;
    float lowlands = noise3(warped) * 0.7 + noise3(surface * 10.2 + 5.0) * 0.3;
    float maria = smoothstep(0.34, 0.61, lowlands);
    float grit = noise3(surface * 48.0) * 0.65 + noise3(surface * 128.0) * 0.35;
    float land = terrain.x + (maria - 0.5) * 0.022 + (grit - 0.5) * 0.010;
    float albedo = mix(0.46, 0.83, maria) + terrain.y + (grit - 0.5) * 0.15;
    // Two linear channels retain sub-texel height precision in an 8-bit target.
    float heightCode = clamp(land * 4.0 + 0.5, 0.0, 1.0) * 255.0;
    gl_FragColor = vec4(floor(heightCode) / 255.0, fract(heightCode), albedo, 1.0);
  }
`;

export const moonVertex = /* glsl */ `
  varying vec3 vSurface;
  varying vec3 vWorld;
  varying vec3 vNormal;

  void main() {
    vSurface = position;
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

export const moonFragment = surfaceNoise + lighting + bumpMapping + /* glsl */ `
  uniform sampler2D uSurf;
  uniform vec3 uRingNormal;
  uniform float uPixelRatio;
  varying vec3 vSurface;
  varying vec3 vWorld;
  varying vec3 vNormal;
  const float PI = 3.14159265;

  vec4 surfaceAt(vec3 direction) {
    vec2 uv = vec2(atan(direction.z, direction.x) / (2.0 * PI) + 0.5,
      asin(clamp(direction.y, -1.0, 1.0)) / PI + 0.5);
    return texture2D(uSurf, uv);
  }

  float ringShadow() {
    float facing = dot(uRingNormal, uLight);
    if (abs(facing) < 0.02) return 1.0;
    float travel = -dot(uRingNormal, vWorld) / facing;
    float distanceFromCenter = length(vWorld + travel * uLight);
    float position = (distanceFromCenter - ${BELT_INNER}) / (${BELT_OUTER} - ${BELT_INNER});
    float band = smoothstep(0.0, 0.12, position) * (1.0 - smoothstep(0.72, 1.0, position));
    float gap;
    ${beltGapShadows}
    return 1.0 - band * smoothstep(0.0, 0.16, travel) * 0.35;
  }

  void main() {
    vec3 surface = normalize(vSurface);
    vec3 smoothNormal = normalize(vNormal);
    vec4 terrain = surfaceAt(surface);
    float height = (terrain.r + terrain.g / 255.0 - 0.5) * 0.31;
    height += (noise3(surface * 117.0) - 0.5) * 0.003;
    vec3 normal = reliefNormal(smoothNormal, vWorld, height);
    float light = max(dot(normal, uLight), 0.0);
    float rim = (1.0 - smoothstep(0.0, 0.36, smoothNormal.z))
      * (0.25 + 0.75 * max(dot(smoothNormal, uLight), 0.0));
    float tone = (0.045 + pow(light, 0.76) * 1.04 * ringShadow()) * terrain.b + rim * 0.091;
    float grain = hash13(vec3(floor(gl_FragCoord.xy / uPixelRatio), 5.4));
    float stipple = floor(clamp(tone, 0.0, 1.0) * 10.0 + grain) / 10.0;
    tone = mix(tone, stipple, 0.53) + (grain - 0.5) * 0.023;
    gl_FragColor = vec4(vec3(clamp(tone, 0.0, 1.0)), 1.0);
  }
`;

export const rockVertex = orbitalMotion + /* glsl */ `
  attribute vec4 aSpin;
  attribute vec4 aShape;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying float vTone;
  varying float vSize;

  void main() {
    vec3 axis = normalize(aSpin.xyz);
    float angle = aSpin.w * uTime + aOrbit.y * 7.0;
    vec3 shape = position * aShape.xyz;
    vec3 local = rotateAround(shape, axis, angle) * aOrbit.w;
    vec3 spunNormal = rotateAround(normal / aShape.xyz, axis, angle);
    vWorld = (modelMatrix * vec4(orbitalCenter() + local, 1.0)).xyz;
    vNormal = normalize(mat3(modelMatrix) * spunNormal);
    vLocal = shape * 2.2 + aOrbit.y * 13.0;
    vTone = aShape.w;
    vSize = aOrbit.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

export const rockFragment = surfaceNoise + lighting + bumpMapping + /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying float vTone;
  varying float vSize;

  void main() {
    vec3 smoothNormal = normalize(vNormal);
    vec3 faceNormal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    vec3 normal = normalize(mix(smoothNormal, faceNormal, 0.42));
    float grit = (noise3(vLocal * 3.0) * 0.6 + noise3(vLocal * 8.0) * 0.4) * vSize * 0.14;
    normal = reliefNormal(normal, vWorld, grit);
    float lit = max(dot(normal, uLight), 0.0) * planetShadow(vWorld);
    vec3 toPlanet = normalize(-vWorld);
    float planetshine = max(dot(normal, toPlanet), 0.0) * max(dot(-toPlanet, uLight), 0.0) * 0.06;
    float lum = vTone * (1.7 * lit + 0.02 + planetshine);
    gl_FragColor = vec4(vec3(clamp(lum, 0.0, 1.0)), 1.0);
  }
`;

export const dustVertex = orbitalMotion + lighting + /* glsl */ `
  uniform float uPixelRatio;
  attribute float aOpacity;
  varying float vBrightness;

  void main() {
    vec4 world = modelMatrix * vec4(orbitalCenter(), 1.0);
    gl_PointSize = aOrbit.w * uPixelRatio;
    vBrightness = aOpacity * mix(0.20, 1.0, planetShadow(world.xyz));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const pointFragment = /* glsl */ `
  varying float vBrightness;
  void main() {
    float radius = length(gl_PointCoord - 0.5);
    float alpha = (1.0 - smoothstep(0.12, 0.5, radius)) * vBrightness;
    gl_FragColor = vec4(vec3(0.93), alpha);
  }
`;

export const starVertex = /* glsl */ `
  uniform float uPixelRatio;
  attribute vec2 aStar;
  varying float vBrightness;

  void main() {
    gl_PointSize = aStar.x * uPixelRatio;
    vBrightness = aStar.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
