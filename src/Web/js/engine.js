// Main WebGL2 Wallpaper Engine Loop, Quality Scaler & C# WebView2 IPC Bridge

(function (global) {
  'use strict';

  var canvas = document.getElementById('pondCanvas');
  var gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: false,
    stencil: false,
    powerPreference: 'default'
  });

  if (!gl) {
    document.body.innerHTML = '<div style="color:#9fe8df;font-family:Segoe UI;padding:30px;">WebGL2 is required for Koi Pond Live Wallpaper.</div>';
    return;
  }

  var atlas = KoiTextures.buildAtlas();
  var waterRenderer = new WaterRenderer(gl);
  var koiSystem = new KoiSystem(gl, atlas, waterRenderer);
  var mouseSystem = new MouseInteractionSystem();

  var state = {
    paused: false,
    pauseReason: '',
    qualityMode: 'Balanced', // Low | Balanced | High
    qualityVal: 1.0,
    targetFps: 60,
    renderScale: 1.0,
    logicalWidth: window.innerWidth || 1366,
    logicalHeight: window.innerHeight || 768,
    pixelWidth: 1366,
    pixelHeight: 768,
    backgroundUrl: '',
    fishCount: 18
  };

  var rafId = 0;
  var lastTimeMs = performance.now();
  var elapsedSec = 0;
  var frameCounter = 0;
  var fpsAccumTime = 0;
  var currentFps = 0;
  var lastTelemetrySentMs = 0;
  var lastFrameRenderMs = 0;

  function applyQualityMode(mode) {
    state.qualityMode = mode || 'Balanced';
    var dpr = window.devicePixelRatio || 1;
    if (state.qualityMode === 'Low') {
      state.qualityVal = 0.0;
      state.targetFps = 30;
      state.renderScale = Math.min(1.0, 0.78 * dpr);
    } else if (state.qualityMode === 'High') {
      state.qualityVal = 2.0;
      state.targetFps = 60;
      state.renderScale = Math.min(2.0, dpr);
    } else {
      state.qualityVal = 1.0;
      state.targetFps = 60;
      state.renderScale = Math.min(1.25, 0.95 * dpr);
    }
    resizeCanvas();
  }

  function resizeCanvas() {
    state.logicalWidth = Math.max(1, window.innerWidth || 1366);
    state.logicalHeight = Math.max(1, window.innerHeight || 768);
    state.pixelWidth = Math.max(1, Math.round(state.logicalWidth * state.renderScale));
    state.pixelHeight = Math.max(1, Math.round(state.logicalHeight * state.renderScale));
    if (canvas.width !== state.pixelWidth || canvas.height !== state.pixelHeight) {
      canvas.width = state.pixelWidth;
      canvas.height = state.pixelHeight;
    }
  }

  function applySettings(cfg) {
    if (!cfg) return;
    if (typeof cfg.fishCount === 'number') {
      state.fishCount = cfg.fishCount;
      koiSystem.setFishCount(cfg.fishCount, state.logicalWidth, state.logicalHeight);
    }
    if (typeof cfg.swimSpeed === 'number') {
      koiSystem.swimSpeedMultiplier = Math.max(0.25, Math.min(3.0, cfg.swimSpeed));
    }
    if (typeof cfg.rippleIntensity === 'number') {
      var ri = Math.max(0.1, Math.min(2.0, cfg.rippleIntensity));
      koiSystem.rippleIntensity = ri;
      waterRenderer.rippleIntensity = ri;
    }
    if (typeof cfg.qualityMode === 'string' && cfg.qualityMode !== state.qualityMode) {
      applyQualityMode(cfg.qualityMode);
    }
    mouseSystem.configure(cfg);
    if (typeof cfg.backgroundUrl === 'string' && cfg.backgroundUrl) {
      state.backgroundUrl = cfg.backgroundUrl;
      waterRenderer.loadBackground(cfg.backgroundUrl);
    }
  }

  function postToHost(payload) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(payload);
    }
  }

  function sendTelemetry(nowMs, force) {
    if (!force && (nowMs - lastTelemetrySentMs) < 500) return;
    lastTelemetrySentMs = nowMs;

    var sampleFish = [];
    var nSample = Math.min(5, koiSystem.fishList.length);
    for (var i = 0; i < nSample; i++) {
      var f = koiSystem.fishList[i];
      sampleFish.push({
        id: f.id,
        x: Math.round(f.x),
        y: Math.round(f.y),
        scare: Number(f.scareLevel.toFixed(3))
      });
    }

    postToHost({
      type: 'telemetry',
      fps: state.paused ? 0 : Math.round(currentFps),
      paused: state.paused,
      pauseReason: state.pauseReason,
      fishCount: koiSystem.fishList.length,
      maxScare: Number(koiSystem.maxScare.toFixed(3)),
      activeRipples: waterRenderer.activeRippleCount,
      cursorX: Math.round(mouseSystem.x),
      cursorY: Math.round(mouseSystem.y),
      lastMsgType: state.lastMsgType || '',
      background: state.backgroundUrl,
      sampleFish: sampleFish
    });
  }

  function setPaused(paused, reason) {
    var nextPaused = !!paused;
    state.pauseReason = nextPaused ? (reason || 'user') : '';
    if (nextPaused === state.paused) {
      sendTelemetry(performance.now(), true);
      return;
    }
    state.paused = nextPaused;
    if (state.paused) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      currentFps = 0;
      sendTelemetry(performance.now(), true);
    } else {
      lastTimeMs = performance.now();
      lastFrameRenderMs = lastTimeMs;
      fpsAccumTime = 0;
      frameCounter = 0;
      sendTelemetry(lastTimeMs, true);
      rafId = requestAnimationFrame(tick);
    }
  }

  function tick(nowMs) {
    if (state.paused) return;
    rafId = requestAnimationFrame(tick);

    // Optional frame pacing for Low quality mode (30 FPS)
    if (state.targetFps < 55) {
      var minInterval = 1000 / state.targetFps;
      if ((nowMs - lastFrameRenderMs) < (minInterval - 2.0)) {
        return;
      }
      lastFrameRenderMs = nowMs;
    }

    var dt = (nowMs - lastTimeMs) / 1000.0;
    lastTimeMs = nowMs;
    if (dt <= 0) dt = 0.016;
    if (dt > 0.08) dt = 0.08;
    elapsedSec += dt;

    frameCounter++;
    fpsAccumTime += dt;
    if (fpsAccumTime >= 0.5) {
      currentFps = frameCounter / fpsAccumTime;
      frameCounter = 0;
      fpsAccumTime = 0;
    }

    var w = state.logicalWidth;
    var h = state.logicalHeight;

    waterRenderer.update(dt);
    koiSystem.update(dt, w, h, mouseSystem, elapsedSec);

    gl.viewport(0, 0, state.pixelWidth, state.pixelHeight);
    gl.disable(gl.BLEND);
    waterRenderer.renderPondFloor(w, h, elapsedSec, state.qualityVal);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    koiSystem.render(w, h, elapsedSec, state.qualityVal);
    waterRenderer.renderSurfaceOverlay(w, h, elapsedSec, state.qualityVal);

    sendTelemetry(nowMs, false);
  }

  // Fallback local mouse listener for standalone browser preview testing
  window.addEventListener('mousemove', function (e) {
    if (!window.chrome || !window.chrome.webview) {
      mouseSystem.updateCursor(e.clientX, e.clientY, e.movementX * 60, e.movementY * 60, waterRenderer, koiSystem.rippleIntensity);
    }
  });

  window.addEventListener('resize', resizeCanvas);

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', function (event) {
      var msg = event.data;
      if (typeof msg === 'string') {
        try { msg = JSON.parse(msg); } catch (ex) { return; }
      }
      if (!msg || !msg.type) return;
      state.lastMsgType = msg.type;

      if (msg.type === 'init' || msg.type === 'applySettings') {
        applySettings(msg.settings || msg);
        if (typeof msg.paused === 'boolean') {
          setPaused(msg.paused, msg.pauseReason);
        }
      } else if (msg.type === 'mouse') {
        mouseSystem.updateCursor(msg.x, msg.y, msg.vx, msg.vy, waterRenderer, koiSystem.rippleIntensity);
      } else if (msg.type === 'setPaused') {
        setPaused(msg.paused, msg.reason);
      }
    });
  }

  // Boot engine immediately with default fish so scene renders smoothly even before first IPC message
  applyQualityMode('Balanced');
  koiSystem.setFishCount(state.fishCount, state.logicalWidth, state.logicalHeight);

  // If opened outside C# host, load relative background for previewing
  if (!window.chrome || !window.chrome.webview) {
    waterRenderer.loadBackground('../../backgrounds/obsidian_emerald_depths.jpg');
  }

  postToHost({ type: 'ready' });
  rafId = requestAnimationFrame(tick);

  // Expose debug handle for automated verification if needed
  global.__koiEngine = {
    getTelemetry: function () {
      return {
        fps: Math.round(currentFps),
        fishCount: koiSystem.fishList.length,
        maxScare: koiSystem.maxScare,
        activeRipples: waterRenderer.activeRippleCount,
        paused: state.paused
      };
    }
  };
})(window);
