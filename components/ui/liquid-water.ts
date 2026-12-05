import type { LiquidDrop } from "./liquid-motion";

export type LiquidRipple = { x: number; y: number; progress: number; strength: number };

const vertex = /* glsl */ `
  attribute vec2 aPosition;
  void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`;

const fragment = /* glsl */ `
  precision highp float;
  uniform vec3 uSize;
  uniform vec4 uDrop[5];
  uniform float uScale[5];
  uniform vec4 uWave[3];

  float capsule(vec2 p, vec4 box, float scale) {
    p -= box.xy;
    p.y /= scale;
    p = abs(p) - box.zw;
    float r = box.w;
    vec2 q = p + r;
    return (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r) * min(scale, 1.0);
  }

  float dropDistance(vec2 p) {
    float distanceToEdge = 10000.0;
    for (int i = 0; i < 5; i++) {
      if (uDrop[i].w < 0.5) continue;
      float edge = capsule(p, uDrop[i], uScale[i]);
      float seam = clamp(0.5 + 0.5 * (edge - distanceToEdge) / 6.0, 0.0, 1.0);
      distanceToEdge = mix(edge, distanceToEdge, seam) - 6.0 * seam * (1.0 - seam);
    }
    return distanceToEdge;
  }

  float lens(float distanceToEdge, float width) {
    float t = clamp(-distanceToEdge / width, 0.0, 1.0);
    return sqrt(1.0 - (1.0 - t) * (1.0 - t));
  }

  float wave(vec2 p) {
    float height = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 ripple = uWave[i];
      if (ripple.w <= 0.0) continue;
      float front = length(p - ripple.xy) - ripple.z * 98.0;
      height += sin(front * 0.43) * exp(-front * front / 170.0) * (1.0 - ripple.z) * ripple.w * 1.7;
    }
    return height;
  }

  float heightAt(vec2 p) {
    return lens(dropDistance(p), 10.0) * 5.4 + wave(p);
  }

  float caustics(vec2 p, float time) {
    float sum = 0.0;
    for (int i = 0; i < 3; i++) {
      p += vec2(sin(p.y * 1.1 + time), cos(p.x * 1.3 - time * 0.7)) * 0.6;
      sum += 1.0 / (1.0 + 16.0 * abs(sin(p.x) * sin(p.y)));
    }
    return sum / 3.0;
  }

  void main() {
    vec2 p = vec2(gl_FragCoord.x / uSize.z, uSize.y - gl_FragCoord.y / uSize.z);
    float distanceToEdge = dropDistance(p);
    float field = heightAt(p);
    vec3 n = normalize(vec3(field - heightAt(p + vec2(1.0, 0.0)), field - heightAt(p + vec2(0.0, 1.0)), 1.0));
    float halfVector = max(dot(n, normalize(vec3(-0.25, 0.40, 0.88))), 0.0);
    float specular = pow(halfVector, 24.0);
    float fresnel = clamp((1.0 - n.z) * 2.4, 0.0, 1.0);
    float fill = 1.0 - smoothstep(-1.0, 1.0, distanceToEdge);
    float rim = fill * (1.0 - smoothstep(0.0, 5.0, -distanceToEdge));
    float gloss = caustics((p + n.xy * 5.0) * 0.085, wave(p) * 0.36);
    float ripple = abs(wave(p)) * 0.072;
    float alpha = fill * (0.105 + specular * 0.23 + gloss * 0.08) + rim * (0.12 + fresnel * 0.17) + ripple;
    vec3 tint = mix(vec3(0.62, 0.59, 0.54), vec3(1.0, 0.96, 0.87), specular * 0.58 + fresnel * 0.24);
    gl_FragColor = vec4(tint, clamp(alpha, 0.0, 0.58));
  }
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

export function createLiquidWater(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: true,
  });
  if (!gl) return;

  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();

  function dispose() {
    gl!.deleteShader(vs);
    gl!.deleteShader(fs);
    gl!.deleteProgram(program);
    gl!.deleteBuffer(buffer);
  }

  if (!vs || !fs || !program || !buffer) {
    dispose();
    return;
  }

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, "uSize");
  const drop = gl.getUniformLocation(program, "uDrop[0]");
  const scale = gl.getUniformLocation(program, "uScale[0]");
  const wave = gl.getUniformLocation(program, "uWave[0]");
  const capsules = new Float32Array(20);
  const heights = new Float32Array(5);
  const waves = new Float32Array(12);

  return {
    draw(bounds: DOMRect, drops: LiquidDrop[], ripples: LiquidRipple[]) {
      if (gl.isContextLost() || !bounds.width || !bounds.height) return false;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(bounds.width * ratio));
      const height = Math.max(1, Math.round(bounds.height * ratio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform3f(size, width / ratio, height / ratio, ratio);
      capsules.fill(0);
      heights.fill(1);
      waves.fill(0);
      drops.forEach(({ x, y, width, radius, scale }, index) => {
        capsules.set([x, y, width / 2, radius], index * 4);
        heights[index] = scale;
      });
      ripples.forEach(({ x, y, progress, strength }, index) => {
        waves.set([x, y, progress, strength], index * 4);
      });
      gl.uniform4fv(drop, capsules);
      gl.uniform1fv(scale, heights);
      gl.uniform4fv(wave, waves);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose,
  };
}
