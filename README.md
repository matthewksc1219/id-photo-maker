# 一影即證 PhotoCert Studio by LightSalt v1.1.2

> 名稱「一影即證 PhotoCert Studio by LightSalt」（中文主名「一影即證」）已做快速網上查核，未見完全同名同類產品；唔係法律查冊，正式採用前仍要查香港商標、域名同社交帳號。公開試點連結已部署（Cloudflare Pages 免費方案）。

喺自己部機整證件相嘅免費 WebApp（PWA）：裁切對位、換純色背景、規格檢查、列印排版。**相片全程喺你部裝置處理，唔上傳、唔儲存**，無帳號、無水印。冇廣告版、免費、任何人都可以用，全部功能開放。

[简体中文](README.zh-CN.md) · [English](README.en.md)

## 點用
1. **揀用途**：特區護照（沖印／網上申請分開）、回鄉證（沖印／數碼）、國際駕駛許可證、香港簽證、一般尺寸。
2. **影相／揀相**：企喺白牆前面影正面相，或者由相簿揀。
3. **對位同下載**：拖動對準頭頂／下顎輔助線，睇規格檢查，下載單張或者列印排版（4R／3R／5R／A4，PDF 實際尺寸，附 50 毫米校準尺）。

加入主畫面：iPhone 用 Safari「分享 → 加入主畫面」；Android 用 Chrome 選單「安裝應用程式」。首次開啟需要網絡，之後離線可用。

## 重要誠實提示
- 香港身份證一般喺人事登記處現場拍攝，唔使自己帶相。
- 回鄉證必須經檢測系統合格並附**合格檢測回執**先受理；本工具出唔到回執、唔保證受理。
- 換背景適合淨色背景，複雜背景同髮絲邊緣可能唔完美；部分機關唔接受經軟件改背景嘅相，**白牆原拍最穩陣**。
- 規格檢查只量度工具量度到嘅項目，係咪受理由有關機關決定。
- 唔加入 AI Agent Key：外部 AI 要上傳人臉證件相，會破壞「唔上傳」承諾；所有功能本機完成，無 Key 就係完整版。

## 雙模式與無障礙
一般模式三步大卡；進階模式有自訂尺寸 mm/DPI、背景色同容差、修邊筆刷、光線微調、批量多尺寸匯出、排版參數、規格資料庫連官方連結。繁體（預設）／簡體／英文即時切換；字體三檔、高對比、減少動畫、鍵盤操作、螢幕閱讀器標籤、廣東話朗讀（裝置支援時）。

## 冇廣告版
本工具係冇廣告版、免費、任何人都可以用：唔賣廣告、冇預留廣告位、冇付費開關，亦冇付費牆鎖功能；一般模式同進階模式全部開放。冇第三方廣告 script、冇追蹤、冇外連。

## 私隱
零後端、零第三方 CDN。相片只喺瀏覽器 Canvas 處理，唔儲存；匯出經畫布重繪，自動剔除 EXIF 位置等資料。只有顯示設定（語言、模式、字體、高對比、減少動畫等）存喺裝置 localStorage。詳見 [docs/PRIVACY.md](docs/PRIVACY.md)。

## 開發
```bash
node tests/run-tests.js          # 單元測試
NODE_PATH=<jsdom所在node_modules> node tests/dom_test.js  # jsdom DOM 測試
python3 tests/browser_test.py    # Playwright 瀏覽器實測（需先安裝 chromium）
python3 scripts/automate.py      # 測試 → 三語檢查 → 密鑰掃描 → 打包 zip + SHA-256
python3 -m http.server 8000      # 本地試用
```

文件：[產品比較](docs/PRODUCT_COMPARISON.md) · [平台建議](docs/PLATFORM_RECOMMENDATION.md) · [私隱說明](docs/PRIVACY.md) · [規格來源](docs/SPEC_SOURCES.md)

授權：MIT（見 LICENSE）。規格查核日期 2026-12-19，以機關最新公布為準。
