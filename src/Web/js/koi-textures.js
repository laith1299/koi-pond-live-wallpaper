// Procedural high-resolution 2048x2048 Koi Texture Atlas generator
// Produces 16 unique top-down Nishikigoi skins across 8 authentic varieties,
// plus UV-mapped translucent radiating-ray pectoral, pelvic, and dorsal fin sprites.

(function (global) {
  'use strict';

  function mulberry32(seed) {
    var t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      var r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(ix, iy, seed) {
    var h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }

  function valueNoise2D(x, y, seed) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy, seed);
    var b = hash2(ix + 1, iy, seed);
    var c = hash2(ix, iy + 1, seed);
    var d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function fbm2D(x, y, seed, octaves) {
    var val = 0;
    var amp = 0.5;
    var freq = 1.0;
    var norm = 0;
    for (var i = 0; i < octaves; i++) {
      val += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return val / norm;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function smoothstep(e0, e1, x) {
    var t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function mixRgb(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];
  }

  // Authentic Nishikigoi width envelope (u: 0 = snout, 1 = tail tip)
  // Body occupies u = 0.0 .. 0.80, forked veil caudal tail occupies u = 0.80 .. 1.0
  function getBodyHalfWidth(u) {
    if (u <= 0.80) {
      var b = u / 0.80;
      if (b < 0.24) {
        // Rounded blunt Koi snout tapering smoothly to shoulders
        var k = b / 0.24;
        return 0.16 + 0.84 * Math.pow(Math.sin(k * Math.PI * 0.5), 0.72);
      }
      // Muscular taper from shoulders to caudal peduncle
      var t = (b - 0.24) / 0.76;
      return (0.16 + 0.84 * Math.cos(t * Math.PI * 0.44)) * (1.0 - 0.62 * Math.pow(t, 1.45));
    }
    // Caudal fin flare
    var tailT = (u - 0.80) / 0.20;
    return 0.17 + 0.58 * Math.pow(tailT, 0.75);
  }

  var VARIETIES = [
    { name: 'Kohaku',      type: 'kohaku' },
    { name: 'TaishoSanke', type: 'sanke' },
    { name: 'Showa',       type: 'showa' },
    { name: 'Yamabuki',    type: 'yamabuki' },
    { name: 'KiUtsuri',    type: 'kiutsuri' },
    { name: 'Soragoi',     type: 'soragoi' },
    { name: 'Benigoi',     type: 'benigoi' },
    { name: 'Karasugoi',   type: 'karasugoi' }
  ];

  // Renders one 512x256 top-down Koi skin slot onto the 2048x2048 atlas
  function paintKoiSlot(ctx, ox, oy, slotW, slotH, variety, seed) {
    var img = ctx.createImageData(slotW, slotH);
    var data = img.data;

    var white = [244, 241, 234];
    var warmCream = [235, 224, 200];
    var vermilion = [234, 72, 16];
    var deepRed = [196, 36, 12];
    var sumiBlack = [22, 24, 28];
    var yamabukiGold = [238, 212, 82];
    var yamabukiBright = [250, 235, 134];
    var kiAmber = [242, 162, 14];
    var soraGrey = [142, 140, 134];
    var soraDark = [46, 44, 42];
    var karasuDark = [30, 25, 22];
    var karasuBronze = [96, 62, 34];

    for (var py = 0; py < slotH; py++) {
      var v = (py + 0.5) / slotH; // 0 .. 1 across width, 0.5 is dorsal spine
      var dCenter = (v - 0.5) * 2.0; // -1 .. +1
      var absD = Math.abs(dCenter);

      for (var px = 0; px < slotW; px++) {
        var u = (px + 0.5) / slotW; // 0 = snout, 1 = tail tip
        var idx = (py * slotW + px) * 4;

        // Organic noise coordinates warped gently along the spine
        var nx = u * 5.2;
        var ny = (v - 0.5) * 3.1;
        var warp = fbm2D(nx * 0.9, ny * 0.9, seed + 11, 3) * 0.55;
        var nPrimary = fbm2D(nx + warp, ny - warp * 0.6, seed + 37, 4);
        var nSecondary = fbm2D(nx * 1.45 - warp, ny * 1.35 + warp, seed + 109, 4);
        var nFine = fbm2D(nx * 3.8, ny * 3.8, seed + 223, 2);

        // Caudal tail fin (u > 0.79)
        if (u > 0.79) {
          var tU = (u - 0.79) / 0.21;
          // Deeply forked caudal profile (absD 0..1 already normalized to mesh half-width)
          var forkNotch = 0.36 * Math.pow(tU, 1.15);
          var normalizedY = absD;
          // Fade beyond outer margin and inside center fork V-notch
          var outerMask = 1.0 - smoothstep(0.86, 1.0, normalizedY);
          var notchMask = smoothstep(forkNotch - 0.11, forkNotch + 0.14, absD);
          var tipFeather = 1.0 - smoothstep(0.80, 1.0, tU + 0.06 * Math.sin(absD * 22.0));
          var alphaTail = outerMask * (0.28 + 0.72 * notchMask) * tipFeather;

          // Radiating bony fin rays
          var rayAngle = dCenter / (0.22 + tU * 0.55);
          var rayWave = 0.5 + 0.5 * Math.sin(rayAngle * 46.0 + nFine * 1.4);
          var rayStrength = Math.pow(rayWave, 2.2);

          var tailCol = warmCream;
          if (variety.type === 'benigoi') tailCol = mixRgb(vermilion, warmCream, 0.45 + 0.35 * tU);
          else if (variety.type === 'yamabuki') tailCol = mixRgb(yamabukiGold, yamabukiBright, 0.35 + 0.3 * tU);
          else if (variety.type === 'kiutsuri') tailCol = mixRgb(kiAmber, sumiBlack, smoothstep(0.56, 0.62, nSecondary) * 0.7);
          else if (variety.type === 'soragoi') tailCol = mixRgb(soraGrey, [202, 199, 192], 0.45 * tU);
          else if (variety.type === 'karasugoi') tailCol = mixRgb(karasuBronze, [186, 138, 76], 0.55 * tU);
          else if (variety.type === 'showa') tailCol = mixRgb(white, sumiBlack, smoothstep(0.54, 0.60, nSecondary) * 0.5);

          // Darken fin rays slightly for organic membrane contrast
          var finShade = 0.84 + 0.16 * rayStrength;
          var aVal = clamp01(alphaTail * (0.48 + 0.44 * rayStrength) * (1.0 - 0.28 * tU));

          data[idx] = Math.round(tailCol[0] * finShade);
          data[idx + 1] = Math.round(tailCol[1] * finShade);
          data[idx + 2] = Math.round(tailCol[2] * finShade);
          data[idx + 3] = Math.round(aVal * 255);
          continue;
        }

        // Body pigmentation (u <= 0.79)
        var col = white;
        var hasGinrin = false;

        if (variety.type === 'kohaku') {
          var hiBias = nPrimary + 0.08 * Math.sin(u * 9.0) - 0.14 * absD;
          var hiMask = smoothstep(0.49, 0.53, hiBias);
          var hiTint = mixRgb(vermilion, deepRed, smoothstep(0.50, 0.78, hiBias) * 0.45);
          col = mixRgb(white, hiTint, hiMask);
        } else if (variety.type === 'sanke') {
          var hiM = smoothstep(0.51, 0.55, nPrimary - 0.10 * absD);
          var sumiM = smoothstep(0.65, 0.69, nSecondary - 0.06 * absD) * smoothstep(0.16, 0.24, u);
          col = mixRgb(white, mixRgb(vermilion, deepRed, 0.25), hiM);
          col = mixRgb(col, sumiBlack, sumiM);
        } else if (variety.type === 'showa') {
          var whiteBand = smoothstep(0.55, 0.60, nPrimary);
          var redBand = smoothstep(0.50, 0.55, nSecondary);
          col = sumiBlack;
          col = mixRgb(col, white, whiteBand);
          col = mixRgb(col, vermilion, redBand * (1.0 - whiteBand * 0.65));
        } else if (variety.type === 'yamabuki') {
          var dorsalGold = mixRgb(yamabukiGold, yamabukiBright, 0.35 * (1.0 - absD) + 0.25 * nFine);
          col = dorsalGold;
          hasGinrin = true;
        } else if (variety.type === 'kiutsuri') {
          var blackPatch = smoothstep(0.52, 0.56, nPrimary + 0.06 * Math.cos(u * 11.0));
          var amberTone = mixRgb(kiAmber, [252, 198, 42], 0.35 * (1.0 - absD));
          col = mixRgb(amberTone, sumiBlack, blackPatch);
        } else if (variety.type === 'soragoi') {
          var silverBase = mixRgb(soraGrey, [198, 196, 190], 0.42 * absD + 0.15 * nFine);
          // Characteristic dark dorsal zipper spine row like Ref Image 1 bottom center
          var spineZip = 1.0 - smoothstep(0.05, 0.22, absD);
          var headDark = (1.0 - smoothstep(0.08, 0.25, u)) * 0.45;
          col = mixRgb(silverBase, soraDark, clamp01(spineZip * 0.68 + headDark));
          hasGinrin = true;
        } else if (variety.type === 'benigoi') {
          col = mixRgb(vermilion, deepRed, 0.35 * (1.0 - absD) + 0.18 * nFine);
          hasGinrin = (seed % 2 === 0);
        } else if (variety.type === 'karasugoi') {
          col = mixRgb(karasuDark, karasuBronze, 0.32 * absD + 0.22 * nSecondary);
        }

        // Subtle cylindrical dorsal darkening & warm belly edge
        var flankAO = 1.0 - 0.16 * Math.pow(absD, 2.2);
        col = [col[0] * flankAO, col[1] * flankAO, col[2] * flankAO];

        // Imbricated scale lattice on trunk (0.20 <= u <= 0.78)
        if (u >= 0.19 && u <= 0.785) {
          var scaleFade = smoothstep(0.19, 0.25, u) * (1.0 - smoothstep(0.75, 0.79, u));
          var su = u * 48.0;
          var sv = dCenter * 11.5;
          var row = Math.floor(sv);
          var suOffset = su + ((row & 1) ? 0.5 : 0.0);
          var fu = suOffset - Math.floor(suOffset);
          var fv = sv - row;
          var distScale = Math.hypot((fu - 0.5) * 1.15, fv - 0.5);
          // Crescent scale rim shadow + subtle iridescent center highlight
          var rim = smoothstep(0.38, 0.56, distScale);
          var centerShine = 1.0 - smoothstep(0.0, 0.34, distScale);
          var scaleDarken = 1.0 - rim * 0.15 * scaleFade;
          col = [col[0] * scaleDarken, col[1] * scaleDarken, col[2] * scaleDarken];

          // Dorsal scale contrast for metallic / soragoi / yamabuki varieties
          if (hasGinrin && absD < 0.72) {
            var glitter = Math.pow(centerShine, 2.0) * (0.45 + 0.55 * nFine) * scaleFade;
            col = [
              Math.min(255, col[0] + 34 * glitter),
              Math.min(255, col[1] + 32 * glitter),
              Math.min(255, col[2] + 24 * glitter)
            ];
          } else {
            var sheen = centerShine * 9.0 * scaleFade;
            col = [
              Math.min(255, col[0] + sheen),
              Math.min(255, col[1] + sheen),
              Math.min(255, col[2] + sheen)
            ];
          }
        }

        // Smooth head cap & subtle gill operculum crease near u = 0.185
        if (u < 0.21) {
          var gillLine = Math.exp(-Math.pow((u - (0.182 - 0.03 * absD)) / 0.008, 2.0));
          var gillWeight = smoothstep(0.22, 0.85, absD) * gillLine * 0.32;
          col = mixRgb(col, [18, 20, 24], gillWeight);
        }

        // Lateral dark glossy eyes near snout (u ~ 0.078, |dCenter| ~ 0.62)
        var eyeDist = Math.hypot((u - 0.078) * 3.1, (absD - 0.62) * 0.95);
        if (eyeDist < 0.12) {
          var eyeMask = 1.0 - smoothstep(0.065, 0.12, eyeDist);
          var eyeColor = [14, 15, 18];
          var corneaGlint = 1.0 - smoothstep(0.0, 0.04, Math.hypot((u - 0.072) * 3.1, (absD - 0.635) * 0.95));
          eyeColor = mixRgb(eyeColor, [220, 235, 240], corneaGlint * 0.75);
          col = mixRgb(col, eyeColor, eyeMask);
        }

        // Subtle upper-lip barbels & warm snout lip shading
        if (u < 0.045) {
          var lipTone = (1.0 - smoothstep(0.0, 0.032, u)) * 0.14;
          col = mixRgb(col, warmCream, lipTone);
        }

        // Smooth anti-aliased silhouette edge mask for snout & flanks
        var edgeAlpha = (1.0 - smoothstep(0.91, 1.0, absD)) * smoothstep(0.0, 0.022, u + 0.018 * (1.0 - absD * absD));
        if (u < 0.035 && absD > 0.34 && absD < 0.52) {
          var barbelMask = 1.0 - smoothstep(0.0, 0.018, Math.abs(u - (0.014 + (absD - 0.34) * 0.07)));
          edgeAlpha = Math.max(edgeAlpha, barbelMask * 0.72);
        }

        data[idx] = Math.round(clamp01(col[0] / 255) * 255);
        data[idx + 1] = Math.round(clamp01(col[1] / 255) * 255);
        data[idx + 2] = Math.round(clamp01(col[2] / 255) * 255);
        data[idx + 3] = Math.round(clamp01(edgeAlpha) * 255);
      }
    }

    ctx.putImageData(img, ox, oy);
  }

  // Paints translucent radiating-ray fin sprite into an atlas cell
  function paintFinSlot(ctx, ox, oy, w, h, tintRgb, seed) {
    var img = ctx.createImageData(w, h);
    var data = img.data;
    for (var py = 0; py < h; py++) {
      var v = (py + 0.5) / h; // 0 = base attached to body, 1 = outer fin margin
      for (var px = 0; px < w; px++) {
        var u = (px + 0.5) / w; // 0 = leading edge, 1 = trailing edge
        var idx = (py * w + px) * 4;

        // Fan shape: narrow root near body (v=0, u=0.15..0.45), rounded broad sweep outward
        var rootCenter = 0.25 + 0.34 * Math.pow(v, 0.78);
        var halfFan = 0.14 + 0.33 * Math.sin(Math.pow(v, 0.65) * Math.PI * 0.78);
        var distEdge = Math.abs(u - rootCenter) / halfFan;

        var shapeMask = (1.0 - smoothstep(0.76, 1.0, distEdge)) *
                        smoothstep(0.0, 0.08, v) *
                        (1.0 - smoothstep(0.78, 1.0, v + 0.07 * Math.pow(distEdge, 2.0)));

        // Radiating delicate cartilage rays
        var rayCoord = ((u - rootCenter) / Math.max(0.12, halfFan)) * 22.0;
        var rayVal = Math.pow(0.5 + 0.5 * Math.cos(rayCoord * Math.PI), 1.8);
        var n = fbm2D(u * 5.0, v * 5.0, seed, 2);

        var memAlpha = shapeMask * (0.26 + 0.42 * rayVal) * (1.0 - 0.32 * v);
        // Stronger bone glow near fin root + leading edge
        var leadingBonus = Math.exp(-Math.pow((u - (rootCenter - halfFan * 0.68)) / 0.18, 2.0)) * 0.22 * shapeMask;
        var a = clamp01(memAlpha + leadingBonus);

        var shade = 0.80 + 0.20 * rayVal + 0.06 * n;
        data[idx] = Math.round(clamp01((tintRgb[0] * shade) / 255) * 255);
        data[idx + 1] = Math.round(clamp01((tintRgb[1] * shade) / 255) * 255);
        data[idx + 2] = Math.round(clamp01((tintRgb[2] * shade) / 255) * 255);
        data[idx + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, ox, oy);
  }

  function buildKoiAtlas() {
    var atlasSize = 2048;
    var canvas = document.createElement('canvas');
    canvas.width = atlasSize;
    canvas.height = atlasSize;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, atlasSize, atlasSize);

    // 4 columns x 4 rows of 512x256 body skins occupy top 2048x1024 (y: 0..1024)
    // Wait: 4 cols * 512 = 2048 width; 4 rows * 256 = 1024 height!
    // Remaining bottom half (y: 1024..2048) holds 16 fin variants (256x256 each) + dorsal ribbons!
    var skins = [];
    var finTints = {
      kohaku: [248, 245, 236],
      sanke: [244, 240, 232],
      showa: [224, 222, 218],
      yamabuki: [248, 228, 126],
      kiutsuri: [244, 186, 68],
      soragoi: [204, 202, 196],
      benigoi: [246, 152, 92],
      karasugoi: [164, 120, 74]
    };

    for (var i = 0; i < 16; i++) {
      var variety = VARIETIES[i % VARIETIES.length];
      var col = i % 4;
      var row = Math.floor(i / 4);
      var ox = col * 512;
      var oy = row * 256;
      var seed = 1000 + i * 7919;

      paintKoiSlot(ctx, ox, oy, 512, 256, variety, seed);

      // Corresponding fin cell in rows y=1024..2048 (8 cols x 4 rows of 256x256)
      var finCol = i % 8;
      var finRow = Math.floor(i / 8);
      var fox = finCol * 256;
      var foy = 1024 + finRow * 256;
      paintFinSlot(ctx, fox, foy, 256, 256, finTints[variety.type], seed + 55);

      skins.push({
        id: i,
        variety: variety.name,
        type: variety.type,
        bodyUV: [ox / atlasSize, oy / atlasSize, 512 / atlasSize, 256 / atlasSize],
        finUV: [fox / atlasSize, foy / atlasSize, 256 / atlasSize, 256 / atlasSize]
      });
    }

    return {
      canvas: canvas,
      skins: skins,
      getHalfWidth: getBodyHalfWidth
    };
  }

  global.KoiTextures = {
    buildAtlas: buildKoiAtlas,
    getBodyHalfWidth: getBodyHalfWidth
  };
})(window);
