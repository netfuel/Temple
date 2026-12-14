/* ASCII sweep reveal.
   A band of glowing ascii characters sweeps across a block of text and
   leaves the real text behind it, growing characters on the exact lines it
   passes over.

   Adapted from the Canvas UI "ASCII Sweep" component (React/WebGL): the
   fragment shader and its options are the same, but this version is plain
   JS, sweeps a single block in from nothing and out again (rather than swapping two panels),
   and keeps the page behind the text visible instead of painting a solid
   background. */

const CHARSETS = {
  ascii: [0, 128, 131200, 14336, 459200, 469440, 4357252, 18157905, 11512810, 15724526],
  blocks: [0, 328000, 22041621, 22369621, 11512810, 33554431],
  binary: [0, 4591758, 15324974],
}

const MAX_GLYPHS = 16
const FADE_OUT_S = 0.45

const DEFAULTS = {
  angle: 0, // degrees. 0 sweeps left to right, 90 sweeps bottom to top
  duration: 2, // seconds
  band: 0.28, // width of the ascii band as a fraction of the travel
  softness: 0.45, // feather of the band edges
  turbulence: 0.5, // how ragged the sweep edge is
  trail: 0.75, // glowing trail behind the band, as a fraction of the band
  scale: 2, // size of one glyph pixel in CSS px (characters are 5x5)
  spacing: 1, // empty glyph pixels around each character
  charset: 'ascii',
  color: '#4ade80',
  tint: 0.75, // how strongly the ink color replaces the text color
  glow: 2,
  aberration: 5, // chromatic aberration across the band, CSS px
  flicker: 0.35,
  density: 0.9, // share of cells inside the band that light up
  displace: 14, // horizontal tearing of rows inside the band, CSS px
  contrast: 1.2,
  brightness: 0,
  invert: 0,
  threshold: 0.1, // contrast above which a pixel counts as text
  fade: 0.75, // how far the text dims underneath the band
  gain: 1, // multiplies how much ink a cell is judged to hold; raise for small, thin type
  bleed: 24, // how far the effect may draw outside the block, CSS px
}

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main () {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uResolution;
uniform float uProgress;
uniform vec2 uDir;
uniform float uBand;
uniform float uSoftness;
uniform float uTurbulence;
uniform float uTrail;
uniform float uGlyphPx;
uniform float uSpacing;
uniform uint uGlyphs[${MAX_GLYPHS}];
uniform int uGlyphCount;
uniform vec3 uInk;
uniform float uTint;
uniform float uGlow;
uniform float uAberration;
uniform float uFlicker;
uniform float uDensity;
uniform float uDisplace;
uniform float uContrast;
uniform float uBrightness;
uniform float uInvert;
uniform float uThreshold;
uniform float uFade;
uniform float uAdditive;
uniform vec3 uBg;
uniform float uBgLum;
uniform float uTime;
uniform float uLod;
uniform float uActive;
uniform float uGain;

#define S(a, b, t) smoothstep(a, b, t)

float glyphBit (int index, ivec2 p) {
  if (p.x < 0 || p.x > 4 || p.y < 0 || p.y > 4) return 0.0;
  uint bits = uGlyphs[index];
  return float((bits >> uint((4 - p.x) + 5 * p.y)) & 1u);
}

float hash21 (vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float hash31 (vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

// Textures are premultiplied, so averaged (mipmapped) samples of thin text
// keep their true coverage when laid over the background
vec3 over (vec4 c) {
  return uBg * (1.0 - c.a) + c.rgb;
}

vec4 panel (sampler2D tex, vec2 uv, float lod, vec2 fringe) {
  vec4 c = textureLod(tex, uv, lod);
  if (uAberration > 0.001) {
    c.r = textureLod(tex, uv + fringe, lod).r;
    c.b = textureLod(tex, uv - fringe, lod).b;
  }
  return c;
}

void main () {
  if (uActive < 0.001) {
    outColor = vec4(0.0);
    return;
  }

  vec2 uv = vUv;
  float cellPx = max((5.0 + 2.0 * uSpacing) * uGlyphPx, 1.0);
  vec2 frag = uv * uResolution;
  vec2 cell = floor(frag / cellPx);
  vec2 cellUv = (cell + 0.5) * cellPx / uResolution;

  float extent = max(0.5 * (abs(uDir.x) + abs(uDir.y)), 1e-4);
  float axis = dot(cellUv - 0.5, uDir) / (2.0 * extent) + 0.5;

  float band = max(uBand, 1e-3);

  float rowSeed = hash21(vec2(floor(cell.y * 0.5), 19.7)) - 0.5;
  float cellSeed = hash21(cell * 0.37 + 3.1) - 0.5;
  float jitter = (rowSeed * 0.8 + cellSeed * 0.4) * uTurbulence * band;
  axis += jitter;

  float feather = max(clamp(uSoftness, 0.0, 1.0) * band, 1e-4);

  float glowSpan = band * (1.0 + uTrail) + feather;
  float travel = 1.0 + band * (1.0 + uTrail) + uTurbulence * band;
  float head = uProgress * travel;
  float behind = head - axis;
  float swap = S(band * 0.30, band * 0.62, behind);
  float enter = S(0.0, feather, behind);
  float leave = 1.0 - S(band, band + max(uTrail, 0.001) * band, behind);
  float ascii = clamp(enter * leave, 0.0, 1.0);

  float aura = (1.0 - S(0.0, glowSpan, abs(behind - band * 0.5)))
    * S(-feather * 2.0, feather, behind);

  vec2 fringe = (uDir * uAberration * max(ascii, aura * 0.5))
    / max(uResolution, vec2(1.0));

  vec2 texUv = vec2(uv.x, 1.0 - uv.y);
  if (uDisplace > 0.001) {
    float sliceH = max(cellPx * 1.6, 2.0);
    float slice = floor(frag.y / sliceH);
    float tick = floor(uTime * 12.0);
    float pick = hash21(vec2(slice, tick));
    float tear = (hash21(vec2(slice * 1.7, tick * 0.31)) - 0.5)
      * step(0.45, pick);
    texUv.x += (tear * 2.0 * uDisplace * ascii) / max(uResolution.x, 1.0);
  }

  vec4 rawFrom = panel(uFrom, texUv, 0.0, fringe);
  vec4 rawTo = panel(uTo, texUv, 0.0, fringe);

  vec3 base = mix(
    over(rawFrom),
    over(rawTo),
    swap);
  // Only what has been swapped in is opaque, so the page shows through
  float alpha = mix(rawFrom.a, rawTo.a, swap);

  vec2 cellTexUv = vec2(cellUv.x, 1.0 - cellUv.y);

  if (aura > 0.002) {
    vec2 spread = vec2(cellPx) / max(uResolution, vec2(1.0));
    float edge = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 tap = vec2(
        float(i == 1) - float(i == 2),
        float(i == 3) - float(i == 4)) * spread;
      vec4 sFrom = textureLod(uFrom, texUv + tap, uLod);
      vec4 sTo = textureLod(uTo, texUv + tap, uLod);
      vec4 bFrom = textureLod(uFrom, texUv + tap, uLod + 2.5);
      vec4 bTo = textureLod(uTo, texUv + tap, uLod + 2.5);
      vec3 sharpRgb = mix(
        over(sFrom), over(sTo), swap);
      vec3 broadRgb = mix(
        over(bFrom), over(bTo), swap);
      edge += abs(
        dot(sharpRgb, vec3(0.299, 0.587, 0.114)) -
        dot(broadRgb, vec3(0.299, 0.587, 0.114)));
    }
    edge = clamp(edge / (5.0 * 0.16), 0.0, 1.0);
    float haze = edge * aura * clamp(uGlow, 0.0, 2.0) * 0.5;
    base += uInk * haze * (0.55 + 0.85 * uAdditive);
    alpha = max(alpha, haze * 0.8);
  }

  if (ascii > 0.002) {
    vec4 cellFrom = panel(uFrom, cellTexUv, uLod, fringe);
    vec4 cellTo = panel(uTo, cellTexUv, uLod, fringe);
    vec3 cellRgb = mix(
      over(cellFrom),
      over(cellTo),
      swap);

    float lum = dot(cellRgb, vec3(0.299, 0.587, 0.114));
    float rawInk = abs(lum - uBgLum);
    float ink = min(rawInk * uGain, 1.0);
    float present = S(uThreshold * 0.5, uThreshold + 0.02, ink);

    vec4 broadFrom = textureLod(uFrom, cellTexUv, uLod + 2.5);
    vec4 broadTo = textureLod(uTo, cellTexUv, uLod + 2.5);
    vec3 broadRgb = mix(
      over(broadFrom),
      over(broadTo),
      swap);
    float detail = abs(lum - dot(broadRgb, vec3(0.299, 0.587, 0.114))) * uGain;
    present *= mix(0.5, 1.0, S(0.01, uThreshold + 0.06, detail));

    present *= step(hash21(cell + 11.3), clamp(uDensity, 0.0, 1.0));
    if (uFlicker > 0.001) {
      float roll = hash31(vec3(cell, floor(uTime * 18.0)));
      present *= 1.0 - clamp(uFlicker, 0.0, 1.0) * step(roll, 0.4);
    }

    float t = clamp(ink / 0.35, 0.0, 1.0);
    float amount = clamp((t - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
    amount = mix(amount, 1.0 - amount, clamp(uInvert, 0.0, 1.0));

    float churn = hash31(vec3(cell, floor(uTime * 15.0))) - 0.5;
    float picked = clamp(amount + churn * 0.25, 0.0, 1.0);
    int index = min(int(picked * float(uGlyphCount)), uGlyphCount - 1);

    ivec2 local = ivec2(floor((frag - cell * cellPx) / max(uGlyphPx, 0.001)));
    int pad = int(uSpacing);
    float on = glyphBit(index, ivec2(local.x - pad, local.y - pad));

    vec3 contentInk = clamp(uBg + (cellRgb - uBg) / max(rawInk, 0.2), 0.0, 1.0);
    vec3 glyphColor = mix(contentInk, uInk, clamp(uTint, 0.0, 1.0));
    float level = 0.72 + 0.28 * hash21(cell * 0.91 + 7.7);
    glyphColor *= level;
    glyphColor = mix(glyphColor, vec3(1.0),
      amount * amount * level * 0.55 * uAdditive);

    float strength = ascii * present;
    float lit = on * strength;

    base = mix(base, uBg, clamp(uFade, 0.0, 1.0) * ascii * (1.0 - on));
    base = mix(mix(base, glyphColor, lit), base + glyphColor * lit, uAdditive);
    alpha = max(alpha, lit);
  }

  base = clamp(base, 0.0, 1.0);
  alpha = clamp(alpha, 0.0, 1.0) * uActive;
  outColor = vec4(base * alpha, alpha);
}`

function parseColor(value) {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  ctx.canvas.width = ctx.canvas.height = 1
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r / 255, g / 255, b / 255]
}

/* Draws the block's text into a canvas, word by word, exactly where the
   browser laid it out. This is what the shader reads to know where the
   lines are and what to leave behind. */
function paintText(content, canvas, box, dpr) {
  canvas.width = Math.max(1, Math.round(box.width * dpr))
  canvas.height = Math.max(1, Math.round(box.height * dpr))
  const ctx = canvas.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.textBaseline = 'alphabetic'

  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const style = getComputedStyle(node.parentElement)
    let opacity = 1
    for (let el = node.parentElement; el && el !== content; el = el.parentElement) {
      opacity *= parseFloat(getComputedStyle(el).opacity)
    }
    ctx.globalAlpha = opacity
    ctx.fillStyle = style.color
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
    }

    for (const match of node.textContent.matchAll(/\S+/g)) {
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const rect = range.getClientRects()[0]
      if (!rect) continue
      let word = match[0]
      if (style.textTransform === 'uppercase') word = word.toUpperCase()
      if (style.textTransform === 'lowercase') word = word.toLowerCase()
      const metrics = ctx.measureText(word)
      const ascent = metrics.fontBoundingBoxAscent
      const descent = metrics.fontBoundingBoxDescent
      const y = rect.top - box.top + (rect.height - ascent - descent) / 2 + ascent
      ctx.fillText(word, rect.left - box.left, y)
    }
  }
}

/**
 * Prepares a sweep reveal for `content`, a block of text inside the
 * position: relative element `root`. The text is hidden until show() runs; hide() sweeps it away again.
 * Returns null (and leaves the text visible) if WebGL2 is unavailable.
 */
export function createAsciiSweep(root, content, options = {}) {
  const config = { ...DEFAULTS, ...options }
  const output = document.createElement('canvas')
  output.setAttribute('aria-hidden', 'true')
  Object.assign(output.style, {
    position: 'absolute',
    inset: `${-config.bleed}px`,
    width: `calc(100% + ${config.bleed * 2}px)`,
    height: `calc(100% + ${config.bleed * 2}px)`,
    pointerEvents: 'none',
  })

  const gl = output.getContext('webgl2', {
    alpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    premultipliedAlpha: true,
  })
  if (!gl) return null

  let program
  try {
    const compile = (type, source) => {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
      return shader
    }
    program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  } catch (error) {
    console.warn('ASCII sweep unavailable:', error)
    return null
  }

  const uniforms = {}
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i)
    uniforms[name] = gl.getUniformLocation(program, name)
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const createTexture = () => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    gl.generateMipmap(gl.TEXTURE_2D)
    return texture
  }
  const emptyTexture = createTexture() // "from": nothing
  const textTexture = createTexture() // "to": the text

  const snapshot = document.createElement('canvas')
  const ink = parseColor(config.color)
  const glyphs = new Uint32Array(MAX_GLYPHS)
  const ramp = CHARSETS[config.charset] ?? CHARSETS.ascii
  ramp.slice(0, MAX_GLYPHS).forEach((bits, i) => (glyphs[i] = bits >>> 0))
  const glyphCount = Math.min(ramp.length, MAX_GLYPHS)

  const duration = Math.max(config.duration, 0.05)
  const ease = (t) => 1 - (1 - t) ** 3
  const easeInverse = (p) => 1 - Math.cbrt(1 - p)

  let dpr = 1
  let shown = false // the state we are in, or sweeping towards
  let sweeping = false
  let running = false
  let progress = 0
  let angle = config.angle
  let clockSet = false
  let startTime = 0
  let endTime = 0
  let raf = 0

  // Size the canvas to the block and (re)capture the text layout
  function capture() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    const box = output.getBoundingClientRect()
    paintText(content, snapshot, box, dpr)
    output.width = snapshot.width
    output.height = snapshot.height
    gl.bindTexture(gl.TEXTURE_2D, textTexture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  function render(now, active) {
    const spacing = Math.round(Math.min(Math.max(config.spacing, 0), 3))
    const glyphPx = Math.max(config.scale, 0.5) * dpr
    const radians = (angle * Math.PI) / 180

    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, shown ? emptyTexture : textTexture)
    gl.uniform1i(uniforms.uFrom, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, shown ? textTexture : emptyTexture)
    gl.uniform1i(uniforms.uTo, 1)

    gl.uniform2f(uniforms.uResolution, output.width, output.height)
    gl.uniform1f(uniforms.uProgress, progress)
    gl.uniform2f(uniforms.uDir, Math.cos(radians), Math.sin(radians))
    gl.uniform1f(uniforms.uGlyphPx, glyphPx)
    gl.uniform1f(uniforms.uSpacing, spacing)
    gl.uniform1f(uniforms.uLod, Math.max(0, Math.log2((5 + 2 * spacing) * glyphPx) - 1))
    gl.uniform1uiv(uniforms['uGlyphs[0]'], glyphs)
    gl.uniform1i(uniforms.uGlyphCount, glyphCount)
    gl.uniform1f(uniforms.uBand, Math.min(Math.max(config.band, 0.02), 1))
    gl.uniform1f(uniforms.uSoftness, config.softness)
    gl.uniform1f(uniforms.uTurbulence, Math.max(config.turbulence, 0))
    gl.uniform1f(uniforms.uTrail, Math.max(config.trail, 0))
    gl.uniform3f(uniforms.uInk, ...ink)
    gl.uniform1f(uniforms.uTint, config.tint)
    gl.uniform1f(uniforms.uGlow, config.glow)
    gl.uniform1f(uniforms.uAberration, Math.max(config.aberration, 0) * dpr)
    gl.uniform1f(uniforms.uFlicker, config.flicker)
    gl.uniform1f(uniforms.uDensity, config.density)
    gl.uniform1f(uniforms.uDisplace, Math.max(config.displace, 0) * dpr)
    gl.uniform1f(uniforms.uContrast, Math.max(config.contrast, 0))
    gl.uniform1f(uniforms.uBrightness, config.brightness)
    gl.uniform1f(uniforms.uInvert, config.invert)
    gl.uniform1f(uniforms.uThreshold, Math.max(config.threshold, 0.001))
    gl.uniform1f(uniforms.uFade, config.fade)
    gl.uniform1f(uniforms.uAdditive, 1) // dark page: characters add light
    gl.uniform3f(uniforms.uBg, 0, 0, 0)
    gl.uniform1f(uniforms.uBgLum, 0)
    gl.uniform1f(uniforms.uTime, now / 1000)
    gl.uniform1f(uniforms.uActive, active)
    gl.uniform1f(uniforms.uGain, Math.max(config.gain, 0))

    gl.viewport(0, 0, output.width, output.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  function frame(now) {
    if (!clockSet) {
      clockSet = true
      startTime = now
    }

    let active = 1
    if (sweeping) {
      const linear = Math.min(1, (now - startTime) / 1000 / duration)
      progress = ease(linear)
      if (linear >= 1) {
        // Sweep has landed: hand over to the real text (if revealing)
        sweeping = false
        progress = 1
        endTime = now
        if (shown) content.style.opacity = ''
      }
    }
    if (!sweeping) active = Math.max(0, 1 - (now - endTime) / 1000 / FADE_OUT_S)

    render(now, active)
    if (!sweeping && active <= 0) {
      running = false
      output.style.visibility = 'hidden'
      return
    }
    raf = requestAnimationFrame(frame)
  }

  // Sweep the text in (target true) or out (false). Changing direction
  // mid-sweep turns the band around from where it is.
  function sweepTo(target, sweepAngle = config.angle) {
    if (target === shown) return
    if (sweeping) {
      progress = 1 - progress
      angle = (angle + 180) % 360
      startTime = performance.now() - easeInverse(progress) * duration * 1000
      clockSet = true
    } else {
      progress = 0
      angle = sweepAngle
      clockSet = false
      output.style.visibility = 'visible'
      capture()
    }
    shown = target
    sweeping = true
    content.style.opacity = '0'
    if (!running) {
      running = true
      raf = requestAnimationFrame(frame)
    }
  }

  const onResize = () => running && capture()
  window.addEventListener('resize', onResize)

  content.style.opacity = '0'
  output.style.visibility = 'hidden'
  root.appendChild(output)

  return {
    show: (sweepAngle) => sweepTo(true, sweepAngle),
    hide: (sweepAngle) => sweepTo(false, sweepAngle),
    destroy() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      content.style.opacity = ''
      output.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
