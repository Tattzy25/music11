import { useEffect, useRef } from 'react';

const VS = `
  attribute vec4 aVertexPosition;
  void main() {
    gl_Position = aVertexPosition;
  }
`;

const FS = `
precision highp float;
uniform vec2 iResolution;
uniform float iTime;

const float overallSpeed = 0.2;
const float gridSmoothWidth = 0.015;
const float scale = 5.0;
const float minLineWidth = 0.01;
const float maxLineWidth = 0.2;
const float lineSpeed = 1.0 * overallSpeed;
const float lineAmplitude = 1.0;
const float lineFrequency = 0.2;
const float warpSpeed = 0.2 * overallSpeed;
const float warpFrequency = 0.5;
const float warpAmplitude = 1.0;
const float offsetFrequency = 0.5;
const float offsetSpeed = 1.33 * overallSpeed;
const float minOffsetSpread = 0.6;
const float maxOffsetSpread = 2.0;
const int linesPerGroup = 16;

#define drawCircle(pos, radius, coord) smoothstep(radius + gridSmoothWidth, radius, length(coord - (pos)))
#define drawSmoothLine(pos, halfWidth, t) smoothstep(halfWidth, 0.0, abs(pos - (t)))
#define drawCrispLine(pos, halfWidth, t) smoothstep(halfWidth + gridSmoothWidth, halfWidth, abs(pos - (t)))

float random(float t) {
  return (cos(t) + cos(t * 1.3 + 1.3) + cos(t * 1.4 + 1.4)) / 3.0;
}

float getPlasmaY(float x, float horizontalFade, float offset) {
  return random(x * lineFrequency + iTime * lineSpeed) * horizontalFade * lineAmplitude + offset;
}

vec3 gradRamp(float t, vec3 c0, vec3 c1, vec3 c2, vec3 c3) {
  float p = fract(t) * 4.0;
  if (p < 1.0) return mix(c0, c1, smoothstep(0.0, 1.0, p));
  if (p < 2.0) return mix(c1, c2, smoothstep(0.0, 1.0, p - 1.0));
  if (p < 3.0) return mix(c2, c3, smoothstep(0.0, 1.0, p - 2.0));
  return mix(c3, c0, smoothstep(0.0, 1.0, p - 3.0));
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  vec2 uv = fragCoord.xy / iResolution.xy;
  vec2 space = (fragCoord - iResolution.xy / 2.0) / iResolution.x * 2.0 * scale;
  float horizontalFade = 1.0 - (cos(uv.x * 6.28318) * 0.5 + 0.5);
  float verticalFade = 1.0 - (cos(uv.y * 6.28318) * 0.5 + 0.5);
  space.y += random(space.x * warpFrequency + iTime * warpSpeed) * warpAmplitude * (0.5 + horizontalFade);
  space.x += random(space.y * warpFrequency + iTime * warpSpeed + 2.0) * warpAmplitude * horizontalFade;

  float drift = iTime * 0.055;
  vec3 bg0 = vec3(0.09, 0.05, 0.04);
  vec3 bg1 = vec3(0.56, 0.07, 0.12);
  vec3 bg2 = vec3(0.68, 0.28, 0.04);
  vec3 bg3 = vec3(0.04, 0.36, 0.22);
  vec3 bgMix = gradRamp(uv.x * 0.65 + uv.y * 0.3 + drift, bg0, bg1, bg2, bg3);
  vec3 bgAlt = gradRamp(uv.y * 0.55 - uv.x * 0.25 + drift * 0.8 + 0.3, bg2, bg3, bg1, bg0);
  vec3 bg = mix(bgMix, bgAlt, 0.42);

  vec3 ln0 = vec3(1.0, 0.78, 0.12);
  vec3 ln1 = vec3(1.0, 0.22, 0.22);
  vec3 ln2 = vec3(1.0, 0.44, 0.06);
  vec3 ln3 = vec3(0.14, 0.96, 0.52);

  vec3 lines = vec3(0.0);
  for (int l = 0; l < linesPerGroup; l++) {
    float normalizedLineIndex = float(l) / float(linesPerGroup);
    float offsetTime = iTime * offsetSpeed;
    float offsetPosition = float(l) + space.x * offsetFrequency;
    float rand = random(offsetPosition + offsetTime) * 0.5 + 0.5;
    float halfWidth = mix(minLineWidth, maxLineWidth * 1.15, rand * horizontalFade) / 2.0;
    float offset = random(offsetPosition + offsetTime * (1.0 + normalizedLineIndex)) * mix(minOffsetSpread, maxOffsetSpread, horizontalFade);
    float linePosition = getPlasmaY(space.x, horizontalFade, offset);
    float line = drawSmoothLine(linePosition, halfWidth, space.y) * 0.65 + drawCrispLine(linePosition, halfWidth * 0.18, space.y);
    float circleX = mod(float(l) + iTime * lineSpeed, 25.0) - 12.0;
    vec2 circlePosition = vec2(circleX, getPlasmaY(circleX, horizontalFade, offset));
    float circle = drawCircle(circlePosition, 0.012, space) * 4.5;
    line = line + circle;
    vec3 lineCol = gradRamp(normalizedLineIndex * 0.85 + uv.x * 0.45 + drift * 1.5, ln0, ln1, ln2, ln3);
    lines += line * lineCol * (0.45 + rand * 0.65);
  }

  vec3 color = bg * mix(0.68, 1.08, verticalFade) + lines * 0.95;
  gl_FragColor = vec4(color, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL could not allocate a shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Plasma shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw new Error('WebGL could not allocate a program.');
  try {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VS);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Plasma shader link error: ${gl.getProgramInfoLog(program)}`);
    }
    return program;
  } catch (err) {
    gl.deleteProgram(program);
    throw err;
  }
}

export function PlasmaBackground({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) return;

    const program = createProgram(gl);
    const buffer = gl.createBuffer();
    if (!buffer) {
      gl.deleteProgram(program);
      return;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(program, 'aVertexPosition');
    const uRes = gl.getUniformLocation(program, 'iResolution');
    const uTime = gl.getUniformLocation(program, 'iTime');

    gl.useProgram(program);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(aPos);

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    const start = performance.now();
    let raf = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const render = (now: number) => {
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!reduced) {
        raf = requestAnimationFrame(render);
      }
    };
    raf = requestAnimationFrame(render);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.useProgram(null);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 h-full w-full ${className}`}
    />
  );
}
