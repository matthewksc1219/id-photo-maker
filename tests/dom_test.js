/* IdPhotoMaker DOM tests (jsdom) — UI wiring incl. demo ad slots.
   Usage: NODE_PATH=<node_modules containing jsdom> node tests/dom_test.js */
const fs=require('fs'), path=require('path');
let JSDOM;
try { ({JSDOM}=require('jsdom')); }
catch(e){ ({JSDOM}=require(process.env.JSDOM_PATH || 'jsdom')); }
const ROOT=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
let pass=0,fail=0; const ok=(c,n)=>{c?pass++:(fail++,console.log('FAIL',n))};
const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'outside-only',pretendToBeVisual:true,
 beforeParse(window){
   const ctxStub=()=>new Proxy({canvas:null,measureText:()=>({width:10}),
     getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),
     createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h})},
     {get:(o,k)=>k in o?o[k]:(()=>{}), set:()=>true});
   window.HTMLCanvasElement.prototype.getContext=ctxStub;
   window.HTMLCanvasElement.prototype.toBlob=function(cb,type){cb(new window.Blob([new Uint8Array([255,216,255,217])],{type:type||'image/jpeg'}))};
   window.scrollTo=()=>{};
   window.URL.createObjectURL=()=>'blob:mock'; window.URL.revokeObjectURL=()=>{};
 }});
const w=dom.window;
for(const f of ['js/core.js','js/i18n.js','js/app.js']) w.eval(fs.readFileSync(path.join(ROOT,f),'utf8'));
const d=w.document;
ok(d.querySelectorAll('.preset-card').length===11,'11 preset cards');
ok(d.querySelector('h1').textContent.includes('一影即證'),'default zh-Hant');
ok(d.getElementById('panel1').hidden===false,'panel1 visible');
// receipt warning
d.querySelector('[data-preset="home-return-print"]').click();
ok(d.getElementById('receiptWarn').hidden===false,'receipt warn shows');
ok(d.getElementById('receiptWarn').textContent.includes('回執'),'receipt warn text');
d.querySelector('[data-preset="hk-passport-print"]').click();
ok(d.getElementById('receiptWarn').hidden===true,'receipt warn hides');
ok(d.getElementById('dlDigitalBtn').hidden===false,'digital counterpart button');
// steps
d.getElementById('toStep2').click();
ok(d.getElementById('panel2').hidden===false,'step2');
d.getElementById('toStep3').click(); // no photo -> stays, message
ok(d.getElementById('photoMsg').textContent.length>0,'no-photo message');
// fake image load via hook
const img={naturalWidth:900,naturalHeight:1200};
w.__idPhoto.state.img=img; w.__idPhoto.goStep(3);
ok(d.getElementById('panel3').hidden===false,'step3 with photo');
ok(/^\d+\.\d$/.test(d.getElementById('headMm').textContent),'head mm '+d.getElementById('headMm').textContent);
ok(d.getElementById('sheetCount').textContent==='4','4R sheet count 4');
// language switch
const sel=d.getElementById('langSel');
for(const [lang,needle] of [['zh-CN','一影即证 PhotoCert Studio by LightSalt'],['en','PhotoCert Studio by LightSalt'],['zh-Hant','一影即證 PhotoCert Studio by LightSalt']]){
  sel.value=lang; sel.dispatchEvent(new w.Event('change'));
  ok(d.querySelector('h1').textContent.includes(needle),'lang '+lang);
}
// advanced
d.getElementById('modeAdvancedBtn').click();
ok(d.getElementById('advancedPanel').hidden===false,'advanced panel');
ok(d.querySelectorAll('#specTable tbody tr').length===11,'spec rows');
ok(d.querySelectorAll('#batchList input').length===11,'batch options');
// bg replace toggle (mask compute with stub canvas)
const radio=d.querySelector('input[name="bgMode"][value="replace"]');
radio.checked=true; radio.dispatchEvent(new w.Event('change'));
ok(d.getElementById('bgOptions').hidden===false,'bg options show');
ok(w.__idPhoto.state.maskReady===true,'mask computed');

// --- demo ad slots + paid switch (v1.1.0) ---
const slots=[...d.querySelectorAll('.ad-slot')];
ok(slots.length===2,'two ad slots (completion + footer)');
ok(slots.every(el=>el.hidden===false),'ad slots visible in free normal mode');
ok(slots.every(el=>el.querySelector('.ad-label').textContent.includes('示範位')),'ad slots labelled demo zh-Hant');
ok(slots.every(el=>!el.querySelector('a')&&!el.querySelector('iframe')&&!el.querySelector('script')),'ad slots have no link/iframe/script');
const saved=()=>JSON.parse(w.localStorage.getItem('idphoto-settings')||'{}');
// close -> all hidden + persisted + restore offered
slots[0].querySelector('.ad-close').click();
ok(slots.every(el=>el.hidden===true),'close hides all ad slots');
ok(saved().adClosed===true,'adClosed persisted');
ok(d.getElementById('adRestoreBtn').hidden===false,'restore button offered');
d.getElementById('adRestoreBtn').click();
ok(slots.every(el=>el.hidden===false),'restore shows ad slots again');
ok(saved().adClosed===false,'adClosed cleared persisted');
// paid switch -> hide all + persisted, off -> back
const paid=d.getElementById('paidChk');
paid.click();
ok(slots.every(el=>el.hidden===true),'paid switch hides all ad slots');
ok(saved().paid===true,'paid persisted');
paid.click();
ok(slots.every(el=>el.hidden===false),'paid off shows ad slots again');
// accessibility modes auto-hide
const fontSel=d.getElementById('fontSel');
fontSel.value='large'; fontSel.dispatchEvent(new w.Event('change'));
ok(slots.every(el=>el.hidden===true),'large font hides ad slots');
fontSel.value='normal'; fontSel.dispatchEvent(new w.Event('change'));
ok(slots.every(el=>el.hidden===false),'normal font shows ad slots again');
const contrast=d.getElementById('contrastChk'); contrast.click();
ok(slots.every(el=>el.hidden===true),'high contrast hides ad slots');
contrast.click();
const motion=d.getElementById('motionChk'); motion.click();
ok(slots.every(el=>el.hidden===true),'reduce motion hides ad slots');
motion.click();
ok(slots.every(el=>el.hidden===false),'accessibility modes off shows ad slots');
// ad label follows language
sel.value='en'; sel.dispatchEvent(new w.Event('change'));
ok(slots[0].querySelector('.ad-label').textContent.includes('demo'),'ad label English');
sel.value='zh-Hant'; sel.dispatchEvent(new w.Event('change'));

// font/contrast settings persist
const font=d.getElementById('fontSel'); font.value='xl'; font.dispatchEvent(new w.Event('change'));
ok(d.documentElement.dataset.font==='xl','font xl');
ok(JSON.parse(w.localStorage.getItem('idphoto-settings')).font==='xl','settings persisted');
console.log(`\nDOM smoke: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
