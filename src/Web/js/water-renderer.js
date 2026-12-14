// WebGL2 Water Renderer:
// - Seamless procedural Voronoi caustic texture
// - Aspect-ratio-correct pond background rendering + smooth 0.8s crossfade on live switch
// - 24-slot analytical radial wave ripple ring buffer + ambient organic surface swell
// - Physical refraction of pond bed, sunlit caustic projection, and top-layer surface sky reflections

(function (global) {
  'use strict';

  var MAX_RIPPLES = 24;

  function createShader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Water shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var vs = createShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = createShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('Water program link error:', gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  var QUAD_VS = [
    '#version 300 es',
    'precision highp float;',
    'const vec2 POS[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));',
    'out vec2 v_uv;',
    'void main() {',
    '  vec2 p = POS[gl_VertexID];',
    '  v_uv = p * 0.5 + 0.5;',
    '  v_uv.y = 1.0 - v_uv.y;',
    '  gl_Position = vec4(p, 0.0, 1.0);',
    '}'
  ].join('\n');

  // Shared GLSL snippet calculating water surface slope from ambient waves + up to 24 active ripples
  var WAVE_HELPERS = [
    'vec2 calcWaveSlope(vec2 px, float t, float rippleInt, vec4 ripples[24], float quality) {',
    '  vec2 slope = vec2(0.0);',
    '  // Gentle natural pond surface breeze swell',
    '  slope.x += sin(px.x * 0.011 + t * 0.85) * 0.0022 + cos(px.y * 0.016 - t * 0.62) * 0.0016;',
    '  slope.y += cos(px.y * 0.012 + t * 0.78) * 0.0022 + sin((px.x + px.y) * 0.009 + t * 0.55) * 0.0014;',
    '  if (quality < 0.25) return slope;',
    '  for (int i = 0; i < 24; i++) {',
    '    vec4 r = ripples[i];',
    '    float age = r.z;',
    '    float str = r.w;',
    '    if (str <= 0.001 || age < 0.0 || age > 3.2) continue;',
    '    vec2 d = px - r.xy;',
    '    float dist = length(d);',
    '    float front = age * 145.0;',
    '    float band = dist - front;',
    '    if (abs(band) < 95.0 && dist > 1.0) {',
    '      float env = exp(-abs(band) * 0.042) * exp(-age * 1.15) * str * rippleInt;',
    '      float wave = cos(band * 0.165);',
    '      slope += (d / dist) * (wave * env * 0.022);',
    '    }',
    '  }',
    '  return slope;',
    '}'
  ].join('\n');

  var POND_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 v_uv;',
    'uniform sampler2D u_bgA;',
    'uniform sampler2D u_bgB;',
    'uniform sampler2D u_caustics;',
    'uniform vec2 u_resolution;',
    'uniform vec2 u_bgSizeA;',
    'uniform vec2 u_bgSizeB;',
    'uniform float u_bgMix;',
    'uniform float u_time;',
    'uniform float u_rippleIntensity;',
    'uniform float u_quality;',
    'uniform vec4 u_ripples[24];',
    'out vec4 outColor;',
    WAVE_HELPERS,
    'vec2 coverUV(vec2 uv, vec2 screenRes, vec2 texRes) {',
    '  float screenAR = screenRes.x / max(1.0, screenRes.y);',
    '  float texAR = texRes.x / max(1.0, texRes.y);',
    '  vec2 scale = vec2(1.0);',
    '  if (screenAR > texAR) {',
    '    scale.y = texAR / screenAR;',
    '  } else {',
    '    scale.x = screenAR / texAR;',
    '  }',
    '  return (uv - 0.5) * scale + 0.5;',
    '}',
    'void main() {',
    '  vec2 px = v_uv * u_resolution;',
    '  vec2 slope = calcWaveSlope(px, u_time, u_rippleIntensity, u_ripples, u_quality);',
    '  vec2 refrUV = clamp(v_uv + slope * 0.55, 0.002, 0.998);',
    '  vec2 uvA = coverUV(refrUV, u_resolution, u_bgSizeA);',
    '  vec3 colA = texture(u_bgA, uvA).rgb;',
    '  vec3 bgCol = colA;',
    '  if (u_bgMix > 0.001) {',
    '    vec2 uvB = coverUV(refrUV, u_resolution, u_bgSizeB);',
    '    vec3 colB = texture(u_bgB, uvB).rgb;',
    '    bgCol = mix(colA, colB, u_bgMix);',
    '  }',
    '  // Subtle deep aquatic vignette & emerald absorption',
    '  float vig = 1.0 - smoothstep(0.35, 0.95, length(v_uv - 0.5) * 1.18);',
    '  bgCol *= (0.76 + 0.24 * vig);',
    '  // Dual-layer animated underwater sunlight caustics',
    '  if (u_quality > 0.35) {',
    '    vec2 cScale = px / 520.0;',
    '    vec2 warp = slope * 1.8;',
    '    float c1 = texture(u_caustics, cScale + warp + vec2(u_time * 0.018, u_time * 0.012)).r;',
    '    float c2 = texture(u_caustics, cScale * 1.28 - warp + vec2(-u_time * 0.014, u_time * 0.021)).r;',
    '    float caustic = pow(c1 * 0.65 + c2 * 0.65, 1.85);',
    '    float cStrength = (u_quality > 1.5) ? 0.24 : 0.18;',
    '    bgCol += vec3(0.18, 0.42, 0.40) * (caustic * cStrength);',
    '  }',
    '  outColor = vec4(bgCol, 1.0);',
    '}'
  ].join('\n');

  // Surface reflection & ripple glint overlay rendered ABOVE the Koi
  var SURFACE_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 v_uv;',
    'uniform sampler2D u_caustics;',
    'uniform vec2 u_resolution;',
    'uniform float u_time;',
    'uniform float u_rippleIntensity;',
    'uniform float u_quality;',
    'uniform vec4 u_ripples[24];',
    'out vec4 outColor;',
    WAVE_HELPERS,
    'void main() {',
    '  vec2 px = v_uv * u_resolution;',
    '  vec2 slope = calcWaveSlope(px, u_time, u_rippleIntensity, u_ripples, u_quality);',
    '  // Specular highlights along ripple wave crests',
    '  float slopeMag = length(slope);',
    '  float crest = smoothstep(0.0042, 0.022, slopeMag);',
    '  vec3 skyCol = vec3(0.68, 0.86, 0.90);',
    '  float alpha = crest * 0.22 * u_rippleIntensity;',
    '  // Subtle sky & tree-canopy surface shimmer matching Ref Image 1',
    '  if (u_quality > 0.35) {',
    '    vec2 skyUV = px / 760.0 + slope * 3.5 + vec2(u_time * 0.009, -u_time * 0.007);',
    '    float skyNoise = texture(u_caustics, skyUV).g;',
    '    float sheen = smoothstep(0.45, 0.88, skyNoise) * (0.045 + 0.045 * (1.0 - v_uv.y));',
    '    alpha += sheen;',
    '  }',
    '  outColor = vec4(skyCol, clamp(alpha, 0.0, 0.36));',
    '}'
  ].join('\n');

  // Generates seamless tileable Voronoi cellular ridge caustic texture (R: caustic web, G: soft sky shimmer)
  function generateCausticTexture(gl) {
    var size = 256;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var data = img.data;

    // 7x7 tileable jittered Voronoi grid
    var grid = 7;
    var pts = [];
    var seed = 4242;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (var gy = 0; gy < grid; gy++) {
      for (var gx = 0; gx < grid; gx++) {
        pts.push({
          x: gx + 0.15 + rand() * 0.7,
          y: gy + 0.15 + rand() * 0.7
        });
      }
    }

    for (var py = 0; py < size; py++) {
      var v = (py / size) * grid;
      for (var px = 0; px < size; px++) {
        var u = (px / size) * grid;
        var d1 = 99.0;
        var d2 = 99.0;
        var cx = Math.floor(u);
        var cy = Math.floor(v);

        for (var oy = -1; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            var nx = ((cx + ox) % grid + grid) % grid;
            var ny = ((cy + oy) % grid + grid) % grid;
            var p = pts[ny * grid + nx];
            var wx = p.x + (cx + ox - nx);
            var wy = p.y + (cy + oy - ny);
            var dist = Math.hypot(u - wx, v - wy);
            if (dist < d1) {
              d2 = d1;
              d1 = dist;
            } else if (dist < d2) {
              d2 = dist;
            }
          }
        }

        // Sharp bright caustic ridge where d2 - d1 is small
        var edge = d2 - d1;
        var ridge = Math.pow(Math.max(0.0, 1.0 - edge * 2.35), 2.4);
        var soft = Math.max(0.0, Math.min(1.0, 1.0 - d1 * 1.15));

        var idx = (py * size + px) * 4;
        data[idx] = Math.round(ridge * 255);
        data[idx + 1] = Math.round(soft * 255);
        data[idx + 2] = Math.round(ridge * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function createFallbackBgTexture(gl) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(32, 32, 4, 32, 32, 44);
    g.addColorStop(0, '#0a292e');
    g.addColorStop(1, '#041215');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function WaterRenderer(gl) {
    this.gl = gl;
    this.pondProg = createProgram(gl, QUAD_VS, POND_FS);
    this.surfProg = createProgram(gl, QUAD_VS, SURFACE_FS);
    this.quadVao = gl.createVertexArray();
    this.causticTex = generateCausticTexture(gl);

    this.bgTexA = createFallbackBgTexture(gl);
    this.bgTexB = createFallbackBgTexture(gl);
    this.bgSizeA = [1920, 1080];
    this.bgSizeB = [1920, 1080];
    this.bgMix = 0.0;
    this.crossfading = false;
    this.currentBgUrl = '';
    this.pendingBgUrl = '';

    this.rippleIntensity = 1.0;
    this.ripples = new Float32Array(MAX_RIPPLES * 4);
    this.nextRippleSlot = 0;
    this.activeRippleCount = 0;
  }

  WaterRenderer.prototype.loadBackground = function (url) {
    if (!url || url === this.currentBgUrl) return;
    var self = this;
    this.pendingBgUrl = url;

    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      if (self.pendingBgUrl !== url) return;
      var gl = self.gl;
      var newTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, newTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);

      if (!self.currentBgUrl) {
        // First load: show immediately without fade from fallback
        gl.deleteTexture(self.bgTexA);
        self.bgTexA = newTex;
        self.bgSizeA = [img.naturalWidth || 1920, img.naturalHeight || 1080];
        self.bgMix = 0.0;
        self.crossfading = false;
      } else {
        gl.deleteTexture(self.bgTexB);
        self.bgTexB = newTex;
        self.bgSizeB = [img.naturalWidth || 1920, img.naturalHeight || 1080];
        self.bgMix = 0.0;
        self.crossfading = true;
      }
      self.currentBgUrl = url;
    };
    img.onerror = function (err) {
      console.error('Failed to load background texture:', url, err);
    };
    img.src = url;
  };

  WaterRenderer.prototype.spawnRipple = function (x, y, strength) {
    var slot = this.nextRippleSlot;
    this.nextRippleSlot = (this.nextRippleSlot + 1) % MAX_RIPPLES;
    var off = slot * 4;
    this.ripples[off] = x;
    this.ripples[off + 1] = y;
    this.ripples[off + 2] = 0.0; // age = 0
    this.ripples[off + 3] = Math.max(0.05, Math.min(1.2, strength));
  };

  WaterRenderer.prototype.update = function (dt) {
    var active = 0;
    for (var i = 0; i < MAX_RIPPLES; i++) {
      var off = i * 4;
      if (this.ripples[off + 3] > 0.001) {
        this.ripples[off + 2] += dt;
        if (this.ripples[off + 2] > 3.2) {
          this.ripples[off + 3] = 0.0;
        } else {
          active++;
        }
      }
    }
    this.activeRippleCount = active;

    if (this.crossfading) {
      this.bgMix += dt * 1.35;
      if (this.bgMix >= 1.0) {
        this.gl.deleteTexture(this.bgTexA);
        this.bgTexA = this.bgTexB;
        this.bgSizeA = this.bgSizeB.slice();
        this.bgTexB = createFallbackBgTexture(this.gl);
        this.bgMix = 0.0;
        this.crossfading = false;
      }
    }
  };

  WaterRenderer.prototype.renderPondFloor = function (width, height, timeSec, qualityVal) {
    var gl = this.gl;
    gl.useProgram(this.pondProg);

    gl.uniform2f(gl.getUniformLocation(this.pondProg, 'u_resolution'), width, height);
    gl.uniform2f(gl.getUniformLocation(this.pondProg, 'u_bgSizeA'), this.bgSizeA[0], this.bgSizeA[1]);
    gl.uniform2f(gl.getUniformLocation(this.pondProg, 'u_bgSizeB'), this.bgSizeB[0], this.bgSizeB[1]);
    gl.uniform1f(gl.getUniformLocation(this.pondProg, 'u_bgMix'), this.crossfading ? this.bgMix : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.pondProg, 'u_time'), timeSec);
    gl.uniform1f(gl.getUniformLocation(this.pondProg, 'u_rippleIntensity'), this.rippleIntensity);
    gl.uniform1f(gl.getUniformLocation(this.pondProg, 'u_quality'), qualityVal);
    gl.uniform4fv(gl.getUniformLocation(this.pondProg, 'u_ripples'), this.ripples);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTexA);
    gl.uniform1i(gl.getUniformLocation(this.pondProg, 'u_bgA'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTexB);
    gl.uniform1i(gl.getUniformLocation(this.pondProg, 'u_bgB'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.causticTex);
    gl.uniform1i(gl.getUniformLocation(this.pondProg, 'u_caustics'), 2);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  WaterRenderer.prototype.renderSurfaceOverlay = function (width, height, timeSec, qualityVal) {
    var gl = this.gl;
    gl.useProgram(this.surfProg);

    gl.uniform2f(gl.getUniformLocation(this.surfProg, 'u_resolution'), width, height);
    gl.uniform1f(gl.getUniformLocation(this.surfProg, 'u_time'), timeSec);
    gl.uniform1f(gl.getUniformLocation(this.surfProg, 'u_rippleIntensity'), this.rippleIntensity);
    gl.uniform1f(gl.getUniformLocation(this.surfProg, 'u_quality'), qualityVal);
    gl.uniform4fv(gl.getUniformLocation(this.surfProg, 'u_ripples'), this.ripples);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.causticTex);
    gl.uniform1i(gl.getUniformLocation(this.surfProg, 'u_caustics'), 0);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  global.WaterRenderer = WaterRenderer;
})(window);
