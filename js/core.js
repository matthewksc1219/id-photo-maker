/* IdPhotoMaker core logic — pure functions, testable in Node and browser.
   No network, no storage of photos. MIT License. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IdPhotoCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.1.0';

  /* Presets. Sizes verified 2026-12-19 against official sources:
     - HKSAR passport / DI: Immigration Department photo requirements
       (print 40x50mm white, chin-to-crown 32-36mm; online JPEG <=5MB,
        camera image at least 1200x1600px — different aspect, separate export)
     - Home Return Permit: CTSHK (print 33x48mm white; digital JPEG
        354x472px, 300dpi, 20-80KB; detection receipt required)
     - International Driving Permit: Transport Department (40x50mm, plain bg)
     - Visa form ID 990A: width 40-45mm, height 50-55mm (per form used)
     General sizes are common studio sizes, NOT Hong Kong official specs. */
  var PRESETS = [
    { id: 'hk-passport-print', group: 'hk', wMm: 40, hMm: 50, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 36, official: true, kind: 'print',
      source: 'https://www.immd.gov.hk/hks/residents/immigration/traveldoc/photorequirements.html' },
    { id: 'hk-passport-online', group: 'hk', wMm: 40, hMm: 50, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 36, official: true, kind: 'digital',
      digital: { wPx: 1200, hPx: 1600, maxKB: 5120, format: 'jpeg' },
      source: 'https://www.immd.gov.hk/hks/residents/immigration/traveldoc/photorequirements.html' },
    { id: 'home-return-print', group: 'hk', wMm: 33, hMm: 48, bg: '#ffffff',
      headMinMm: 28, headMaxMm: 33, official: true, kind: 'print', receipt: true,
      source: 'https://www.ctshk.com/mep/zh/ch-chinapermitemp/' },
    { id: 'home-return-digital', group: 'hk', wMm: 33, hMm: 48, bg: '#ffffff',
      headMinMm: 28, headMaxMm: 33, official: true, kind: 'digital', receipt: true,
      digital: { wPx: 354, hPx: 472, minKB: 20, maxKB: 80, format: 'jpeg', dpi: 300 },
      source: 'https://www.ctshk.com/mep/zh/ch-chinapermitemp/' },
    { id: 'intl-driving', group: 'hk', wMm: 40, hMm: 50, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 36, official: true, kind: 'print',
      source: 'https://www.1823.gov.hk/tc/faq/what-are-the-photographs-requirements-for-the-application-of-the-international-driving-permit' },
    { id: 'hk-visa', group: 'hk', wMm: 40, hMm: 50, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 36, official: true, kind: 'print', rangeNote: true,
      source: 'https://www.immd.gov.hk/hks/services/visas.html' },
    { id: 'general-38x51', group: 'general', wMm: 38, hMm: 51, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 38, official: false, kind: 'print' },
    { id: 'general-25x35', group: 'general', wMm: 25, hMm: 35, bg: '#ffffff',
      headMinMm: 22, headMaxMm: 27, official: false, kind: 'print' },
    { id: 'general-33x48', group: 'general', wMm: 33, hMm: 48, bg: '#ffffff',
      headMinMm: 28, headMaxMm: 33, official: false, kind: 'print' },
    { id: 'general-35x49', group: 'general', wMm: 35, hMm: 49, bg: '#ffffff',
      headMinMm: 29, headMaxMm: 34, official: false, kind: 'print' },
    { id: 'general-35x45', group: 'general', wMm: 35, hMm: 45, bg: '#ffffff',
      headMinMm: 32, headMaxMm: 36, official: false, kind: 'print' }
  ];

  var PAPERS = [
    { id: '4r', wMm: 101.6, hMm: 152.4 },
    { id: '3r', wMm: 88.9, hMm: 127 },
    { id: '5r', wMm: 127, hMm: 177.8 },
    { id: 'a4', wMm: 210, hMm: 297 }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function paperById(id) {
    for (var i = 0; i < PAPERS.length; i++) if (PAPERS[i].id === id) return PAPERS[i];
    return null;
  }

  function mmToPx(mm, dpi) { return Math.round(mm / 25.4 * dpi); }
  function pxToMm(px, dpi) { return px / dpi * 25.4; }

  /* Export pixel size for a preset at a DPI. Digital presets use their
     fixed official pixel size instead of the mm size. */
  function exportPx(preset, dpi) {
    dpi = dpi || 300;
    if (preset.digital) return { w: preset.digital.wPx, h: preset.digital.hPx };
    return { w: mmToPx(preset.wMm, dpi), h: mmToPx(preset.hMm, dpi) };
  }

  /* Crop-frame aspect (w/h). Digital presets crop to their pixel aspect,
     which may differ from the print aspect (e.g. passport 3:4 vs 4:5). */
  function cropAspect(preset) {
    if (preset.digital) return preset.digital.wPx / preset.digital.hPx;
    return preset.wMm / preset.hMm;
  }

  /* Head height in mm from guide positions (fractions of frame height). */
  function headHeightMm(preset, crownFrac, chinFrac) {
    var frameMm = preset.digital
      ? preset.hMm * (cropAspect(preset) / (preset.wMm / preset.hMm)) /* scale note */
      : preset.hMm;
    /* For digital presets the frame represents a taller crop of the same
       print height reference; report against print height proportionally. */
    if (preset.digital) frameMm = preset.hMm / ((preset.digital.hPx / preset.digital.wPx) / (preset.hMm / preset.wMm));
    return Math.abs(chinFrac - crownFrac) * frameMm;
  }

  /* Print-sheet layout: how many photos fit, trying both orientations.
     Returns positions in mm from paper top-left. */
  function layoutSheet(paper, photoWmm, photoHmm, marginMm, gapMm) {
    marginMm = marginMm == null ? 5 : marginMm;
    gapMm = gapMm == null ? 3 : gapMm;
    function attempt(pw, ph, rotated) {
      var availW = paper.wMm - marginMm * 2;
      var availH = paper.hMm - marginMm * 2;
      var cols = Math.floor((availW + gapMm) / (pw + gapMm));
      var rows = Math.floor((availH + gapMm) / (ph + gapMm));
      if (cols < 1 || rows < 1) return null;
      var usedW = cols * pw + (cols - 1) * gapMm;
      var usedH = rows * ph + (rows - 1) * gapMm;
      var x0 = (paper.wMm - usedW) / 2, y0 = (paper.hMm - usedH) / 2;
      var pos = [];
      for (var r = 0; r < rows; r++)
        for (var c = 0; c < cols; c++)
          pos.push({ x: x0 + c * (pw + gapMm), y: y0 + r * (ph + gapMm), w: pw, h: ph });
      return { cols: cols, rows: rows, count: cols * rows, rotated: !!rotated, positions: pos };
    }
    var a = attempt(photoWmm, photoHmm, false);
    var b = attempt(photoHmm, photoWmm, true);
    if (a && b) return b.count > a.count ? b : a;
    return a || b;
  }

  /* Flood-fill background mask from image borders.
     data: Uint8ClampedArray RGBA. Returns Uint8ClampedArray alpha (255=keep person).
     Suitable for plain backgrounds; complex backgrounds / fine hair are limited. */
  function floodFillMask(data, w, h, tolerance) {
    tolerance = tolerance == null ? 32 : tolerance;
    var n = w * h;
    var bg = new Uint8Array(n);       // 1 = background
    var seen = new Uint8Array(n);
    /* Reference colour: average of four corners (5x5 patches). */
    var ref = [0, 0, 0], cnt = 0;
    var corners = [[0, 0], [w - 5, 0], [0, h - 5], [w - 5, h - 5]];
    corners.forEach(function (c) {
      for (var y = Math.max(0, c[1]); y < Math.min(h, c[1] + 5); y++)
        for (var x = Math.max(0, c[0]); x < Math.min(w, c[0] + 5); x++) {
          var i = (y * w + x) * 4;
          ref[0] += data[i]; ref[1] += data[i + 1]; ref[2] += data[i + 2]; cnt++;
        }
    });
    ref = ref.map(function (v) { return v / cnt; });
    var tol2 = tolerance * tolerance * 3;
    function isBgColor(idx) {
      var i = idx * 4;
      var dr = data[i] - ref[0], dg = data[i + 1] - ref[1], db = data[i + 2] - ref[2];
      return dr * dr + dg * dg + db * db <= tol2;
    }
    var stack = [];
    function push(idx) { if (!seen[idx]) { seen[idx] = 1; stack.push(idx); } }
    for (var x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (var y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      var idx = stack.pop();
      if (!isBgColor(idx)) continue;
      bg[idx] = 1;
      var cx = idx % w, cy = (idx / w) | 0;
      if (cx > 0) push(idx - 1);
      if (cx < w - 1) push(idx + 1);
      if (cy > 0) push(idx - w);
      if (cy < h - 1) push(idx + w);
    }
    var alpha = new Uint8ClampedArray(n);
    for (var i = 0; i < n; i++) alpha[i] = bg[i] ? 0 : 255;
    return alpha;
  }

  /* Simple box blur on an alpha mask for feathered edges. */
  function featherMask(alpha, w, h, radius) {
    radius = radius == null ? 1 : radius;
    if (radius < 1) return alpha;
    var out = new Uint8ClampedArray(alpha.length);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var sum = 0, c = 0;
        for (var dy = -radius; dy <= radius; dy++)
          for (var dx = -radius; dx <= radius; dx++) {
            var xx = x + dx, yy = y + dy;
            if (xx >= 0 && xx < w && yy >= 0 && yy < h) { sum += alpha[yy * w + xx]; c++; }
          }
        out[y * w + x] = sum / c;
      }
    }
    return out;
  }

  /* Background whiteness: mean of border pixels, 0-255 per channel avg. */
  function borderWhiteness(data, w, h) {
    var sum = 0, c = 0;
    function add(x, y) { var i = (y * w + x) * 4; sum += (data[i] + data[i + 1] + data[i + 2]) / 3; c++; }
    for (var x = 0; x < w; x += 2) { add(x, 0); add(x, h - 1); }
    for (var y = 0; y < h; y += 2) { add(0, y); add(w - 1, y); }
    return c ? sum / c : 0;
  }

  /* Patch JFIF APP0 density so print software reads the intended DPI.
     Input/output: Uint8Array of JPEG bytes. Returns new array (or original
     if not a JFIF JPEG). */
  function setJpegDpi(bytes, dpi) {
    if (bytes.length < 20 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return bytes;
    /* Find APP0 JFIF segment right after SOI. */
    if (bytes[2] !== 0xFF || bytes[3] !== 0xE0) return bytes;
    var out = new Uint8Array(bytes);
    /* APP0: FF E0 len(2) "JFIF\0" ver(2) units(1) Xdensity(2) Ydensity(2) */
    var base = 4; /* length field start */
    if (String.fromCharCode(out[base + 2], out[base + 3], out[base + 4], out[base + 5]) !== 'JFIF') return bytes;
    out[base + 9] = 1; /* units = dots per inch */
    out[base + 10] = (dpi >> 8) & 0xFF; out[base + 11] = dpi & 0xFF;
    out[base + 12] = (dpi >> 8) & 0xFF; out[base + 13] = dpi & 0xFF;
    return out;
  }

  /* Pad a JPEG to at least minBytes with a COM segment (valid JPEG,
     decoders ignore it). Used for the 20-80KB digital range floor. */
  function padJpegToMin(bytes, minBytes) {
    if (bytes.length >= minBytes) return bytes;
    if (bytes.length < 2 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return bytes;
    var need = minBytes - bytes.length;
    /* COM segment: FF FE len(2, includes len bytes) payload. Max len 65535. */
    var segments = [];
    while (need > 0) {
      var segTotal = Math.min(need, 65537);
      if (segTotal < 4) segTotal = 4;
      var payload = segTotal - 4;
      var seg = new Uint8Array(segTotal);
      seg[0] = 0xFF; seg[1] = 0xFE;
      var len = payload + 2;
      seg[2] = (len >> 8) & 0xFF; seg[3] = len & 0xFF;
      for (var i = 0; i < payload; i++) seg[4 + i] = 0x20;
      segments.push(seg);
      need -= segTotal;
    }
    var total = bytes.length + segments.reduce(function (s, a) { return s + a.length; }, 0);
    var out = new Uint8Array(total);
    out.set(bytes.subarray(0, 2), 0);
    var off = 2;
    segments.forEach(function (s) { out.set(s, off); off += s.length; });
    out.set(bytes.subarray(2), off);
    return out;
  }

  /* Binary-search JPEG quality using a size estimator sizeAt(quality)->bytes.
     Returns quality in [lo,hi] aiming inside [minBytes,maxBytes]. */
  function searchQuality(sizeAt, minBytes, maxBytes) {
    var lo = 0.3, hi = 0.98, best = hi;
    if (sizeAt(hi) <= maxBytes) return hi;
    for (var i = 0; i < 24; i++) {
      var mid = (lo + hi) / 2;
      if (sizeAt(mid) <= maxBytes) { best = mid; lo = mid; } else hi = mid;
    }
    return best;
  }

  /* Spec check. input: {preset, outW, outH, fileBytes, format, whiteness,
     headMm, sourceCropW} -> [{key, status: 'ok'|'warn'|'fail', detail}] */
  function checkSpec(input) {
    var p = input.preset, items = [];
    var exp = exportPx(p, input.dpi || 300);
    items.push({ key: 'checkSize', status: (input.outW === exp.w && input.outH === exp.h) ? 'ok' : 'fail',
      detail: input.outW + '×' + input.outH + 'px' });
    var aspect = input.outW / input.outH, want = cropAspect(p);
    items.push({ key: 'checkAspect', status: Math.abs(aspect - want) < 0.01 ? 'ok' : 'fail',
      detail: aspect.toFixed(3) });
    if (p.digital) {
      var kb = input.fileBytes / 1024;
      var okSize = kb <= p.digital.maxKB && (!p.digital.minKB || kb >= p.digital.minKB);
      items.push({ key: 'checkFileSize', status: okSize ? 'ok' : 'fail',
        detail: kb.toFixed(0) + 'KB' });
      items.push({ key: 'checkFormat', status: input.format === 'jpeg' ? 'ok' : 'fail',
        detail: String(input.format || '').toUpperCase() });
    }
    if (input.whiteness != null && p.bg === '#ffffff') {
      items.push({ key: 'checkBgWhite',
        status: input.whiteness >= 245 ? 'ok' : (input.whiteness >= 225 ? 'warn' : 'fail'),
        detail: Math.round(input.whiteness) + '/255' });
    }
    if (input.headMm != null) {
      var okHead = input.headMm >= p.headMinMm && input.headMm <= p.headMaxMm;
      items.push({ key: 'checkHead', status: okHead ? 'ok' : 'warn',
        detail: input.headMm.toFixed(1) + 'mm (' + p.headMinMm + '–' + p.headMaxMm + ')' });
    }
    if (input.sourceCropW != null) {
      items.push({ key: 'checkResolution',
        status: input.sourceCropW >= exp.w ? 'ok' : (input.sourceCropW >= exp.w * 0.6 ? 'warn' : 'fail'),
        detail: Math.round(input.sourceCropW) + 'px' });
    }
    return items;
  }

  /* Minimal PDF with one full-page JPEG (DCTDecode), exact physical size. */
  function buildPdf(jpegBytes, imgW, imgH, pageWmm, pageHmm) {
    var ptW = pageWmm * 72 / 25.4, ptH = pageHmm * 72 / 25.4;
    var enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    function bytes(str) {
      if (enc) return enc.encode(str);
      var a = new Uint8Array(str.length);
      for (var i = 0; i < str.length; i++) a[i] = str.charCodeAt(i) & 0xFF;
      return a;
    }
    var chunks = [], offsets = [], len = 0;
    function add(b) { chunks.push(b); len += b.length; }
    function addStr(s) { add(bytes(s)); }
    addStr('%PDF-1.4\n');
    function obj(n, body) { offsets[n] = len; addStr(n + ' 0 obj\n'); body(); addStr('\nendobj\n'); }
    obj(1, function () { addStr('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { addStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); });
    obj(3, function () {
      addStr('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + ptW.toFixed(2) + ' ' + ptH.toFixed(2) +
        '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
    });
    obj(4, function () {
      addStr('<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpegBytes.length + ' >>\nstream\n');
      add(jpegBytes);
      addStr('\nendstream');
    });
    var content = 'q ' + ptW.toFixed(2) + ' 0 0 ' + ptH.toFixed(2) + ' 0 0 cm /Im0 Do Q';
    obj(5, function () { addStr('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'); });
    var xrefPos = len;
    addStr('xref\n0 6\n0000000000 65535 f \n');
    for (var i = 1; i <= 5; i++) {
      var o = String(offsets[i]);
      while (o.length < 10) o = '0' + o;
      addStr(o + ' 00000 n \n');
    }
    addStr('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');
    var out = new Uint8Array(len), off = 0;
    chunks.forEach(function (c) { out.set(c, off); off += c.length; });
    return out;
  }

  /* Ad monetisation architecture (demo slots only in v1.1.0).
     No publisher id, no third-party ad script, no tracking is loaded.
     Real ads (e.g. AdSense) may only be connected after the owner
     applies, passes review and approves each placement. */
  var ADS_CONFIG = { enabled: true, publisherId: '', demoOnly: true };

  /* Ads show only in the free tier and never in accessibility modes:
     large/extra-large font (elderly), high contrast or reduced motion
     (SEN low-stimulation / focus) all hide every slot. */
  function shouldShowAds(settings, config) {
    var c = config || ADS_CONFIG, s = settings || {};
    if (!c.enabled) return false;
    if (s.paid || s.adClosed) return false;
    if (s.font && s.font !== 'normal') return false;
    if (s.contrast || s.motion) return false;
    return true;
  }

  return {
    VERSION: VERSION, ADS_CONFIG: ADS_CONFIG, shouldShowAds: shouldShowAds, PRESETS: PRESETS, PAPERS: PAPERS,
    presetById: presetById, paperById: paperById,
    mmToPx: mmToPx, pxToMm: pxToMm, exportPx: exportPx, cropAspect: cropAspect,
    headHeightMm: headHeightMm, layoutSheet: layoutSheet,
    floodFillMask: floodFillMask, featherMask: featherMask,
    borderWhiteness: borderWhiteness, setJpegDpi: setJpegDpi,
    padJpegToMin: padJpegToMin, searchQuality: searchQuality,
    checkSpec: checkSpec, buildPdf: buildPdf
  };
});
