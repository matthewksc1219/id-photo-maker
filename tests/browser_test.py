#!/usr/bin/env python3
"""IdPhotoMaker browser test (Playwright).

Serves the repo locally, walks the full flow with a synthetic portrait,
measures exported files, checks overflow at three sizes, offline reload
via service worker, and that no request leaves localhost.
Screenshots go to docs/screenshots/ (not pushed to GitHub).
"""
import http.server
import os
import re
import socketserver
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'docs', 'screenshots')
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(cond, name):
    results.append((bool(cond), name))
    print(('PASS ' if cond else 'FAIL ') + name)


def make_portrait(path):
    from PIL import Image, ImageDraw
    img = Image.new('RGB', (900, 1200), (205, 210, 208))  # plain grey wall
    d = ImageDraw.Draw(img)
    d.ellipse([330, 180, 570, 520], fill=(242, 196, 155))          # face
    d.pieslice([320, 130, 580, 380], 180, 360, fill=(40, 36, 32))   # hair
    d.rectangle([420, 500, 480, 600], fill=(242, 196, 155))         # neck
    d.polygon([(220, 1200), (300, 640), (600, 640), (680, 1200)],
              fill=(47, 111, 208))                                   # shirt
    d.ellipse([395, 330, 425, 355], fill=(30, 30, 30))
    d.ellipse([475, 330, 505, 355], fill=(30, 30, 30))
    img.save(path, quality=92)


def main():
    from playwright.sync_api import sync_playwright
    from PIL import Image

    handler = lambda *a, **kw: http.server.SimpleHTTPRequestHandler(
        *a, directory=ROOT, **kw)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{port}/'
    portrait = '/tmp/idphoto-test-portrait.jpg'
    make_portrait(portrait)
    external = []

    with sync_playwright() as p:
        exe = os.environ.get('CHROMIUM_PATH') or (
            '/opt/meta-chromium/chrome'
            if os.path.exists('/opt/meta-chromium/chrome') else None)
        browser = p.chromium.launch(headless=True, executable_path=exe,
                                    args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900},
                                  accept_downloads=True)
        page = ctx.new_page()
        page.on('request', lambda r: external.append(r.url)
                if not r.url.startswith(base) and not r.url.startswith('blob:')
                and not r.url.startswith('data:') else None)
        page.goto(base)
        page.wait_for_load_state('networkidle')

        # Step 1: presets present, HKID note, receipt warning on home-return
        check(page.locator('.preset-card').count() == 11, '11 preset cards')
        check('身份證' in page.locator('#panel1').inner_text(), 'HKID note visible')
        page.click('[data-preset="home-return-print"]')
        check(page.locator('#receiptWarn').is_visible(), 'receipt warning shows')
        check('回執' in page.locator('#receiptWarn').inner_text(), 'receipt warning text')
        page.click('[data-preset="hk-passport-print"]')
        page.screenshot(path=os.path.join(SHOTS, 'desktop-step1.png'))

        # Overflow at three sizes
        for name, w, h in [('mobile', 390, 844), ('tablet', 820, 1180),
                           ('desktop', 1280, 900)]:
            page.set_viewport_size({'width': w, 'height': h})
            page.wait_for_timeout(250)
            overflow = page.evaluate(
                'document.documentElement.scrollWidth - document.documentElement.clientWidth')
            check(overflow <= 1, f'no horizontal overflow {name} ({overflow}px)')
            page.screenshot(path=os.path.join(SHOTS, f'{name}.png'))
        page.set_viewport_size({'width': 1280, 'height': 900})

        # Step 2: upload synthetic portrait
        page.click('#toStep2')
        page.set_input_files('#fileInput', portrait)
        page.wait_for_timeout(600)
        check(page.locator('#thumbWrap').is_visible(), 'thumbnail after upload')
        page.click('#toStep3')
        page.wait_for_timeout(600)
        check(page.locator('#panel3').is_visible(), 'editor panel visible')
        head = page.locator('#headMm').inner_text()
        check(re.match(r'^\d+\.\d$', head) is not None, f'head height shown {head}mm')
        checks = page.locator('#checkList li').count()
        check(checks >= 4, f'spec check items {checks}')
        page.screenshot(path=os.path.join(SHOTS, 'desktop-editor.png'))

        # Background replacement (flood fill) + whiteness improves
        page.check('input[name="bgMode"][value="replace"]')
        page.wait_for_timeout(800)
        corner = page.evaluate("""() => {
          const c = document.getElementById('editor');
          const d = c.getContext('2d').getImageData(4, 4, 1, 1).data;
          return [d[0], d[1], d[2]];
        }""")
        check(all(v >= 245 for v in corner), f'background replaced to white {corner}')
        page.screenshot(path=os.path.join(SHOTS, 'desktop-bg-replaced.png'))

        # Export single print JPEG: 472x591 @300dpi JFIF
        with page.expect_download() as dl:
            page.click('#dlJpegBtn')
        path = '/tmp/idphoto-single.jpg'
        dl.value.save_as(path)
        with Image.open(path) as im:
            check(im.size == (472, 591), f'single export px {im.size}')
            dpi = im.info.get('dpi', (0, 0))[0]
            check(abs(dpi - 300) < 2, f'single export dpi {dpi}')

        # Export online-application version: 1200x1600, <=5MB
        with page.expect_download() as dl:
            page.click('#dlDigitalBtn')
        path = '/tmp/idphoto-online.jpg'
        dl.value.save_as(path)
        with Image.open(path) as im:
            check(im.size == (1200, 1600), f'online export px {im.size}')
        kb = os.path.getsize(path) / 1024
        check(kb <= 5120, f'online export {kb:.0f}KB <=5MB')

        # Home-return digital: 354x472, 20-80KB
        page.evaluate("window.__idPhoto.goStep(1)")
        page.click('[data-preset="home-return-digital"]')
        page.evaluate("window.__idPhoto.goStep(3)")
        page.wait_for_timeout(500)
        with page.expect_download() as dl:
            page.click('#dlJpegBtn')
        path = '/tmp/idphoto-hr.jpg'
        dl.value.save_as(path)
        with Image.open(path) as im:
            check(im.size == (354, 472), f'home-return digital px {im.size}')
        kb = os.path.getsize(path) / 1024
        check(20 <= kb <= 80, f'home-return digital {kb:.1f}KB in 20-80')

        # Print sheet PDF: exact 4R MediaBox, sheet JPEG 1200x1800
        page.evaluate("window.__idPhoto.goStep(1)")
        page.click('[data-preset="hk-passport-print"]')
        page.evaluate("window.__idPhoto.goStep(3)")
        page.wait_for_timeout(400)
        check(page.locator('#sheetCount').inner_text() == '4', '4R sheet count 4')
        with page.expect_download() as dl:
            page.click('#dlSheetPdfBtn')
        path = '/tmp/idphoto-sheet.pdf'
        dl.value.save_as(path)
        pdf = open(path, 'rb').read()
        check(pdf.startswith(b'%PDF-1.4'), 'sheet PDF header')
        check(b'/MediaBox [0 0 288.00 432.00]' in pdf, 'sheet PDF exact 4R size')
        with page.expect_download() as dl:
            page.click('#dlSheetJpegBtn')
        path = '/tmp/idphoto-sheet.jpg'
        dl.value.save_as(path)
        with Image.open(path) as im:
            check(im.size == (1200, 1800), f'sheet JPEG px {im.size}')

        # Language switch x3
        for lang, needle in [('zh-CN', '一影即证 PhotoCert Studio by LightSalt'), ('en', 'PhotoCert Studio by LightSalt'),
                             ('zh-Hant', '一影即證 PhotoCert Studio by LightSalt')]:
            page.select_option('#langSel', lang)
            page.wait_for_timeout(300)
            check(needle in page.locator('h1').inner_text(), f'lang {lang}')

        # Advanced mode visible
        page.click('#modeAdvancedBtn')
        page.wait_for_timeout(300)
        check(page.locator('#advancedPanel').is_visible(), 'advanced panel')
        check(page.locator('#specTable tr').count() >= 11, 'spec database rows')
        page.screenshot(path=os.path.join(SHOTS, 'desktop-advanced.png'))

        # No external requests (photo never leaves device)
        check(not external, f'no external requests {external[:3]}')

        # Offline reload via service worker
        page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        page.wait_for_timeout(1200)
        ctx.set_offline(True)
        page.reload()
        page.wait_for_timeout(800)
        check(page.locator('h1').is_visible(), 'offline reload works')
        ctx.set_offline(False)
        browser.close()
    httpd.shutdown()

    failed = [n for ok_, n in results if not ok_]
    print(f'\n{len(results) - len(failed)} passed, {len(failed)} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
