/* IdPhotoMaker unit tests — node tests/run-tests.js */
'use strict';
const Core = require('../js/core.js');
const I18n = require('../js/i18n.js');
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
function eq(a, b, name) { ok(a === b, name + ' (got ' + a + ', want ' + b + ')'); }

/* Official presets — values verified against official sources 2026-12-19 */
const pp = Core.presetById('hk-passport-print');
eq(pp.wMm, 40, 'passport print width'); eq(pp.hMm, 50, 'passport print height');
eq(pp.headMinMm, 32, 'passport head min'); eq(pp.headMaxMm, 36, 'passport head max');
eq(pp.bg, '#ffffff', 'passport white bg');
const po = Core.presetById('hk-passport-online');
eq(po.digital.wPx, 1200, 'passport online w'); eq(po.digital.hPx, 1600, 'passport online h');
eq(po.digital.maxKB, 5120, 'passport online <=5MB');
ok(Math.abs(Core.cropAspect(pp) - 0.8) < 1e-9, 'passport print aspect 4:5');
ok(Math.abs(Core.cropAspect(po) - 0.75) < 1e-9, 'passport online aspect 3:4 differs');
const hr = Core.presetById('home-return-print');
eq(hr.wMm, 33, 'home return width'); eq(hr.hMm, 48, 'home return height');
ok(hr.receipt === true, 'home return receipt flag');
const hd = Core.presetById('home-return-digital');
eq(hd.digital.wPx, 354, 'home return digital w'); eq(hd.digital.hPx, 472, 'home return digital h');
eq(hd.digital.minKB, 20, 'home return min 20KB'); eq(hd.digital.maxKB, 80, 'home return max 80KB');
eq(hd.digital.dpi, 300, 'home return 300dpi');
const idp = Core.presetById('intl-driving');
eq(idp.wMm, 40, 'IDP width'); eq(idp.hMm, 50, 'IDP height');
['general-38x51', 'general-25x35', 'general-33x48', 'general-35x49', 'general-35x45']
  .forEach(id => ok(Core.presetById(id).official === false, id + ' not official'));
ok(Core.PRESETS.filter(p => p.official).every(p => !!p.source), 'official presets have source');

/* mm/px conversion */
eq(Core.mmToPx(40, 300), 472, '40mm@300dpi');
eq(Core.mmToPx(50, 300), 591, '50mm@300dpi');
eq(Core.mmToPx(25.4, 300), 300, 'inch@300dpi');
ok(Math.abs(Core.pxToMm(300, 300) - 25.4) < 1e-9, 'pxToMm');
const exp = Core.exportPx(pp, 300);
eq(exp.w, 472, 'passport export w'); eq(exp.h, 591, 'passport export h');
const expD = Core.exportPx(hd, 300);
eq(expD.w, 354, 'digital export ignores dpi w'); eq(expD.h, 472, 'digital export h');

/* Head height */
ok(Math.abs(Core.headHeightMm(pp, 0.1, 0.78) - 34) < 0.01, 'head 68% of 50mm = 34mm');
ok(Core.headHeightMm(po, 0.1, 0.78) > 30 && Core.headHeightMm(po, 0.1, 0.78) < 38,
  'online head height in sane range');

/* Print layout */
const paper4r = Core.paperById('4r');
const lay = Core.layoutSheet(paper4r, 40, 50, 5, 3);
eq(lay.count, 4, '4R fits four 40x50');
eq(lay.positions.length, 4, '4R positions');
ok(lay.positions.every(p => p.x >= 0 && p.y >= 0 &&
  p.x + p.w <= paper4r.wMm + 0.01 && p.y + p.h <= paper4r.hMm + 0.01), '4R positions inside paper');
const layA4 = Core.layoutSheet(Core.paperById('a4'), 33, 48, 5, 3);
ok(layA4.count >= 20, 'A4 fits many 33x48: ' + layA4.count);
eq(Core.layoutSheet(Core.paperById('3r'), 200, 200, 5, 3), null, 'oversize photo no layout');

/* Flood fill on synthetic image: grey bg, dark square person */
(function () {
  const w = 60, h = 80, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const person = x >= 20 && x < 40 && y >= 15 && y < 70;
    const v = person ? 40 : 210;
    data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
  }
  const alpha = Core.floodFillMask(data, w, h, 34);
  eq(alpha[0], 0, 'corner is background');
  eq(alpha[40 * w + 30], 255, 'person centre kept');
  eq(alpha[5 * w + 30], 0, 'above head background');
  const feathered = Core.featherMask(alpha, w, h, 1);
  ok(feathered[40 * w + 20] > 0 && feathered[40 * w + 20] < 255, 'feather softens edge');
  ok(Core.borderWhiteness(data, w, h) > 200, 'border whiteness of grey bg');
})();

/* JPEG helpers */
(function () {
  const jfif = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10,
    0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xFF, 0xD9]);
  const patched = Core.setJpegDpi(jfif, 300);
  eq(patched[13], 1, 'JFIF units = dpi');
  eq((patched[14] << 8) | patched[15], 300, 'JFIF Xdensity 300');
  eq((patched[16] << 8) | patched[17], 300, 'JFIF Ydensity 300');
  const padded = Core.padJpegToMin(jfif, 20480);
  ok(padded.length >= 20480, 'padded to >=20KB: ' + padded.length);
  eq(padded[0], 0xFF, 'pad keeps SOI'); eq(padded[2], 0xFF, 'pad COM marker');
  eq(padded[3], 0xFE, 'pad COM marker 2');
  eq(padded[padded.length - 2], 0xFF, 'pad keeps EOI');
  eq(Core.padJpegToMin(padded, 1024).length, padded.length, 'no pad when already big');
})();

/* Quality search with mock estimator */
(function () {
  const sizeAt = q => Math.round(200000 * q * q);
  const q = Core.searchQuality(sizeAt, 20000, 80000);
  ok(sizeAt(q) <= 80000, 'searched quality within max');
  ok(q > 0.5, 'searched quality not needlessly low: ' + q.toFixed(2));
})();

/* Spec check three levels */
(function () {
  const good = Core.checkSpec({ preset: hd, outW: 354, outH: 472, fileBytes: 50 * 1024,
    format: 'jpeg', whiteness: 252, headMm: 30, sourceCropW: 900 });
  ok(good.every(i => i.status === 'ok'), 'all-ok check: ' + JSON.stringify(good));
  const bad = Core.checkSpec({ preset: hd, outW: 300, outH: 472, fileBytes: 200 * 1024,
    format: 'png', whiteness: 180, headMm: 20, sourceCropW: 200 });
  ok(bad.some(i => i.status === 'fail'), 'bad check has fails');
  ok(bad.some(i => i.status === 'warn'), 'bad check has warn (head)');
})();

/* PDF structure */
(function () {
  const fakeJpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
  const pdf = Core.buildPdf(fakeJpeg, 1200, 1800, 101.6, 152.4);
  const text = Buffer.from(pdf).toString('latin1');
  ok(text.startsWith('%PDF-1.4'), 'PDF header');
  ok(text.includes('/MediaBox [0 0 288.00 432.00]'), 'PDF 4R exact size pt');
  ok(text.includes('/Filter /DCTDecode'), 'PDF embeds JPEG');
  ok(text.trimEnd().endsWith('%%EOF'), 'PDF EOF');
})();

/* i18n: identical keys, no empty strings */
(function () {
  const langs = I18n.LANGS;
  eq(langs.length, 3, 'three languages');
  const base = Object.keys(I18n.STRINGS['zh-Hant']).sort();
  ok(base.length >= 90, 'string count >=90: ' + base.length);
  langs.forEach(lang => {
    const keys = Object.keys(I18n.STRINGS[lang]).sort();
    eq(JSON.stringify(keys), JSON.stringify(base), lang + ' keys identical');
    ok(keys.every(k => typeof I18n.STRINGS[lang][k] === 'string' &&
      I18n.STRINGS[lang][k].trim().length > 0), lang + ' no empty strings');
  });
  Core.PRESETS.forEach(p => {
    ok(!!I18n.STRINGS['zh-Hant']['preset_' + p.id], 'preset name ' + p.id);
  });
})();

/* Ad monetisation architecture (v1.1.0): demo slots only */
(function () {
  const fs = require('fs'), path = require('path');
  eq(Core.VERSION, '1.1.0', 'version 1.1.0');
  eq(Core.ADS_CONFIG.publisherId, '', 'no fake publisher id');
  ok(Core.ADS_CONFIG.enabled === true && Core.ADS_CONFIG.demoOnly === true,
    'ads config enabled demo-only');
  const base = { font: 'normal', contrast: false, motion: false, paid: false, adClosed: false };
  ok(Core.shouldShowAds(base) === true, 'free normal mode shows demo slot');
  ok(Core.shouldShowAds({ ...base, paid: true }) === false, 'paid hides ads');
  ok(Core.shouldShowAds({ ...base, adClosed: true }) === false, 'closed hides ads');
  ok(Core.shouldShowAds({ ...base, font: 'large' }) === false, 'large font hides ads');
  ok(Core.shouldShowAds({ ...base, font: 'xl' }) === false, 'xl font hides ads');
  ok(Core.shouldShowAds({ ...base, contrast: true }) === false, 'high contrast hides ads');
  ok(Core.shouldShowAds({ ...base, motion: true }) === false, 'reduce motion hides ads');
  ok(Core.shouldShowAds(base, { enabled: false, publisherId: '' }) === false,
    'config disabled hides ads');
  ['adLabel', 'adBody', 'adClose', 'adRestore', 'paidLabel', 'paidHint'].forEach(k =>
    ok(I18n.LANGS.every(l => (I18n.STRINGS[l][k] || '').length > 0), 'i18n ' + k + ' x3'));
  ok(I18n.STRINGS['zh-Hant'].adLabel.includes('示範位'), 'zh-Hant ad label says demo');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ok((html.match(/class="ad-slot/g) || []).length >= 2, 'ad slots in completion + footer');
  ok(html.includes('data-i18n="adLabel"'), 'ad slot labelled in markup');
  ok(html.includes('id="paidChk"'), 'paid switch in settings');
  ok(!/ad-slot[^>]*>/.test(html.split('id="editor"')[0].split('panel3')[1] || ''),
    'no ad slot before editor canvas');
  /* No third-party ad/tracking code anywhere in shipped code files. */
  const banned = /googlesyndication|adsbygoogle|doubleclick|ca-pub-|pagead|google-analytics|gtag\(|connect\.facebook|hotjar/i;
  ['index.html', 'sw.js', 'css/app.css', 'js/core.js', 'js/i18n.js', 'js/app.js'].forEach(f => {
    const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    ok(!banned.test(s), 'no third-party ad/tracking strings in ' + f);
    ok(!/<script[^>]+src="https?:/i.test(s), 'no external script in ' + f);
  });
})();

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
