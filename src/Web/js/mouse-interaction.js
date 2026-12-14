// Global cursor tracking and natural per-fish evasion / wake ripple steering

(function (global) {
  'use strict';

  function MouseInteractionSystem() {
    this.enabled = true;
    this.radius = 190;
    this.sensitivity = 1.0;

    this.x = -9999;
    this.y = -9999;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.hasValidCursor = false;
    this.lastUpdateMs = 0;
    this.lastCursorRippleMs = 0;
  }

  MouseInteractionSystem.prototype.configure = function (opts) {
    if (typeof opts.mouseInteractionEnabled === 'boolean') {
      this.enabled = opts.mouseInteractionEnabled;
    }
    if (typeof opts.interactionRadius === 'number') {
      this.radius = Math.max(60, Math.min(450, opts.interactionRadius));
    }
    if (typeof opts.interactionSensitivity === 'number') {
      this.sensitivity = Math.max(0.2, Math.min(2.5, opts.interactionSensitivity));
    }
  };

  MouseInteractionSystem.prototype.updateCursor = function (x, y, vx, vy, waterRenderer, rippleIntensity) {
    var now = performance.now();
    this.x = x;
    this.y = y;
    // Smooth incoming velocity slightly so micro-jitter doesn't over-trigger
    this.vx = this.vx * 0.45 + (vx || 0) * 0.55;
    this.vy = this.vy * 0.45 + (vy || 0) * 0.55;
    this.speed = Math.hypot(this.vx, this.vy);
    this.hasValidCursor = (x > -2000 && y > -2000);
    this.lastUpdateMs = now;

    // Gentle water surface touch ripple when cursor glides quickly across the pond
    if (this.enabled && this.hasValidCursor && waterRenderer && this.speed > 320 && (now - this.lastCursorRippleMs) > 95) {
      var str = Math.min(0.65, (this.speed - 250) / 1400) * (rippleIntensity || 1.0);
      if (str > 0.08) {
        waterRenderer.spawnRipple(x, y, str * 0.52);
        this.lastCursorRippleMs = now;
      }
    }
  };

  // Computes natural, independent avoidance steering for a single fish
  // Returns { steerX, steerY, targetScare, triggeredRipple }
  MouseInteractionSystem.prototype.evaluateFish = function (fish, dt, nowMs) {
    if (!this.enabled || !this.hasValidCursor) {
      return { steerX: 0, steerY: 0, targetScare: 0, triggeredRipple: false };
    }

    // Smoothly decay cursor velocity when idle so lead vector settles quickly
    if (nowMs - this.lastUpdateMs > 40) {
      var decay = Math.exp(-dt * 8.0);
      this.vx *= decay;
      this.vy *= decay;
      this.speed = Math.hypot(this.vx, this.vy);
    }

    // Clamped predictive cursor lead so fast flicks never overshoot a fish under the cursor
    var leadScale = 0.075;
    var rawLeadX = this.vx * leadScale;
    var rawLeadY = this.vy * leadScale;
    var rawLeadMag = Math.hypot(rawLeadX, rawLeadY);
    if (rawLeadMag > 55) {
      rawLeadX = (rawLeadX / rawLeadMag) * 55;
      rawLeadY = (rawLeadY / rawLeadMag) * 55;
    }
    var leadX = this.x + rawLeadX;
    var leadY = this.y + rawLeadY;

    // Check closest threat across snout, mid-body, and actual cursor vs clamped lead
    var midX = fish.x - Math.cos(fish.heading) * fish.length * 0.35;
    var midY = fish.y - Math.sin(fish.heading) * fish.length * 0.35;

    var dxLeadH = fish.x - leadX;
    var dyLeadH = fish.y - leadY;
    var dLeadH = Math.hypot(dxLeadH, dyLeadH);

    var dxActH = fish.x - this.x;
    var dyActH = fish.y - this.y;
    var dActH = Math.hypot(dxActH, dyActH);

    var dxMid = midX - this.x;
    var dyMid = midY - this.y;
    var dMid = Math.hypot(dxMid, dyMid);

    var dx = dxActH;
    var dy = dyActH;
    var dist = dActH;
    if (dLeadH < dist) { dx = dxLeadH; dy = dyLeadH; dist = dLeadH; }
    if (dMid < dist) { dx = dxMid; dy = dyMid; dist = dMid; }

    // Individual detection radius per fish (independent reactions)
    var effectiveRadius = this.radius * fish.radiusScale * (0.88 + 0.16 * fish.depth);
    if (dist >= effectiveRadius || dist < 0.001) {
      return { steerX: 0, steerY: 0, targetScare: 0, triggeredRipple: false };
    }

    var closeness = 1.0 - dist / effectiveRadius; // 0..1
    var awayX = dx / dist;
    var awayY = dy / dist;

    // Cursor speed factor: stationary cursor still gently nudges fish aside, moving cursor startles more
    var cursorActiveFactor = (nowMs - this.lastUpdateMs < 750)
      ? (0.78 + Math.min(0.85, this.speed / 620.0))
      : 0.55;

    // Smooth non-linear curve: gentle at outer perimeter, decisive evasion when close
    var threat = Math.pow(closeness, 1.35) * this.sensitivity * cursorActiveFactor * fish.agility;
    threat = Math.min(1.45, threat);

    // Prevent dead-center head-on oscillation by adding natural C-turn lateral banking bias
    var headX = Math.cos(fish.heading);
    var headY = Math.sin(fish.heading);
    var dot = headX * awayX + headY * awayY;

    var steerX = awayX;
    var steerY = awayY;

    if (dot < -0.55) {
      // Cursor is directly in front of the fish: bank gracefully left or right using fish's natural turn bias
      var perpX = -headY * fish.preferredTurnSide;
      var perpY = headX * fish.preferredTurnSide;
      var blend = (-dot - 0.55) / 0.45; // 0..1
      steerX = awayX * (1.0 - 0.65 * blend) + perpX * (0.85 * blend);
      steerY = awayY * (1.0 - 0.65 * blend) + perpY * (0.85 * blend);
      var sLen = Math.hypot(steerX, steerY) || 1;
      steerX /= sLen;
      steerY /= sLen;
    }

    return {
      steerX: steerX * threat,
      steerY: steerY * threat,
      targetScare: Math.min(1.0, threat * 0.92),
      closeness: closeness
    };
  };

  global.MouseInteractionSystem = MouseInteractionSystem;
})(window);
