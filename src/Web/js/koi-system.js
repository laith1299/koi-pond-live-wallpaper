// 16-segment spine-skinned biomechanical Koi fish simulation & batched WebGL2 renderer
// Includes depth-sorted soft underwater shadows, articulated pectoral/pelvic/dorsal fins,
// natural burst-and-glide propulsion, separation steering, and 3D cylindrical sunlight shading.

(function (global) {
  'use strict';

  var SEGMENTS = 16;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function createShader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Koi shader error:', gl.getShaderInfoLog(s));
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
      console.error('Koi program link error:', gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  // Vertex attribute layout (9 floats per vertex):
  // a_pos (2), a_uv (2), a_depth (1), a_flank (1: -1 left .. +1 right), a_scare (1), a_kind (1: 0=shadow, 1=body, 2=fin), a_alpha (1)
  var FLOATS_PER_VERT = 9;

  var KOI_VS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 a_pos;',
    'in vec2 a_uv;',
    'in float a_depth;',
    'in float a_flank;',
    'in float a_scare;',
    'in float a_kind;',
    'in float a_alpha;',
    'uniform vec2 u_resolution;',
    'out vec2 v_uv;',
    'out vec2 v_screenPos;',
    'out float v_depth;',
    'out float v_flank;',
    'out float v_scare;',
    'out float v_kind;',
    'out float v_alpha;',
    'void main() {',
    '  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;',
    '  clip.y = -clip.y;',
    '  gl_Position = vec4(clip, 0.0, 1.0);',
    '  v_uv = a_uv;',
    '  v_screenPos = a_pos;',
    '  v_depth = a_depth;',
    '  v_flank = a_flank;',
    '  v_scare = a_scare;',
    '  v_kind = a_kind;',
    '  v_alpha = a_alpha;',
    '}'
  ].join('\n');

  var KOI_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 v_uv;',
    'in vec2 v_screenPos;',
    'in float v_depth;',
    'in float v_flank;',
    'in float v_scare;',
    'in float v_kind;',
    'in float v_alpha;',
    'uniform sampler2D u_atlas;',
    'uniform sampler2D u_caustics;',
    'uniform vec2 u_resolution;',
    'uniform float u_time;',
    'uniform float u_quality;',
    'out vec4 outColor;',
    'void main() {',
    '  if (v_kind < 0.5) {',
    '    // Soft underwater shadow cast on pond bed & deeper fish',
    '    float edgeFade = 1.0 - smoothstep(0.35, 1.0, abs(v_flank));',
    '    float a = v_alpha * edgeFade;',
    '    outColor = vec4(0.012, 0.028, 0.032, a);',
    '    return;',
    '  }',
    '  vec4 tex = texture(u_atlas, v_uv);',
    '  if (tex.a < 0.02) discard;',
    '  vec3 col = tex.rgb;',
    '  if (v_kind < 1.5) {',
    '    // 3D cylindrical dorsal lighting on Koi body',
    '    float f = clamp(v_flank, -1.0, 1.0);',
    '    float nz = sqrt(max(0.08, 1.0 - f * f));',
    '    vec3 normal = normalize(vec3(f * 0.72, -0.18, nz));',
    '    vec3 sunDir = normalize(vec3(-0.34, -0.44, 0.83));',
    '    float diff = clamp(dot(normal, sunDir), 0.0, 1.0);',
    '    float spec = pow(max(0.0, dot(reflect(-sunDir, normal), vec3(0.0, 0.0, 1.0))), 26.0);',
    '    float shade = 0.62 + 0.50 * diff;',
    '    col = col * shade + vec3(0.95, 0.99, 1.0) * (spec * 0.16 * (0.5 + 0.5 * v_depth));',
    '    // Subtle sunlit underwater caustic dapple over Koi back',
    '    if (u_quality > 0.5) {',
    '      vec2 cuv = v_screenPos / 460.0;',
    '      float c1 = texture(u_caustics, cuv + vec2(u_time * 0.022, u_time * 0.015)).r;',
    '      col += vec3(0.28, 0.44, 0.42) * (c1 * 0.14 * (0.45 + 0.55 * v_depth));',
    '    }',
    '  } else {',
    '    // Translucent fin highlight',
    '    col *= (0.86 + 0.20 * v_depth);',
    '  }',
    '  // Depth-based water absorption: deeper fish blend naturally into emerald water',
    '  vec3 deepWaterTint = vec3(0.025, 0.145, 0.165);',
    '  float clarity = 0.60 + 0.40 * v_depth;',
    '  col = mix(deepWaterTint, col, clarity);',
    '  float finalAlpha = tex.a * v_alpha;',
    '  outColor = vec4(col, finalAlpha);',
    '}'
  ].join('\n');

  function KoiFish(id, width, height, atlas) {
    this.id = id;
    this.skin = atlas.skins[id % atlas.skins.length];
    this.atlas = atlas;

    this.x = Math.random() * width;
    this.y = Math.random() * height;
    this.heading = Math.random() * Math.PI * 2;
    this.targetTurnRate = 0;
    this.turnRate = 0;

    // Realistic variation across adult & young Koi sizes (Ref Image 1 & 2)
    var sizeBias = Math.random();
    if (sizeBias < 0.20) {
      // Large graceful champion Koi
      this.length = 175 + Math.random() * 55;
    } else if (sizeBias < 0.72) {
      // Medium Koi
      this.length = 115 + Math.random() * 55;
    } else {
      // Nimble smaller Koi
      this.length = 74 + Math.random() * 38;
    }
    this.width = this.length * (0.132 + Math.random() * 0.022);

    // Depth layer 0.20 (deep) .. 0.94 (near surface)
    this.depth = 0.22 + Math.random() * 0.72;
    this.depthTarget = this.depth;

    this.baseCruiseSpeed = (44 + Math.random() * 34) * (0.86 + 0.24 * (140 / this.length));
    this.speed = this.baseCruiseSpeed;
    this.tailPhase = Math.random() * Math.PI * 2;
    this.wanderPhase = Math.random() * 100;
    this.wanderRate = 0.45 + Math.random() * 0.45;
    this.glideTimer = Math.random() * 5.0;

    // Individual personality traits so fish never move as one robotic flock
    this.radiusScale = 0.80 + Math.random() * 0.42;
    this.agility = 0.85 + Math.random() * 0.45;
    this.recoveryRate = 0.65 + Math.random() * 0.55;
    this.preferredTurnSide = (Math.random() < 0.5) ? -1 : 1;

    this.scareLevel = 0;
    this.lastRippleMs = 0;
    this.prevHeading = this.heading;
    this.pecPhase = Math.random() * Math.PI * 2;

    // Initialize 16 spine joints trailing behind head
    this.joints = [];
    var segLen = this.length / (SEGMENTS - 1);
    for (var i = 0; i < SEGMENTS; i++) {
      this.joints.push({
        x: this.x - Math.cos(this.heading) * segLen * i,
        y: this.y - Math.sin(this.heading) * segLen * i,
        nx: -Math.sin(this.heading),
        ny: Math.cos(this.heading)
      });
    }
  }

  function KoiSystem(gl, atlas, waterRenderer) {
    this.gl = gl;
    this.atlas = atlas;
    this.waterRenderer = waterRenderer;
    this.fishList = [];
    this.maxScare = 0;
    this.swimSpeedMultiplier = 1.0;
    this.rippleIntensity = 1.0;

    this.program = createProgram(gl, KOI_VS, KOI_FS);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();

    // Upload 2048x2048 procedural Koi atlas texture
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);

    // Pre-allocate vertex buffer capacity for up to 60 fish
    // Per fish: shadow(32) + 2*pec(8) + 2*pelvic(8) + body(32) + dorsal(16) = ~96 verts + 6 degenerate connectors
    this.maxVerts = 60 * 130;
    this.vertexData = new Float32Array(this.maxVerts * FLOATS_PER_VERT);
    this.vertCount = 0;

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexData.byteLength, gl.DYNAMIC_DRAW);

    var stride = FLOATS_PER_VERT * 4;
    var locPos = gl.getAttribLocation(this.program, 'a_pos');
    var locUv = gl.getAttribLocation(this.program, 'a_uv');
    var locDepth = gl.getAttribLocation(this.program, 'a_depth');
    var locFlank = gl.getAttribLocation(this.program, 'a_flank');
    var locScare = gl.getAttribLocation(this.program, 'a_scare');
    var locKind = gl.getAttribLocation(this.program, 'a_kind');
    var locAlpha = gl.getAttribLocation(this.program, 'a_alpha');

    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(locUv);
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(locDepth);
    gl.vertexAttribPointer(locDepth, 1, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(locFlank);
    gl.vertexAttribPointer(locFlank, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(locScare);
    gl.vertexAttribPointer(locScare, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(locKind);
    gl.vertexAttribPointer(locKind, 1, gl.FLOAT, false, stride, 28);
    gl.enableVertexAttribArray(locAlpha);
    gl.vertexAttribPointer(locAlpha, 1, gl.FLOAT, false, stride, 32);

    gl.bindVertexArray(null);

    this.uResolution = gl.getUniformLocation(this.program, 'u_resolution');
    this.uTime = gl.getUniformLocation(this.program, 'u_time');
    this.uQuality = gl.getUniformLocation(this.program, 'u_quality');
    this.uAtlas = gl.getUniformLocation(this.program, 'u_atlas');
    this.uCaustics = gl.getUniformLocation(this.program, 'u_caustics');
  }

  KoiSystem.prototype.setFishCount = function (count, width, height) {
    var target = clamp(Math.round(count), 3, 55);
    while (this.fishList.length < target) {
      this.fishList.push(new KoiFish(this.fishList.length, width, height, this.atlas));
    }
    if (this.fishList.length > target) {
      this.fishList.length = target;
    }
  };

  KoiSystem.prototype.update = function (dt, width, height, mouseSystem, timeSec) {
    var nowMs = performance.now();
    var maxScare = 0;
    var count = this.fishList.length;
    var speedMult = this.swimSpeedMultiplier;
    var rippleMult = this.rippleIntensity;

    for (var i = 0; i < count; i++) {
      var f = this.fishList[i];
      f.wanderPhase += dt * f.wanderRate;
      f.glideTimer += dt;

      // 1. Calm wandering vector (slow multi-harmonic curves)
      var wanderTurn = Math.sin(f.wanderPhase) * 0.55 + Math.cos(f.wanderPhase * 0.43 + i) * 0.35;
      var desiredX = Math.cos(f.heading + wanderTurn * 0.48);
      var desiredY = Math.sin(f.heading + wanderTurn * 0.48);

      // 2. Soft pond margin steering so fish curve naturally before exiting screen
      var margin = Math.max(95, Math.min(width, height) * 0.14);
      var edgeForce = 0;
      if (f.x < margin) { desiredX += (1.0 - f.x / margin) * 1.45; edgeForce += 0.4; }
      if (f.x > width - margin) { desiredX -= (1.0 - (width - f.x) / margin) * 1.45; edgeForce += 0.4; }
      if (f.y < margin) { desiredY += (1.0 - f.y / margin) * 1.45; edgeForce += 0.4; }
      if (f.y > height - margin) { desiredY -= (1.0 - (height - f.y) / margin) * 1.45; edgeForce += 0.4; }

      // 3. Gentle fish-to-fish personal space separation (similar depth layer only)
      var sepX = 0;
      var sepY = 0;
      for (var j = 0; j < count; j++) {
        if (i === j) continue;
        var o = this.fishList[j];
        if (Math.abs(f.depth - o.depth) > 0.32) continue;
        var sdx = f.x - o.x;
        var sdy = f.y - o.y;
        var minDist = (f.width + o.width) * 1.65;
        var d2 = sdx * sdx + sdy * sdy;
        if (d2 > 1.0 && d2 < minDist * minDist) {
          var d = Math.sqrt(d2);
          var push = (1.0 - d / minDist) * 0.95;
          sepX += (sdx / d) * push;
          sepY += (sdy / d) * push;
        }
      }
      desiredX += sepX;
      desiredY += sepY;

      // 4. Interactive global mouse avoidance
      var evasion = mouseSystem.evaluateFish(f, dt, nowMs);
      if (evasion.targetScare > 0.01) {
        desiredX += evasion.steerX * (2.8 + evasion.targetScare * 3.4);
        desiredY += evasion.steerY * (2.8 + evasion.targetScare * 3.4);
        if (evasion.targetScare > f.scareLevel) {
          f.scareLevel += (evasion.targetScare - f.scareLevel) * Math.min(1.0, dt * 8.5);
        }
      } else {
        // Smooth exponential recovery back to relaxed cruising
        f.scareLevel *= Math.exp(-dt * f.recoveryRate);
        if (f.scareLevel < 0.004) f.scareLevel = 0;
      }

      if (f.scareLevel > maxScare) maxScare = f.scareLevel;

      // 5. Smooth angular steering (prevents unnatural snap turns)
      var desiredAngle = Math.atan2(desiredY, desiredX);
      var angleDiff = wrapAngle(desiredAngle - f.heading);
      var maxTurnSpeed = (1.55 + f.scareLevel * 3.8 + edgeForce * 0.6) * f.agility;
      var targetTurn = clamp(angleDiff * (3.2 + f.scareLevel * 4.5), -maxTurnSpeed, maxTurnSpeed);
      f.turnRate += (targetTurn - f.turnRate) * Math.min(1.0, dt * (6.5 + f.scareLevel * 6.0));
      f.prevHeading = f.heading;
      f.heading = wrapAngle(f.heading + f.turnRate * dt);

      // 6. Burst-and-glide swimming speed + startle acceleration
      var glideCycle = 0.82 + 0.22 * Math.sin(f.glideTimer * 0.95 + i);
      var targetSpeed = f.baseCruiseSpeed * glideCycle * speedMult * (1.0 + f.scareLevel * 2.55);
      var accelRate = (targetSpeed > f.speed) ? (3.5 + f.scareLevel * 7.0) : 1.75;
      f.speed += (targetSpeed - f.speed) * Math.min(1.0, dt * accelRate);

      // Advance head
      f.x += Math.cos(f.heading) * f.speed * dt;
      f.y += Math.sin(f.heading) * f.speed * dt;

      // Hard safety containment if window resized smaller
      if (f.x < -f.length) f.x = width + f.length * 0.4;
      if (f.x > width + f.length) f.x = -f.length * 0.4;
      if (f.y < -f.length) f.y = height + f.length * 0.4;
      if (f.y > height + f.length) f.y = -f.length * 0.4;

      // Gentle vertical depth breathing
      if (Math.random() < dt * 0.22) {
        f.depthTarget = 0.22 + Math.random() * 0.72;
      }
      f.depth += (f.depthTarget - f.depth) * Math.min(1.0, dt * 0.45);

      // 7. Tail & pectoral fin oscillation phase proportional to swimming effort
      var strokeFreq = (4.2 + (f.speed / 34.0) * 2.8) * (0.85 + 0.15 * speedMult);
      f.tailPhase += dt * strokeFreq;
      f.pecPhase += dt * (2.6 + f.scareLevel * 4.0);

      // 8. Spawn subtle water ripples on acceleration, sharp turns, or near-surface tail flicks
      var turnIntensity = Math.abs(f.turnRate);
      if (this.waterRenderer && (f.scareLevel > 0.20 || (turnIntensity > 1.35 && f.depth > 0.55))) {
        var cooldown = (f.scareLevel > 0.35) ? 165 : 320;
        if (nowMs - f.lastRippleMs > cooldown) {
          var tailJoint = f.joints[SEGMENTS - 3];
          var rx = (f.scareLevel > 0.25) ? (f.x * 0.35 + tailJoint.x * 0.65) : tailJoint.x;
          var ry = (f.scareLevel > 0.25) ? (f.y * 0.35 + tailJoint.y * 0.65) : tailJoint.y;
          var rStrength = clamp((0.28 + f.scareLevel * 0.68 + turnIntensity * 0.14) * rippleMult, 0.12, 1.0);
          this.waterRenderer.spawnRipple(rx, ry, rStrength);
          f.lastRippleMs = nowMs;
        }
      }

      // 9. Update 16-segment spine kinematics (head-anchored chain + travelling propulsion wave)
      var segLen = f.length / (SEGMENTS - 1);
      f.joints[0].x = f.x;
      f.joints[0].y = f.y;
      var headNx = -Math.sin(f.heading);
      var headNy = Math.cos(f.heading);
      f.joints[0].nx = headNx;
      f.joints[0].ny = headNy;

      var waveAmp = f.width * (0.14 + 0.26 * Math.min(1.2, f.speed / 120.0));
      var prevX = f.x;
      var prevY = f.y;

      for (var s = 1; s < SEGMENTS; s++) {
        var jnt = f.joints[s];
        var dxJ = jnt.x - prevX;
        var dyJ = jnt.y - prevY;
        var distJ = Math.hypot(dxJ, dyJ) || 0.001;

        // Enforce skeletal segment length along trailing path
        var baseX = prevX + (dxJ / distJ) * segLen;
        var baseY = prevY + (dyJ / distJ) * segLen;

        var u = s / (SEGMENTS - 1);
        // Travelling S-wave amplitude grows smoothly from shoulders to tail fin
        var env = Math.pow(u, 1.72);
        var tangentX = (prevX - baseX) / segLen;
        var tangentY = (prevY - baseY) / segLen;
        var normalX = -tangentY;
        var normalY = tangentX;

        var lateralSwim = Math.sin(f.tailPhase - u * 4.55) * waveAmp * env;
        // Blend subtle swimming wave displacement onto spine joint
        jnt.x = baseX + normalX * lateralSwim * 0.16;
        jnt.y = baseY + normalY * lateralSwim * 0.16;

        // Re-clamp exact distance so fish never stretches or compresses
        var rdx = jnt.x - prevX;
        var rdy = jnt.y - prevY;
        var rDist = Math.hypot(rdx, rdy) || 0.001;
        jnt.x = prevX + (rdx / rDist) * segLen;
        jnt.y = prevY + (rdy / rDist) * segLen;
        jnt.nx = -(jnt.y - prevY) / segLen;
        jnt.ny = (jnt.x - prevX) / segLen;

        prevX = jnt.x;
        prevY = jnt.y;
      }
    }

    this.maxScare = maxScare;
  };

  // Push vertex into pre-allocated Float32Array
  KoiSystem.prototype.pushVert = function (x, y, u, v, depth, flank, scare, kind, alpha) {
    var base = this.vertCount * FLOATS_PER_VERT;
    var buf = this.vertexData;
    buf[base] = x;
    buf[base + 1] = y;
    buf[base + 2] = u;
    buf[base + 3] = v;
    buf[base + 4] = depth;
    buf[base + 5] = flank;
    buf[base + 6] = scare;
    buf[base + 7] = kind;
    buf[base + 8] = alpha;
    this.vertCount++;
  };

  // Appends a triangle strip with degenerate stitch triangles so all fish render in a single draw call
  KoiSystem.prototype.beginStrip = function (x, y, u, v, depth, flank, scare, kind, alpha) {
    if (this.vertCount > 0) {
      // Duplicate previous last vertex
      var prev = (this.vertCount - 1) * FLOATS_PER_VERT;
      var b = this.vertexData;
      this.pushVert(b[prev], b[prev + 1], b[prev + 2], b[prev + 3], b[prev + 4], b[prev + 5], b[prev + 6], b[prev + 7], b[prev + 8]);
      // Duplicate new first vertex
      this.pushVert(x, y, u, v, depth, flank, scare, kind, alpha);
    }
    this.pushVert(x, y, u, v, depth, flank, scare, kind, alpha);
  };

  // Builds a quad strip for one articulated fin (pectoral or pelvic)
  KoiSystem.prototype.appendFinQuad = function (rootX, rootY, dirAngle, finLength, finWidth, sideSign, finUV, depth, scare, alpha) {
    var cosA = Math.cos(dirAngle);
    var sinA = Math.sin(dirAngle);
    var perpX = -sinA * sideSign;
    var perpY = cosA * sideSign;

    // 4-point quad: base-lead, base-trail, tip-lead, tip-trail
    var u0 = finUV[0];
    var v0 = finUV[1];
    var uw = finUV[2];
    var vh = finUV[3];

    var blx = rootX - perpX * (finWidth * 0.22);
    var bly = rootY - perpY * (finWidth * 0.22);
    var btx = rootX + perpX * (finWidth * 0.35);
    var bty = rootY + perpY * (finWidth * 0.35);

    var tipX = rootX + cosA * finLength;
    var tipY = rootY + sinA * finLength;
    var tlx = tipX - perpX * (finWidth * 0.56);
    var tly = tipY - perpY * (finWidth * 0.56);
    var ttx = tipX + perpX * (finWidth * 0.64);
    var tty = tipY + perpY * (finWidth * 0.64);

    this.beginStrip(blx, bly, u0, v0, depth, -sideSign, scare, 2.0, alpha);
    this.pushVert(btx, bty, u0 + uw, v0, depth, sideSign, scare, 2.0, alpha);
    this.pushVert(tlx, tly, u0, v0 + vh, depth, -sideSign, scare, 2.0, alpha);
    this.pushVert(ttx, tty, u0 + uw, v0 + vh, depth, sideSign, scare, 2.0, alpha);
  };

  KoiSystem.prototype.render = function (width, height, timeSec, qualityVal) {
    var gl = this.gl;
    this.vertCount = 0;

    // Sort fish back-to-front by depth so shallow fish naturally swim & cast shadows over deeper fish
    var sorted = this.fishList.slice().sort(function (a, b) {
      return a.depth - b.depth;
    });

    // Sunlight direction offset for underwater cast shadows (from upper-left to lower-right)
    var shadowBaseX = 16;
    var shadowBaseY = 22;

    for (var i = 0; i < sorted.length; i++) {
      var f = sorted[i];
      var bUV = f.skin.bodyUV;
      var fUV = f.skin.finUV;
      var shOffX = shadowBaseX + f.depth * 32;
      var shOffY = shadowBaseY + f.depth * 42;
      var shAlpha = 0.24 + 0.14 * (1.0 - f.depth);

      // 1. Soft projected underwater shadow
      for (var s = 0; s < SEGMENTS; s++) {
        var u = s / (SEGMENTS - 1);
        var j = f.joints[s];
        var hw = this.atlas.getHalfWidth(u) * f.width * 1.12;
        var lx = j.x + shOffX + j.nx * hw;
        var ly = j.y + shOffY + j.ny * hw;
        var rx = j.x + shOffX - j.nx * hw;
        var ry = j.y + shOffY - j.ny * hw;
        if (s === 0) {
          this.beginStrip(lx, ly, 0, 0, f.depth, -1.0, f.scareLevel, 0.0, shAlpha);
        } else {
          this.pushVert(lx, ly, 0, 0, f.depth, -1.0, f.scareLevel, 0.0, shAlpha);
        }
        this.pushVert(rx, ry, 0, 0, f.depth, 1.0, f.scareLevel, 0.0, shAlpha);
      }

      // 2. Articulated Pectoral Fins (attached near shoulder joint 3)
      var jPec = f.joints[3];
      var pecTanAngle = Math.atan2(f.joints[2].y - f.joints[4].y, f.joints[2].x - f.joints[4].x);
      var tuck = f.scareLevel * 0.42; // Fins tuck back during high-speed burst
      var pecRowLeft = Math.sin(f.pecPhase) * 0.18 * (1.0 - f.scareLevel * 0.7) + clamp(f.turnRate * 0.14, -0.25, 0.25);
      var pecRowRight = Math.sin(f.pecPhase + 0.35) * 0.18 * (1.0 - f.scareLevel * 0.7) - clamp(f.turnRate * 0.14, -0.25, 0.25);

      var shoulderOff = this.atlas.getHalfWidth(3 / (SEGMENTS - 1)) * f.width * 0.72;
      var pecLen = f.width * 1.05;
      var pecWid = f.width * 0.78;

      this.appendFinQuad(
        jPec.x + jPec.nx * shoulderOff,
        jPec.y + jPec.ny * shoulderOff,
        pecTanAngle + 2.02 + tuck + pecRowLeft,
        pecLen, pecWid, 1, fUV, f.depth, f.scareLevel, 0.90
      );
      this.appendFinQuad(
        jPec.x - jPec.nx * shoulderOff,
        jPec.y - jPec.ny * shoulderOff,
        pecTanAngle - 2.02 - tuck - pecRowRight,
        pecLen, pecWid, -1, fUV, f.depth, f.scareLevel, 0.90
      );

      // 3. Articulated Pelvic Fins (smaller pair near joint 7)
      var jPel = f.joints[7];
      var pelTanAngle = Math.atan2(f.joints[6].y - f.joints[8].y, f.joints[6].x - f.joints[8].x);
      var pelOff = this.atlas.getHalfWidth(7 / (SEGMENTS - 1)) * f.width * 0.62;
      var pelLen = f.width * 0.58;
      var pelWid = f.width * 0.44;
      this.appendFinQuad(
        jPel.x + jPel.nx * pelOff,
        jPel.y + jPel.ny * pelOff,
        pelTanAngle + 2.28 + tuck * 0.6,
        pelLen, pelWid, 1, fUV, f.depth, f.scareLevel, 0.80
      );
      this.appendFinQuad(
        jPel.x - jPel.nx * pelOff,
        jPel.y - jPel.ny * pelOff,
        pelTanAngle - 2.28 - tuck * 0.6,
        pelLen, pelWid, -1, fUV, f.depth, f.scareLevel, 0.80
      );

      // 4. 16-Segment Spine-Skinned Koi Body & Forked Caudal Tail
      for (var k = 0; k < SEGMENTS; k++) {
        var uk = k / (SEGMENTS - 1);
        var jk = f.joints[k];
        var hwk = this.atlas.getHalfWidth(uk) * f.width;
        var texU = bUV[0] + uk * bUV[2];
        var texVLeft = bUV[1];
        var texVRight = bUV[1] + bUV[3];

        var blx = jk.x + jk.nx * hwk;
        var bly = jk.y + jk.ny * hwk;
        var brx = jk.x - jk.nx * hwk;
        var bry = jk.y - jk.ny * hwk;

        if (k === 0) {
          this.beginStrip(blx, bly, texU, texVLeft, f.depth, -1.0, f.scareLevel, 1.0, 1.0);
        } else {
          this.pushVert(blx, bly, texU, texVLeft, f.depth, -1.0, f.scareLevel, 1.0, 1.0);
        }
        this.pushVert(brx, bry, texU, texVRight, f.depth, 1.0, f.scareLevel, 1.0, 1.0);
      }

      // 5. Flowing Dorsal Fin Ribbon along mid-back (joints 5..11)
      for (var d = 5; d <= 11; d++) {
        var ud = (d - 5) / 6;
        var jd = f.joints[d];
        var sway = Math.sin(f.tailPhase - (d / (SEGMENTS - 1)) * 4.5 + 0.4) * f.width * 0.16;
        var dHalf = f.width * (0.06 + 0.16 * Math.sin(ud * Math.PI));
        var dCx = jd.x + jd.nx * sway;
        var dCy = jd.y + jd.ny * sway;
        var fu = fUV[0] + ud * fUV[2];
        var fv0 = fUV[1] + 0.12 * fUV[3];
        var fv1 = fUV[1] + 0.88 * fUV[3];

        var dlx = dCx + jd.nx * dHalf;
        var dly = dCy + jd.ny * dHalf;
        var drx = dCx - jd.nx * dHalf;
        var dry = dCy - jd.ny * dHalf;

        if (d === 5) {
          this.beginStrip(dlx, dly, fu, fv0, f.depth, -0.3, f.scareLevel, 2.0, 0.62);
        } else {
          this.pushVert(dlx, dly, fu, fv0, f.depth, -0.3, f.scareLevel, 2.0, 0.62);
        }
        this.pushVert(drx, dry, fu, fv1, f.depth, 0.3, f.scareLevel, 2.0, 0.62);
      }
    }

    if (this.vertCount === 0) return;

    gl.useProgram(this.program);
    gl.uniform2f(this.uResolution, width, height);
    gl.uniform1f(this.uTime, timeSec);
    gl.uniform1f(this.uQuality, qualityVal);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(this.uAtlas, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.waterRenderer.causticTex);
    gl.uniform1i(this.uCaustics, 1);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData.subarray(0, this.vertCount * FLOATS_PER_VERT));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.vertCount);
    gl.bindVertexArray(null);
  };

  global.KoiSystem = KoiSystem;
})(window);
