# PhotoCert Studio by LightSalt v1.1.2

> The name "PhotoCert Studio by LightSalt" (Chinese main name: 一影即證) passed a quick web check with no exact same-name product found; this is not a legal trademark search — check Hong Kong trademarks, domains and social accounts before formal adoption. A public pilot link is deployed (Cloudflare Pages free plan).

A free WebApp (PWA) that makes ID photos on your own device: crop and align, replace the background with a plain colour, check the spec, and lay out print sheets. **Photos are processed entirely on your device — never uploaded or stored.** No account, no watermark. Ad-free, free of charge, and open for everyone to use, with all features open.

[繁體中文](README.md) · [简体中文](README.zh-CN.md)

## How to use
1. **Choose purpose**: HKSAR passport (print / online application, exported separately), Home Return Permit (print / digital), International Driving Permit, Hong Kong visa, general sizes.
2. **Take / pick a photo**: stand in front of a white wall, or choose from your album.
3. **Align & download**: line the crown and chin up with the guides, review the spec check, download a single photo or a print sheet (4R / 3R / 5R / A4, exact-size PDF with a 50 mm calibration ruler).

Add to Home Screen: iPhone Safari Share → Add to Home Screen; Android Chrome menu → Install app. First open needs a network; afterwards it works offline.

## Honest limitations
- HKID photos are normally taken at the registration office — you do not need to bring one.
- A Home Return Permit photo must pass the detection system and come with a **passed detection receipt**; this tool cannot issue a receipt and cannot guarantee acceptance.
- Background replacement suits plain backgrounds; complex backgrounds and hair edges may be imperfect. Some authorities reject software-altered backgrounds — **an original white-wall photo is safest**.
- The spec check only measures what the tool can measure; acceptance is decided by the authority.
- No AI Agent Key: external AI would require uploading your face photo, breaking the no-upload promise. Everything runs locally; the no-key version is the full version.

## Modes and accessibility
Simple mode is three large steps; Advanced mode adds custom mm/DPI sizes, background colour and tolerance, edge brush, light adjustment, batch multi-size export, sheet parameters, and a spec database with official links. Traditional Chinese (default) / Simplified Chinese / English switch instantly; three font sizes, high contrast, reduced motion, keyboard operation, screen-reader labels, Cantonese read-aloud where supported.

## Ad-free version
This is an ad-free version, free of charge and open for everyone to use: no advertising is sold, no ad slots are reserved, there is no paid switch and no paywall locking features; Simple and Advanced modes are fully open. No third-party ad script, no tracking, no external connection.

## Privacy
No backend, no third-party CDN. Photos are handled only in browser Canvas and never stored; exports are redrawn on canvas, stripping EXIF location data. Only display settings (language, mode, font, high contrast, reduced motion, etc.) persist in localStorage. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Development
```bash
node tests/run-tests.js
NODE_PATH=<node_modules containing jsdom> node tests/dom_test.js
python3 tests/browser_test.py
python3 scripts/automate.py
python3 -m http.server 8000
```

License: MIT (see LICENSE). Specs checked 2026-12-19; follow the authority's latest announcement.
