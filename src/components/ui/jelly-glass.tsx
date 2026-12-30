"use client";

import { useEffect, useRef } from "react";

/*
 * Jelly Glass: a curved wall of glass tiles rendered with each item's shaderColors (or optional photo).
 * Drag, swipe or scroll and the wall slides with momentum while every tile bows and wobbles like jelly,
 * settling on a soft spring; the tile under the pointer swells a little.
 */

export type JellyItem = {
  id?: string;
  src?: string;
  shaderColors?: string[];
  alt: string;
  label?: string;
};

type Props = {
  items: JellyItem[];
  /** Rows of tiles. */
  rows?: number;
  /** How much the tiles wobble, 0 to 2. */
  wobble?: number;
  /** How much the wall curves away, 0 (flat) to 2. */
  curve?: number;
  /** Vertical shift as a fraction of viewport height (negative moves up). */
  offsetY?: number;
  /** Currently clicked item id to highlight (one at a time). */
  selectedId?: string | null;
  /** Called when a tile is clicked (not dragged). */
  onSelect?: (item: JellyItem, index: number) => void;
  className?: string;
};

const COLS = 13;
const GRAD_CELL_W = 128,
  GRAD_CELL_H = 96;

const VS = `#version 300 es
in vec2 aUv;
uniform vec2 uDisp[${COLS * 4}];
uniform float uLift[${COLS * 4}];
uniform float uScroll, uTileW, uTileH, uGapX, uGapY, uRadius, uDist, uGrow, uOffsetY;
uniform int uRows, uBase, uN, uBgCols, uLabCols, uPass, uSelected;
uniform mat4 uProj;
out vec2 vUv;
out vec2 vBgCell;
out vec2 vLabCell;
out float vLift;
out float vSelected;
void main() {
  int i = gl_InstanceID;
  int c = i / uRows, r = i % uRows;
  float col = float(uBase + c - ${Math.floor(COLS / 2)});
  float x0 = (col - uScroll) * uGapX;
  float y0 = (float(uRows - 1) * 0.5 - float(r)) * uGapY + uOffsetY;
  vec2 d = uDisp[i];
  float lift = uLift[i];
  int n = (int(col) * uRows + r) % uN;
  if (n < 0) n += uN;
  float sel = (uSelected >= 0 && n == uSelected) ? 1.0 : 0.0;
  float grow = uPass == 0 ? uGrow * (1.0 + sel * 0.25) : uGrow;
  vec2 q = (aUv * 2.0 - 1.0) * grow;
  vec2 local = vec2(q.x * uTileW, -q.y * uTileH) * 0.5 * (1.0 + lift * 0.07 + sel * 0.035);
  local.x += d.x * (1.0 - q.y * q.y);
  local.y += d.y * (1.0 - q.x * q.x);
  float x = x0 + local.x;
  float th = x / uRadius;
  vec3 p = vec3(uRadius * sin(th), y0 + local.y, uRadius * cos(th) - uRadius - uDist + lift * 0.08 + sel * 0.14);
  vBgCell = vec2(float(n % uBgCols), float(n / uBgCols));
  vLabCell = vec2(float(n % uLabCols), float(n / uLabCols));
  vUv = 0.5 + (aUv - 0.5) * grow;
  vLift = lift;
  vSelected = sel;
  gl_Position = uProj * vec4(p, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vBgCell;
in vec2 vLabCell;
in float vLift;
in float vSelected;
uniform sampler2D uTex;
uniform sampler2D uLab;
uniform vec2 uBgAtlas;
uniform vec2 uLabAtlas;
uniform float uAspect;
uniform int uPass;
out vec4 outColor;
const float RAD = 0.14;
const float RIM = 0.16;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 sampleBg(vec2 uv) { return texture(uTex, (vBgCell + clamp(uv, 0.015, 0.985)) / uBgAtlas).rgb; }
void main() {
  vec2 half_ = vec2(uAspect, 1.0) * 0.5;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);

  if (uPass == 0) {
    vec2 shadowOffset = mix(vec2(0.018, 0.065), vec2(0.0, 0.055), vSelected);
    float ds = box(p - shadowOffset, half_ * mix(0.96, 1.04, vSelected), RAD);
    float aNorm = (1.0 - smoothstep(-0.08, 0.15, ds)) * (0.18 + vLift * 0.07);
    float aSel = (1.0 - smoothstep(-0.05, 0.26, ds)) * 0.78;
    float a = mix(aNorm, aSel, vSelected);
    vec3 avg = textureLod(uTex, (vBgCell + 0.5) / uBgAtlas, 5.0).rgb;
    vec3 cNorm = mix(vec3(0.04, 0.04, 0.08), avg * 0.35, 0.45);
    vec3 cSel = mix(vec3(0.0, 0.0, 0.02), avg * 0.12, 0.18);
    outColor = vec4(mix(cNorm, cSel, vSelected), a);
    return;
  }

  float d = box(p, half_, RAD);
  if (d > 0.002) discard;
  float e = 0.0015;
  vec2 g = normalize(vec2(box(p + vec2(e, 0.0), half_, RAD) - box(p - vec2(e, 0.0), half_, RAD), box(p + vec2(0.0, e), half_, RAD) - box(p - vec2(0.0, e), half_, RAD)) + 1e-6);

  float t = 1.0 - clamp(-d / RIM, 0.0, 1.0);
  float rise = sqrt(max(0.0, 1.0 - t * t));
  float slope = min(t / max(0.08, rise), 5.0);
  vec3 n = normalize(vec3(g * slope * 0.75, 1.0));

  vec2 base = 0.5 + (vUv - 0.5) * 0.955;
  vec2 pull = -g * pow(t, 1.7) * 0.11 / vec2(uAspect, 1.0);
  vec3 col = vec3(sampleBg(base + pull * 0.82).r, sampleBg(base + pull).g, sampleBg(base + pull * 1.22).b);

  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 rich = clamp(mix(vec3(luma), col, 1.28) * 1.08 + 0.03, 0.0, 1.0);
  col = mix(col, rich, smoothstep(0.18, 0.92, t));
  // Soft smoked-crystal depth so bright plasma shows cleanly through while white titles pop.
  col = mix(col * 0.78, col, smoothstep(0.15, 0.95, t));

  float fres = pow(1.0 - n.z, 1.2);
  vec3 sky = mix(vec3(1.0), vec3(0.84, 0.90, 1.0), smoothstep(-0.6, 0.8, n.y));
  float ang = atan(g.y, g.x);
  vec3 iri = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + ang * 0.32 + t * 0.9));
  vec3 env = mix(sky, iri, 0.38);
  col = mix(col, env, clamp(fres * 0.88, 0.0, 0.68));
  col = mix(col, vec3(1.0), smoothstep(0.32, 0.96, t) * max(0.0, -g.y) * 0.36);
  col += rich * smoothstep(0.45, 1.0, t) * max(0.0, g.y) * 0.22;

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(-0.55, -0.7, 0.55));
  vec3 L2 = normalize(vec3(0.6, 0.65, 0.5));
  float h1 = max(dot(n, normalize(L1 + V)), 0.0);
  float h2 = max(dot(n, normalize(L2 + V)), 0.0);
  float spec = pow(h1, 14.0) * 0.32 + pow(h2, 18.0) * 0.14;
  float k1 = exp(-pow((t - 0.72) / 0.1, 2.0)) * pow(max(0.0, dot(g, normalize(vec2(-0.45, -0.9)))), 1.4) * 0.65;
  float k2 = exp(-pow((t - 0.78) / 0.08, 2.0)) * pow(max(0.0, dot(g, normalize(vec2(0.9, 0.35)))), 2.2) * 0.42;
  col += spec + k1 + k2;
  float lit = 0.42 + 0.58 * max(0.0, dot(g, normalize(vec2(-0.55, -0.85))));
  col += smoothstep(0.011, 0.0, abs(d + 0.0055)) * 0.68 * lit;
  float sheen = smoothstep(0.58, 0.0, vUv.y) * smoothstep(1.05, 0.18, vUv.x + vUv.y * 0.55) * 0.18;
  col += sheen + vLift * 0.06;

  // Click highlight rim and inner sheen on the selected tile.
  float rimHi = smoothstep(0.032, 0.0, abs(d + 0.016));
  float innerGlow = smoothstep(0.14, 0.0, -d) * 0.16;
  col += (rimHi * 0.88 + innerGlow + 0.05) * vSelected;

  // See-through glass alpha: clear tinted center letting plasma shine through, thicker glossy rim.
  float glassAlpha = mix(0.28, 0.66, smoothstep(0.0, 0.92, t)) + vLift * 0.08 + vSelected * 0.16;
  glassAlpha = max(glassAlpha, rimHi * 0.85 * vSelected);

  vec2 luv = clamp(vUv, 0.006, 0.994);
  vec4 lab = texture(uLab, (vLabCell + luv) / uLabAtlas);
  col = mix(col, lab.rgb / max(lab.a, 1e-4), lab.a);
  float finalAlpha = mix(clamp(glassAlpha, 0.0, 0.92), 1.0, lab.a);

  float edge = smoothstep(0.002, -0.003, d);
  outColor = vec4(clamp(col, 0.0, 1.0), finalAlpha * edge);
}
`;

function perspective(fov: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fov / 2),
    nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}

function seeded(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawShaderCell(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  colors: string[],
  index: number,
) {
  const c0 = colors[0];
  const c1 = colors[1] ?? colors[0];
  const c2 = colors[2] ?? c1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();

  // Base diagonal wash across all three shader colors.
  const angle = seeded(index * 3 + 1) * Math.PI * 2;
  const dx = Math.cos(angle) * w * 0.55;
  const dy = Math.sin(angle) * h * 0.55;
  const base = ctx.createLinearGradient(
    x0 + w * 0.5 - dx,
    y0 + h * 0.5 - dy,
    x0 + w * 0.5 + dx,
    y0 + h * 0.5 + dy,
  );
  base.addColorStop(0, c0);
  base.addColorStop(0.5, c1);
  base.addColorStop(1, c2);
  ctx.fillStyle = base;
  ctx.fillRect(x0, y0, w, h);

  // Soft overlapping radial mesh blobs so every tile has organic depth.
  const blobs = [
    { color: c0, cx: 0.16 + seeded(index * 7 + 1) * 0.34, cy: 0.15 + seeded(index * 7 + 2) * 0.38, r: 0.85 },
    { color: c1, cx: 0.5 + seeded(index * 7 + 3) * 0.38, cy: 0.18 + seeded(index * 7 + 4) * 0.5, r: 0.82 },
    { color: c2, cx: 0.22 + seeded(index * 7 + 5) * 0.56, cy: 0.52 + seeded(index * 7 + 6) * 0.38, r: 0.9 },
  ];
  for (const blob of blobs) {
    const gx = x0 + blob.cx * w;
    const gy = y0 + blob.cy * h;
    const gr = blob.r * Math.max(w, h);
    const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    rg.addColorStop(0, blob.color);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(x0, y0, w, h);
  }

  // Slight dark vignette depth along the edges so glass feels thick and saturated.
  const depth = ctx.createRadialGradient(
    x0 + w * 0.5,
    y0 + h * 0.45,
    w * 0.12,
    x0 + w * 0.5,
    y0 + h * 0.5,
    w * 0.78,
  );
  depth.addColorStop(0, "rgba(0,0,0,0)");
  depth.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = depth;
  ctx.fillRect(x0, y0, w, h);

  ctx.restore();
}

function wrapAllWords(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitTitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  family: string,
  maxWidth: number,
  maxHeight: number,
  startSize: number,
  minSize: number,
) {
  const step = Math.max(2, Math.round((startSize - minSize) / 6));
  for (let size = startSize; size >= minSize; size -= step) {
    ctx.font = `700 ${size}px ${family}`;
    const lines = wrapAllWords(ctx, text, maxWidth);
    const lineHeight = Math.round(size * 1.14);
    let widest = 0;
    for (const l of lines) {
      const w = ctx.measureText(l).width;
      if (w > widest) widest = w;
    }
    if (lines.length * lineHeight <= maxHeight && widest <= maxWidth) {
      return { size, lineHeight, lines };
    }
  }
  ctx.font = `700 ${minSize}px ${family}`;
  return {
    size: minSize,
    lineHeight: Math.round(minSize * 1.14),
    lines: wrapAllWords(ctx, text, maxWidth),
  };
}

export function JellyGlass({
  items,
  rows = 3,
  wobble = 1,
  curve = 1,
  offsetY = 0,
  selectedId = null,
  onSelect,
  className = "",
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const settings = useRef({ wobble, curve, offsetY, selectedId, onSelect });
  const wakeRef = useRef<() => void>(() => {});
  useEffect(() => {
    settings.current = { wobble, curve, offsetY, selectedId, onSelect };
    wakeRef.current();
  }, [wobble, curve, offsetY, selectedId, onSelect]);

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const gl = cv.getContext("webgl2", { antialias: true, premultipliedAlpha: false });
    if (!gl) return;
    if (!items.length) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    const R = Math.max(1, Math.min(4, Math.round(rows)));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shader = (type: number, code: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(`JellyGlass shader compile failed: ${log}`);
      }
      return s;
    };
    const prog = gl.createProgram()!;
    const vs = shader(gl.VERTEX_SHADER, VS);
    const fs = shader(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`JellyGlass shader link failed: ${log}`);
    }
    gl.useProgram(prog);
    const u = (n: string) => gl.getUniformLocation(prog, n);

    const S = 18;
    const uv: number[] = [];
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const a = [i / S, j / S],
          b = [(i + 1) / S, j / S],
          c = [i / S, (j + 1) / S],
          d = [(i + 1) / S, (j + 1) / S];
        uv.push(...a, ...c, ...b, ...b, ...c, ...d);
      }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    const aUv = gl.getAttribLocation(prog, "aUv");
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

    // Render each tile's own shaderColors gradient into a compact smooth texture atlas.
    const maxBgCols = Math.max(1, Math.floor(maxTexSize / GRAD_CELL_W));
    const bgCols = Math.min(maxBgCols, Math.max(4, Math.ceil(Math.sqrt(items.length * (GRAD_CELL_H / GRAD_CELL_W) * 1.4))));
    const bgRows = Math.max(1, Math.ceil(items.length / bgCols));
    const atlas = document.createElement("canvas");
    atlas.width = GRAD_CELL_W * bgCols;
    atlas.height = GRAD_CELL_H * bgRows;
    const g = atlas.getContext("2d")!;
    items.forEach((it, n) => {
      if (!it.shaderColors || it.shaderColors.length === 0) {
        throw new Error(`Feature "${it.label ?? it.id ?? n}" is missing metadata.shaderColors.`);
      }
      const x0 = (n % bgCols) * GRAD_CELL_W;
      const y0 = Math.floor(n / bgCols) * GRAD_CELL_H;
      drawShaderCell(g, x0, y0, GRAD_CELL_W, GRAD_CELL_H, it.shaderColors, n);
    });
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let alive = true;
    const family = getComputedStyle(el).fontFamily || "sans-serif";

    // Keep label atlas safely under 4096x4096 and under Safari/WebView's 16.7M pixel canvas limit.
    const safeMaxDim = Math.min(maxTexSize, 4096);
    const MAX_CANVAS_PIXELS = 10_500_000;
    let labelW = 512;
    let labelH = 384;
    let labCols = 4;
    let labRows = 1;
    for (const candidateW of [512, 384, 320, 288, 256, 224, 192]) {
      const candidateH = Math.round((candidateW * 3) / 4);
      const maxCols = Math.max(1, Math.floor(safeMaxDim / candidateW));
      const cols = Math.min(maxCols, Math.max(1, Math.ceil(Math.sqrt(items.length * 1.25))));
      const rowsNeeded = Math.max(1, Math.ceil(items.length / cols));
      const wPx = cols * candidateW;
      const hPx = rowsNeeded * candidateH;
      labelW = candidateW;
      labelH = candidateH;
      labCols = cols;
      labRows = rowsNeeded;
      if (wPx <= safeMaxDim && hPx <= safeMaxDim && wPx * hPx <= MAX_CANVAS_PIXELS) {
        break;
      }
    }
    const resScale = labelW / 512;

    const labels = document.createElement("canvas");
    labels.width = labelW * labCols;
    labels.height = labelH * labRows;
    const lg = labels.getContext("2d");
    if (!lg) {
      throw new Error("Could not allocate 2D canvas context for tile labels.");
    }
    const labTex = gl.createTexture()!;
    let labelScale = 1;
    const drawLabels = () => {
      lg.clearRect(0, 0, labels.width, labels.height);
      const padX = Math.round(36 * resScale);
      const padTop = Math.round(36 * resScale);
      const padBottom = Math.round(34 * resScale);
      const maxWidth = labelW - padX * 2;
      const maxHeight = labelH - padTop - padBottom;
      const startSize = Math.round(Math.min(54, Math.round(44 * labelScale)) * resScale);
      const minSize = Math.round(22 * resScale);

      items.forEach((it, n) => {
        if (!it.label) return;
        const x0 = (n % labCols) * labelW;
        const y0 = Math.floor(n / labCols) * labelH;
        lg.save();
        lg.beginPath();
        lg.rect(x0, y0, labelW, labelH);
        lg.clip();
        lg.shadowColor = "rgba(0,0,0,0.42)";
        lg.shadowBlur = Math.round(14 * resScale);
        lg.shadowOffsetY = Math.round(2 * resScale);
        lg.fillStyle = "#ffffff";
        const { size, lineHeight, lines } = fitTitleLines(
          lg,
          it.label,
          family,
          maxWidth,
          maxHeight,
          startSize,
          minSize,
        );
        const topY = y0 + padTop + size * 0.85;
        lines.forEach((line, idx) => {
          lg.fillText(line, x0 + padX, topY + idx * lineHeight);
        });
        lg.restore();
      });

      gl.bindTexture(gl.TEXTURE_2D, labTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    drawLabels();
    document.fonts?.ready.then(() => {
      if (!alive) return;
      drawLabels();
      wake();
    });

    let w = 0,
      h = 0,
      dpr = 1;
    let tileW = 1,
      tileH = 0.75,
      gapX = 1.1,
      gapY = 0.85,
      dist = 4;
    let scroll = 0,
      vel = 0;
    const N = COLS * R;
    const disp = new Float32Array(N * 2),
      dvel = new Float32Array(N * 2),
      lift = new Float32Array(N),
      stiff = Float32Array.from({ length: N }, () => 70 + Math.random() * 60);
    let hoverTile = -1;
    let visible = false,
      running = false,
      raf = 0,
      last = 0;
    const FOV = 0.62;

    const layout = () => {
      const r = el.getBoundingClientRect();
      w = r.width;
      h = r.height;
      if (!w || !h) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      const aspect = w / h;
      tileH = 1;
      tileW = 4 / 3;
      gapX = tileW * 1.1;
      gapY = tileH * 1.12;
      const t = 2 * Math.tan(FOV / 2);
      const byRows = (gapY * R) / 0.78 / t;
      const byCols = (gapX * (aspect < 0.8 ? 1.9 : 4.6)) / (t * aspect);
      dist = Math.max(byRows, byCols);
      const tilePx = (tileW / (t * dist * aspect)) * w;
      const next = Math.min(1.4, Math.max(1, 300 / tilePx));
      if (Math.abs(next - labelScale) > 0.05) {
        labelScale = next;
        drawLabels();
      }
      draw();
    };

    const draw = () => {
      if (!w) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix4fv(u("uProj"), false, perspective(FOV, w / h, 0.1, 60));
      gl.uniform2fv(u("uDisp"), disp);
      gl.uniform1fv(u("uLift"), lift);
      gl.uniform1f(u("uScroll"), scroll);
      gl.uniform1f(u("uTileW"), tileW);
      gl.uniform1f(u("uTileH"), tileH);
      gl.uniform1f(u("uGapX"), gapX);
      gl.uniform1f(u("uGapY"), gapY);
      gl.uniform1f(u("uRadius"), 9 / Math.max(0.05, settings.current.curve));
      const t = 2 * Math.tan(FOV / 2) * dist;
      gl.uniform1f(u("uDist"), dist);
      gl.uniform1f(u("uOffsetY"), -settings.current.offsetY * t);
      gl.uniform1i(u("uRows"), R);
      gl.uniform1i(u("uBase"), Math.floor(scroll));
      gl.uniform1i(u("uN"), items.length);
      const selId = settings.current.selectedId;
      const selectedIndex = selId ? items.findIndex((it) => it.id === selId) : -1;
      gl.uniform1i(u("uSelected"), selectedIndex);
      gl.uniform1i(u("uBgCols"), bgCols);
      gl.uniform1i(u("uLabCols"), labCols);
      gl.uniform2f(u("uBgAtlas"), bgCols, bgRows);
      gl.uniform2f(u("uLabAtlas"), labCols, labRows);
      gl.uniform1f(u("uAspect"), tileW / tileH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u("uTex"), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, labTex);
      gl.uniform1i(u("uLab"), 1);
      gl.bindVertexArray(vao);
      gl.uniform1i(u("uPass"), 0);
      gl.uniform1f(u("uGrow"), 1.35);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);
      gl.uniform1i(u("uPass"), 1);
      gl.uniform1f(u("uGrow"), 1);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);
    };

    const hitAt = (px: number, py: number) => {
      const t = 2 * Math.tan(FOV / 2) * dist;
      const wx = (px / w - 0.5) * t * (w / h),
        wy = (0.5 - py / h) * t + settings.current.offsetY * t;
      const col = Math.round(wx / gapX + scroll);
      const r = Math.round((R - 1) / 2 - wy / gapY);
      if (r < 0 || r >= R) return null;
      if (
        Math.abs(wx / gapX + scroll - col) * gapX > tileW / 2 ||
        Math.abs(((R - 1) / 2 - r) * gapY - wy) > tileH / 2
      )
        return null;
      const c = col - Math.floor(scroll) + Math.floor(COLS / 2);
      if (c < 0 || c >= COLS) return null;
      let itemIndex = (col * R + r) % items.length;
      if (itemIndex < 0) itemIndex += items.length;
      return { instance: c * R + r, itemIndex };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      let base = Math.floor(scroll);
      if (!drag) {
        vel *= Math.exp(-dt * 3.2);
        if (Math.abs(vel) < 0.6) vel += (Math.round(scroll) - scroll) * 30 * dt;
        scroll += vel * dt;
      }
      const nb = Math.floor(scroll);
      if (nb !== base) {
        const shift = (nb - base) * R;
        const move = (a: Float32Array, k: number) => {
          const copy = a.slice();
          for (let i = 0; i < N; i++) {
            const from = i + shift;
            for (let j = 0; j < k; j++)
              a[i * k + j] = from >= 0 && from < N ? copy[from * k + j] : 0;
          }
        };
        move(disp, 2);
        move(dvel, 2);
        move(lift, 1);
        base = nb;
      }
      let moving =
        drag != null || Math.abs(vel) > 0.01 || Math.abs(Math.round(scroll) - scroll) > 0.002;
      const wob = settings.current.wobble;
      const maxBend = Math.max(0.001, 0.13 * wob);
      for (let i = 0; i < N; i++) {
        const tx = maxBend * Math.tanh((-vel * 0.028 * wob) / maxBend);
        const k = stiff[i];
        dvel[i * 2] += ((tx - disp[i * 2]) * k - dvel[i * 2] * 5.5) * dt;
        disp[i * 2] += dvel[i * 2] * dt;
        dvel[i * 2 + 1] += ((0 - disp[i * 2 + 1]) * k - dvel[i * 2 + 1] * 5.5) * dt;
        disp[i * 2 + 1] += dvel[i * 2 + 1] * dt;
        const lt = i === hoverTile ? 1 : 0;
        lift[i] += (lt - lift[i]) * (1 - Math.exp(-dt * 8));
        if (
          Math.abs(dvel[i * 2]) + Math.abs(disp[i * 2] - tx) + Math.abs(dvel[i * 2 + 1]) > 0.002 ||
          Math.abs(lt - lift[i]) > 0.003
        )
          moving = true;
      }
      draw();
      if (visible && moving) raf = requestAnimationFrame(frame);
      else running = false;
    };
    const wake = () => {
      if (running || !visible) return;
      if (reduced) {
        scroll = Math.round(scroll);
        draw();
        return;
      }
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    wakeRef.current = () => draw();

    let drag: { x: number; startX: number; startY: number; t: number; moved: boolean } | null = null;
    const perPx = () => 1 / ((gapX / (2 * Math.tan(FOV / 2) * dist * (w / h))) * w);
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, startX: e.clientX, startY: e.clientY, t: performance.now(), moved: false };
      vel = 0;
      el.setPointerCapture(e.pointerId);
      wake();
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      hoverTile = e.pointerType === "mouse" ? (hitAt(e.clientX - r.left, e.clientY - r.top)?.instance ?? -1) : -1;
      if (drag) {
        if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
          drag.moved = true;
        }
        const now = performance.now();
        const d = (e.clientX - drag.x) * perPx();
        const dt = Math.max(0.008, (now - drag.t) / 1000);
        scroll -= d;
        vel = vel * 0.5 + (-d / dt) * 0.5;
        drag = { ...drag, x: e.clientX, t: now };
      }
      wake();
    };
    const onUp = (e: PointerEvent) => {
      const wasClick = drag && !drag.moved;
      drag = null;
      if (wasClick) {
        const r = el.getBoundingClientRect();
        const hit = hitAt(e.clientX - r.left, e.clientY - r.top);
        if (hit) {
          lift[hit.instance] = Math.max(lift[hit.instance], 1.15);
          settings.current.onSelect?.(items[hit.itemIndex], hit.itemIndex);
        }
      }
      wake();
    };
    const onLeave = () => {
      hoverTile = -1;
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 1) return;
      e.preventDefault();
      vel += d * 0.012;
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      vel += e.key === "ArrowRight" ? 3.5 : -3.5;
      wake();
    };

    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) wake();
      else {
        cancelAnimationFrame(raf);
        running = false;
      }
    });
    const ro = new ResizeObserver(layout);
    io.observe(el);
    ro.observe(el);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKey);
      gl.deleteTexture(tex);
      gl.deleteTexture(labTex);
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      atlas.width = 0;
      atlas.height = 0;
      labels.width = 0;
      labels.height = 0;
      wakeRef.current = () => {};
    };
  }, [items, rows]);

  return (
    <div
      ref={box}
      tabIndex={0}
      role="region"
      aria-roledescription="carousel"
      aria-label="Features, drag or use the arrow keys"
      className={`relative size-full cursor-grab touch-pan-y outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-current/40 ${className}`}
    >
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
      <ul className="sr-only">
        {items.map((it, idx) => (
          <li key={it.id ?? idx}>{it.label ? `${it.label}: ${it.alt}` : it.alt}</li>
        ))}
      </ul>
    </div>
  );
}
