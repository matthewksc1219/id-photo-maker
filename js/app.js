/* IdPhotoMaker app — all photo processing is local (Canvas). No uploads,
   no photo storage. Only display settings (incl. demo ad / paid switches)
   persist in localStorage. No ad network or tracking is loaded. MIT. */
(function () {
  'use strict';
  var Core = window.IdPhotoCore, I18n = window.IdPhotoI18n;
  var $ = function (id) { return document.getElementById(id); };

  var settings = { lang: 'zh-Hant', mode: 'simple', font: 'normal', contrast: false, motion: false, paid: false, adClosed: false };
  try {
    var saved = JSON.parse(localStorage.getItem('idphoto-settings') || '{}');
    Object.keys(settings).forEach(function (k) { if (saved[k] != null) settings[k] = saved[k]; });
  } catch (e) { /* private mode */ }
  function saveSettings() {
    try { localStorage.setItem('idphoto-settings', JSON.stringify(settings)); } catch (e) {}
  }
  function t(key) {
    var table = I18n.STRINGS[settings.lang] || I18n.STRINGS['zh-Hant'];
    return table[key] || I18n.STRINGS['zh-Hant'][key] || key;
  }

  var state = {
    preset: Core.presetById('hk-passport-print'),
    custom: null,
    img: null, imgName: '',
    zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, flip: 1,
    crown: 0.10, chin: 0.78,
    bgMode: 'original', bgColor: '#ffffff', maskReady: false,
    brush: 'off', step: 1, dpi: 300, margin: 5, gap: 3,
    estBytes: null
  };
  var COUNTERPART = {
    'hk-passport-print': 'hk-passport-online', 'hk-passport-online': 'hk-passport-print',
    'home-return-print': 'home-return-digital', 'home-return-digital': 'home-return-print'
  };
  var FRAME_W = 480;
  function frameH() { return Math.round(FRAME_W / Core.cropAspect(state.preset)); }

  var editor = $('editor'), ectx = editor.getContext('2d');
  var maskCanvas = document.createElement('canvas');

  /* ---------- rendering ---------- */
  function baseScale(fw, fh) {
    return Math.max(fw / state.img.naturalWidth, fh / state.img.naturalHeight);
  }
  function drawPhoto(ctx, fw, fh, withMask) {
    var k = fw / FRAME_W;
    ctx.save();
    ctx.filter = 'brightness(' + $('brightRange').value + '%) contrast(' +
      $('contrastRange').value + '%) saturate(' + $('satRange').value + '%)';
    ctx.translate(fw / 2 + state.offsetX * k, fh / 2 + state.offsetY * k);
    ctx.rotate(state.rotation * Math.PI / 180);
    ctx.scale(state.flip, 1);
    var s = baseScale(FRAME_W, frameH()) * state.zoom * k;
    var dw = state.img.naturalWidth * s, dh = state.img.naturalHeight * s;
    ctx.drawImage(state.img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    if (withMask && state.maskReady) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(maskCanvas, 0, 0, fw, fh);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  function renderTo(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    if (!state.img) { ctx.fillStyle = '#e9efec'; ctx.fillRect(0, 0, w, h); return c; }
    if (state.bgMode === 'replace' && state.maskReady) {
      ctx.fillStyle = state.bgColor; ctx.fillRect(0, 0, w, h);
      var off = document.createElement('canvas'); off.width = w; off.height = h;
      drawPhoto(off.getContext('2d'), w, h, true);
      ctx.drawImage(off, 0, 0);
    } else {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
      drawPhoto(ctx, w, h, false);
    }
    return c;
  }
  function renderPreview() {
    var fh = frameH();
    if (editor.width !== FRAME_W || editor.height !== fh) { editor.width = FRAME_W; editor.height = fh; }
    var c = renderTo(FRAME_W, fh);
    ectx.clearRect(0, 0, FRAME_W, fh);
    ectx.drawImage(c, 0, 0);
    positionGuides();
    updateHead();
    updateSheetCount();
    scheduleChecks();
  }
  function positionGuides() {
    $('guideCrown').style.top = (state.crown * 100) + '%';
    $('guideChin').style.top = (state.chin * 100) + '%';
    $('guideEye').style.top = ((state.crown + (state.chin - state.crown) * 0.45) * 100) + '%';
  }
  function headMm() { return Core.headHeightMm(state.preset, state.crown, state.chin); }
  function updateHead() {
    var mm = headMm(), p = state.preset;
    $('headMm').textContent = mm.toFixed(1);
    var ok = mm >= p.headMinMm && mm <= p.headMaxMm;
    var pill = $('headStatus');
    pill.textContent = ok ? t('headOk') : t('headOut');
    pill.className = 'pill' + (ok ? '' : ' bad');
  }

  /* ---------- background ---------- */
  function computeMask() {
    if (!state.img) return;
    var fh = frameH();
    var c = document.createElement('canvas'); c.width = FRAME_W; c.height = fh;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, FRAME_W, fh);
    drawPhoto(ctx, FRAME_W, fh, false);
    var data = ctx.getImageData(0, 0, FRAME_W, fh);
    var alpha = Core.floodFillMask(data.data, FRAME_W, fh, Number($('tolRange').value));
    alpha = Core.featherMask(alpha, FRAME_W, fh, Number($('featherRange').value));
    maskCanvas.width = FRAME_W; maskCanvas.height = fh;
    var mctx = maskCanvas.getContext('2d');
    var mdata = mctx.createImageData(FRAME_W, fh);
    for (var i = 0; i < alpha.length; i++) {
      mdata.data[i * 4] = 255; mdata.data[i * 4 + 1] = 255;
      mdata.data[i * 4 + 2] = 255; mdata.data[i * 4 + 3] = alpha[i];
    }
    mctx.putImageData(mdata, 0, 0);
    state.maskReady = true;
  }

  /* ---------- checks ---------- */
  var checkTimer = null;
  function scheduleChecks() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(updateChecks, 250);
  }
  function updateChecks() {
    var list = $('checkList');
    if (!state.img) { list.innerHTML = ''; return; }
    var p = state.preset, exp = Core.exportPx(p, state.dpi);
    var prev = renderTo(240, Math.round(240 / Core.cropAspect(p)));
    var pctx = prev.getContext('2d');
    var whiteness = null;
    try {
      whiteness = Core.borderWhiteness(
        pctx.getImageData(0, 0, prev.width, prev.height).data, prev.width, prev.height);
    } catch (e) {}
    var sourceCropW = FRAME_W / (baseScale(FRAME_W, frameH()) * state.zoom);
    function paint(bytes) {
      var items = Core.checkSpec({
        preset: p, dpi: state.dpi, outW: exp.w, outH: exp.h,
        fileBytes: bytes || 0, format: 'jpeg', whiteness: whiteness,
        headMm: headMm(), sourceCropW: sourceCropW
      });
      list.innerHTML = items.map(function (it) {
        var label = it.status === 'ok' ? '✓ ' + t('statusOk')
          : it.status === 'warn' ? '⚠ ' + t('statusWarn') : '✗ ' + t('statusFail');
        return '<li><span class="st ' + it.status + '">' + label + '</span><strong>' +
          t(it.key) + '</strong><span>' + it.detail + '</span></li>';
      }).join('');
    }
    if (p.digital) {
      exportCanvasFor(p).toBlob(function (b) { paint(b ? b.size : 0); }, 'image/jpeg', 0.9);
    } else paint(null);
  }

  /* ---------- export ---------- */
  function exportCanvasFor(preset) {
    var saved = state.preset;
    state.preset = preset;
    var px = Core.exportPx(preset, state.dpi);
    var c = renderTo(px.w, px.h);
    state.preset = saved;
    return c;
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function canvasBlob(canvas, type, quality) {
    return new Promise(function (res) { canvas.toBlob(res, type, quality); });
  }
  /* JPEG bytes honouring digital min/max KB and DPI metadata. */
  function jpegBytes(canvas, preset) {
    var d = preset.digital;
    var dpi = (d && d.dpi) || state.dpi;
    function finish(blob) {
      return blob.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf);
        bytes = Core.setJpegDpi(bytes, dpi);
        if (d && d.minKB) bytes = Core.padJpegToMin(bytes, d.minKB * 1024);
        return bytes;
      });
    }
    if (!d || !d.maxKB) return canvasBlob(canvas, 'image/jpeg', 0.92).then(finish);
    var maxBytes = d.maxKB * 1024;
    return canvasBlob(canvas, 'image/jpeg', 0.95).then(function (b) {
      if (b.size <= maxBytes) return finish(b);
      var lo = 0.3, hi = 0.95, best = null, chain = Promise.resolve();
      var step = function () {
        var mid = (lo + hi) / 2;
        return canvasBlob(canvas, 'image/jpeg', mid).then(function (bb) {
          if (bb.size <= maxBytes) { best = bb; lo = mid; } else hi = mid;
        });
      };
      for (var i = 0; i < 10; i++) chain = chain.then(step);
      return chain.then(function () { return finish(best || b); });
    });
  }
  function exportSingle(preset, format) {
    var canvas = exportCanvasFor(preset);
    var px = Core.exportPx(preset, state.dpi);
    var name = 'idphoto-' + preset.id + '-' + px.w + 'x' + px.h;
    if (format === 'png') {
      return canvasBlob(canvas, 'image/png').then(function (b) { download(b, name + '.png'); });
    }
    return jpegBytes(canvas, preset).then(function (bytes) {
      download(new Blob([bytes], { type: 'image/jpeg' }), name + '.jpg');
    });
  }
  function sheetCanvas() {
    var p = state.preset;
    var printPreset = p.digital && COUNTERPART[p.id] ? Core.presetById(COUNTERPART[p.id]) : p;
    var paper = Core.paperById($('paperSel').value);
    var layout = Core.layoutSheet(paper, printPreset.wMm, printPreset.hMm, state.margin, state.gap);
    var W = Core.mmToPx(paper.wMm, state.dpi), H = Core.mmToPx(paper.hMm, state.dpi);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    var photo = exportCanvasFor(printPreset);
    var k = state.dpi / 25.4;
    layout.positions.forEach(function (pos) {
      var x = pos.x * k, y = pos.y * k, w = pos.w * k, h = pos.h * k;
      ctx.save();
      if (layout.rotated) {
        ctx.translate(x + w / 2, y + h / 2); ctx.rotate(Math.PI / 2);
        ctx.drawImage(photo, -h / 2, -w / 2, h, w);
      } else ctx.drawImage(photo, x, y, w, h);
      ctx.restore();
      ctx.strokeStyle = '#9db8b1'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    });
    /* 50mm calibration ruler, bottom right */
    var rulerMm = 50, rx = W - (rulerMm + 6) * k, ry = H - 5 * k;
    ctx.strokeStyle = '#17302b'; ctx.fillStyle = '#17302b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rulerMm * k, ry); ctx.stroke();
    for (var mm = 0; mm <= 50; mm += 10) {
      ctx.beginPath(); ctx.moveTo(rx + mm * k, ry); ctx.lineTo(rx + mm * k, ry - 3 * k); ctx.stroke();
    }
    ctx.font = Math.round(3.2 * k) + 'px sans-serif';
    ctx.fillText('50mm', rx + 20 * k, ry - 4 * k);
    return { canvas: c, paper: paper, layout: layout };
  }
  function updateSheetCount() {
    var p = state.preset;
    var printPreset = p.digital && COUNTERPART[p.id] ? Core.presetById(COUNTERPART[p.id]) : p;
    var paper = Core.paperById($('paperSel').value);
    var layout = Core.layoutSheet(paper, printPreset.wMm, printPreset.hMm, state.margin, state.gap);
    $('sheetCount').textContent = layout ? layout.count : '0';
  }

  /* ---------- UI building ---------- */
  function presetCard(p) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'preset-card' + (state.preset.id === p.id ? ' selected' : '');
    b.dataset.preset = p.id;
    b.setAttribute('aria-pressed', state.preset.id === p.id ? 'true' : 'false');
    b.innerHTML = '<span class="badge' + (p.official ? '' : ' grey') + '">' +
      (p.official ? t('official') : t('notOfficial')) + '</span>' +
      '<span class="p-name"></span><span class="p-desc"></span>';
    b.querySelector('.p-name').textContent = t('preset_' + p.id);
    b.querySelector('.p-desc').textContent = t('preset_' + p.id + '_d');
    b.addEventListener('click', function () { selectPreset(p); });
    return b;
  }
  function buildPresets() {
    var hk = $('presetHK'), gen = $('presetGeneral');
    hk.innerHTML = ''; gen.innerHTML = '';
    Core.PRESETS.forEach(function (p) {
      (p.group === 'hk' ? hk : gen).appendChild(presetCard(p));
    });
    var warn = $('receiptWarn');
    if (state.preset.receipt) { warn.hidden = false; warn.textContent = t('receiptWarn'); }
    else warn.hidden = true;
    var cp = COUNTERPART[state.preset.id];
    $('dlDigitalBtn').hidden = !cp;
    if (cp) $('dlDigitalBtn').textContent = t('dlDigital') + '（' + t('preset_' + cp) + '）';
  }
  function buildBatch() {
    var wrap = $('batchList'); wrap.innerHTML = '';
    Core.PRESETS.forEach(function (p) {
      var label = document.createElement('label');
      label.className = 'check';
      label.innerHTML = '<input type="checkbox" value="' + p.id + '"><span></span>';
      label.querySelector('span').textContent = t('preset_' + p.id);
      wrap.appendChild(label);
    });
  }
  function buildSpecTable() {
    var rows = Core.PRESETS.map(function (p) {
      var size = p.digital
        ? p.digital.wPx + '×' + p.digital.hPx + 'px JPEG' +
          (p.digital.minKB ? ' ' + p.digital.minKB + '–' + p.digital.maxKB + 'KB' : ' ≤' + Math.round(p.digital.maxKB / 1024) + 'MB')
        : p.wMm + '×' + p.hMm + 'mm';
      var src = p.source
        ? '<a href="' + p.source + '" target="_blank" rel="noopener">' + t('specSource') + '</a>' : '—';
      return '<tr><td>' + t('preset_' + p.id) + '</td><td>' + size + '</td><td>' +
        (p.official ? t('official') : t('notOfficial')) + '</td><td>' + src + '</td></tr>';
    }).join('');
    $('specTable').innerHTML = '<thead><tr><th></th><th></th><th></th><th></th></tr></thead><tbody>' + rows + '</tbody>';
  }
  function selectPreset(p) {
    state.preset = p; state.custom = null;
    if (state.bgMode === 'replace') computeMask();
    buildPresets(); renderPreview();
  }
  function applyI18n() {
    document.documentElement.lang = settings.lang;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    });
    $('langSel').value = settings.lang;
    buildPresets(); buildBatch(); buildSpecTable();
    renderPreview();
  }
  function applySettings() {
    document.documentElement.dataset.font = settings.font;
    document.documentElement.dataset.contrast = settings.contrast ? 'high' : '';
    document.documentElement.dataset.motion = settings.motion ? 'reduce' : '';
    $('fontSel').value = settings.font;
    $('contrastChk').checked = settings.contrast;
    $('motionChk').checked = settings.motion;
    var adv = settings.mode === 'advanced';
    $('advancedPanel').hidden = !adv;
    document.querySelectorAll('.advanced-only').forEach(function (el) { el.hidden = !adv; });
    $('modeSimpleBtn').classList.toggle('active', !adv);
    $('modeAdvancedBtn').classList.toggle('active', adv);
    applyAds();
  }
  /* Demo ad slots + paid (no-ads) switch. No ad network is loaded. */
  function applyAds() {
    var show = Core.shouldShowAds(settings);
    document.querySelectorAll('.ad-slot').forEach(function (el) { el.hidden = !show; });
    $('paidChk').checked = !!settings.paid;
    $('adRestoreBtn').hidden = !(settings.adClosed && !settings.paid);
  }
  function goStep(n) {
    state.step = n;
    [1, 2, 3].forEach(function (i) { $('panel' + i).hidden = i !== n; });
    document.querySelectorAll('.step').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset.step) === n);
    });
    if (n === 3) renderPreview();
    window.scrollTo({ top: 0, behavior: settings.motion ? 'auto' : 'smooth' });
  }

  /* ---------- photo loading ---------- */
  function loadFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { $('photoMsg').textContent = t('errNotImage'); return; }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      state.img = img; state.imgName = file.name;
      state.zoom = 1; state.offsetX = 0; state.offsetY = 0; state.rotation = 0; state.flip = 1;
      $('zoomRange').value = 100; $('rotateRange').value = 0;
      $('thumb').src = url; $('thumbWrap').hidden = false;
      $('photoMsg').textContent = t('photoLoaded') +
        (Math.min(img.naturalWidth, img.naturalHeight) < 600 ? ' ' + t('errTooSmall') : '');
      if (state.bgMode === 'replace') computeMask();
      renderPreview();
    };
    img.onerror = function () { $('photoMsg').textContent = t('errNotImage'); };
    img.src = url;
  }

  /* ---------- events ---------- */
  document.querySelectorAll('.step').forEach(function (b) {
    b.addEventListener('click', function () { goStep(Number(b.dataset.step)); });
  });
  $('toStep2').addEventListener('click', function () { goStep(2); });
  $('backTo1').addEventListener('click', function () { goStep(1); });
  $('backTo2').addEventListener('click', function () { goStep(2); });
  $('toStep3').addEventListener('click', function () {
    if (!state.img) { $('photoMsg').textContent = t('noPhotoYet'); return; }
    goStep(3);
  });
  $('startOverBtn').addEventListener('click', function () {
    state.img = null; state.maskReady = false;
    $('thumbWrap').hidden = true; $('photoMsg').textContent = '';
    document.querySelectorAll('.self-chk').forEach(function (c) { c.checked = false; });
    goStep(1); renderPreview();
  });
  $('fileInput').addEventListener('change', function (e) { loadFile(e.target.files[0]); });
  $('cameraInput').addEventListener('change', function (e) { loadFile(e.target.files[0]); });
  var dz = $('dropZone');
  ['dragover', 'dragenter'].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); });
  });
  dz.addEventListener('drop', function (e) {
    e.preventDefault(); loadFile(e.dataTransfer.files[0]);
  });
  $('langSel').addEventListener('change', function (e) {
    settings.lang = e.target.value; saveSettings(); applyI18n();
  });
  $('modeSimpleBtn').addEventListener('click', function () {
    settings.mode = 'simple'; saveSettings(); applySettings();
  });
  $('modeAdvancedBtn').addEventListener('click', function () {
    settings.mode = 'advanced'; saveSettings(); applySettings();
  });
  $('fontSel').addEventListener('change', function (e) {
    settings.font = e.target.value; saveSettings(); applySettings();
  });
  $('contrastChk').addEventListener('change', function (e) {
    settings.contrast = e.target.checked; saveSettings(); applySettings();
  });
  $('motionChk').addEventListener('change', function (e) {
    settings.motion = e.target.checked; saveSettings(); applySettings();
  });
  $('paidChk').addEventListener('change', function (e) {
    settings.paid = e.target.checked; saveSettings(); applyAds();
  });
  document.querySelectorAll('.ad-close').forEach(function (b) {
    b.addEventListener('click', function () {
      settings.adClosed = true; saveSettings(); applyAds();
    });
  });
  $('adRestoreBtn').addEventListener('click', function () {
    settings.adClosed = false; saveSettings(); applyAds();
  });
  var speaking = false;
  $('readBtn').addEventListener('click', function () {
    if (!('speechSynthesis' in window)) { $('readMsg').textContent = t('readUnsupported'); return; }
    if (speaking) { speechSynthesis.cancel(); speaking = false; $('readBtn').textContent = t('readAloud'); return; }
    var panel = $('panel' + state.step);
    var text = panel ? panel.innerText.slice(0, 1200) : '';
    var u = new SpeechSynthesisUtterance(text);
    u.lang = settings.lang === 'zh-Hant' ? 'zh-HK' : settings.lang === 'zh-CN' ? 'zh-CN' : 'en-US';
    u.rate = 0.92;
    u.onend = function () { speaking = false; $('readBtn').textContent = t('readAloud'); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    speaking = true; $('readBtn').textContent = t('stopRead');
  });

  $('zoomRange').addEventListener('input', function (e) { state.zoom = e.target.value / 100; renderPreview(); });
  $('rotateRange').addEventListener('input', function (e) { state.rotation = Number(e.target.value); renderPreview(); });
  $('crownRange').addEventListener('input', function (e) { state.crown = e.target.value / 100; renderPreview(); });
  $('chinRange').addEventListener('input', function (e) { state.chin = e.target.value / 100; renderPreview(); });
  $('flipBtn').addEventListener('click', function () { state.flip *= -1; renderPreview(); });
  $('resetBtn').addEventListener('click', function () {
    state.zoom = 1; state.offsetX = 0; state.offsetY = 0; state.rotation = 0; state.flip = 1;
    $('zoomRange').value = 100; $('rotateRange').value = 0; renderPreview();
  });
  ['brightRange', 'contrastRange', 'satRange'].forEach(function (id) {
    $(id).addEventListener('input', renderPreview);
  });

  document.querySelectorAll('input[name="bgMode"]').forEach(function (r) {
    r.addEventListener('change', function () {
      state.bgMode = r.value;
      $('bgOptions').hidden = state.bgMode !== 'replace';
      if (state.bgMode === 'replace' && state.img) computeMask();
      renderPreview();
    });
  });
  document.querySelectorAll('.swatch[data-bg]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.bgColor = b.dataset.bg;
      document.querySelectorAll('.swatch').forEach(function (s) { s.classList.toggle('selected', s === b); });
      renderPreview();
    });
  });
  $('bgCustomColor').addEventListener('input', function (e) { state.bgColor = e.target.value; renderPreview(); });
  $('applyBgBtn').addEventListener('click', function () { computeMask(); renderPreview(); });
  document.querySelectorAll('input[name="brush"]').forEach(function (r) {
    r.addEventListener('change', function () { state.brush = r.value; });
  });

  /* pointer: drag move / brush / pinch zoom */
  var pointers = new Map(), lastPinch = 0;
  function canvasPos(e) {
    var r = editor.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * FRAME_W, y: (e.clientY - r.top) / r.height * frameH() };
  }
  function paintBrush(pos) {
    if (!state.maskReady) computeMask();
    var ctx = maskCanvas.getContext('2d');
    var size = Number($('brushRange').value);
    ctx.save();
    if (state.brush === 'erase') ctx.globalCompositeOperation = 'destination-out';
    else { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#ffffff'; }
    ctx.beginPath(); ctx.arc(pos.x, pos.y, size / 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    renderPreview();
  }
  editor.addEventListener('pointerdown', function (e) {
    editor.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, canvasPos(e));
    if (state.brush !== 'off' && state.bgMode === 'replace') paintBrush(canvasPos(e));
  });
  editor.addEventListener('pointermove', function (e) {
    if (!pointers.has(e.pointerId)) return;
    var pos = canvasPos(e), prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, pos);
    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinch) {
        state.zoom = Math.min(4, Math.max(0.2, state.zoom * d / lastPinch));
        $('zoomRange').value = Math.round(state.zoom * 100);
        renderPreview();
      }
      lastPinch = d; return;
    }
    if (state.brush !== 'off' && state.bgMode === 'replace') { paintBrush(pos); return; }
    state.offsetX += pos.x - prev.x; state.offsetY += pos.y - prev.y;
    renderPreview();
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) {
    editor.addEventListener(ev, function (e) { pointers.delete(e.pointerId); lastPinch = 0; });
  });
  editor.addEventListener('wheel', function (e) {
    e.preventDefault();
    state.zoom = Math.min(4, Math.max(0.2, state.zoom * (e.deltaY < 0 ? 1.06 : 0.94)));
    $('zoomRange').value = Math.round(state.zoom * 100);
    renderPreview();
  }, { passive: false });
  editor.addEventListener('keydown', function (e) {
    var step = e.shiftKey ? 10 : 2, used = true;
    if (e.key === 'ArrowLeft') state.offsetX -= step;
    else if (e.key === 'ArrowRight') state.offsetX += step;
    else if (e.key === 'ArrowUp') state.offsetY -= step;
    else if (e.key === 'ArrowDown') state.offsetY += step;
    else if (e.key === '+' || e.key === '=') state.zoom = Math.min(4, state.zoom * 1.05);
    else if (e.key === '-') state.zoom = Math.max(0.2, state.zoom * 0.95);
    else used = false;
    if (used) { e.preventDefault(); $('zoomRange').value = Math.round(state.zoom * 100); renderPreview(); }
  });

  /* export buttons */
  function needPhoto() {
    if (!state.img) { $('exportMsg').textContent = t('noPhotoYet'); return false; }
    return true;
  }
  $('dlJpegBtn').addEventListener('click', function () { if (needPhoto()) exportSingle(state.preset, 'jpeg'); });
  $('dlPngBtn').addEventListener('click', function () { if (needPhoto()) exportSingle(state.preset, 'png'); });
  $('dlDigitalBtn').addEventListener('click', function () {
    if (!needPhoto()) return;
    var cp = COUNTERPART[state.preset.id];
    if (cp) exportSingle(Core.presetById(cp), 'jpeg');
  });
  $('paperSel').addEventListener('change', updateSheetCount);
  $('dlSheetJpegBtn').addEventListener('click', function () {
    if (!needPhoto()) return;
    var s = sheetCanvas();
    jpegBytes(s.canvas, {}).then(function (bytes) {
      download(new Blob([bytes], { type: 'image/jpeg' }),
        'idphoto-sheet-' + $('paperSel').value + '-' + s.layout.count + '.jpg');
    });
  });
  $('dlSheetPdfBtn').addEventListener('click', function () {
    if (!needPhoto()) return;
    var s = sheetCanvas();
    jpegBytes(s.canvas, {}).then(function (bytes) {
      var pdf = Core.buildPdf(bytes, s.canvas.width, s.canvas.height, s.paper.wMm, s.paper.hMm);
      download(new Blob([pdf], { type: 'application/pdf' }),
        'idphoto-sheet-' + $('paperSel').value + '-' + s.layout.count + '.pdf');
    });
  });

  /* advanced */
  $('useCustomBtn').addEventListener('click', function () {
    var w = Number($('customW').value), h = Number($('customH').value);
    if (!(w >= 10 && h >= 10)) return;
    state.dpi = Math.min(600, Math.max(150, Number($('dpiInput').value) || 300));
    state.margin = Number($('marginInput').value) || 0;
    state.gap = Number($('gapInput').value) || 0;
    state.preset = {
      id: 'custom-' + w + 'x' + h, group: 'general', wMm: w, hMm: h, bg: '#ffffff',
      headMinMm: Math.round(h * 0.64), headMaxMm: Math.round(h * 0.72),
      official: false, kind: 'print'
    };
    state.custom = state.preset;
    $('dlDigitalBtn').hidden = true;
    if (state.bgMode === 'replace' && state.img) computeMask();
    renderPreview(); goStep(3);
  });
  ['dpiInput', 'marginInput', 'gapInput'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      state.dpi = Math.min(600, Math.max(150, Number($('dpiInput').value) || 300));
      state.margin = Number($('marginInput').value) || 0;
      state.gap = Number($('gapInput').value) || 0;
      updateSheetCount(); scheduleChecks();
    });
  });
  $('batchGoBtn').addEventListener('click', function () {
    if (!state.img) { $('exportMsg').textContent = t('noPhotoYet'); goStep(3); return; }
    var ids = Array.from(document.querySelectorAll('#batchList input:checked')).map(function (c) { return c.value; });
    var chain = Promise.resolve();
    ids.forEach(function (id) {
      chain = chain.then(function () {
        return exportSingle(Core.presetById(id), 'jpeg')
          .then(function () { return new Promise(function (r) { setTimeout(r, 450); }); });
      });
    });
  });

  /* init */
  applySettings();
  applyI18n();
  goStep(1);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  /* Test hook (used by automated browser tests; no photo data exposed). */
  window.__idPhoto = { state: state, settings: settings, core: Core, goStep: goStep, selectPreset: selectPreset, applyAds: applyAds };
})();
