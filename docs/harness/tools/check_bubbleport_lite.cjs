const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DEMO_URL||'http://127.0.0.1:8895/';

function instrument(){
  window.__liteAudit={state:null,calls:[],phases:[],progress:[]};
  const a=window.__liteAudit;
  document.addEventListener('bubbleport-state',e=>{a.state=e.detail;if(a.phases[a.phases.length-1]!==e.detail.phase)a.phases.push(e.detail.phase)});
  new MutationObserver(()=>{const p=document.querySelector('#loading-percent')?.value;if(p&&a.progress[a.progress.length-1]!==p)a.progress.push(p)}).observe(document,{subtree:true,childList:true,characterData:true});
  for(const name of ['fetch','XMLHttpRequest','WebSocket','Worker','SharedWorker','EventSource']){
    window[name]=function(){a.calls.push(name);throw Error('Forbidden API: '+name)};
  }
  for(const name of ['compile','compileStreaming','instantiate','instantiateStreaming'])WebAssembly[name]=function(){a.calls.push('WASM');throw Error('Forbidden WASM')};
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[],gpuWarnings=[],network=[];
  async function open(mobile){
    const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1280,height:800},deviceScaleFactor:2});
    await context.addInitScript(instrument);
    const page=await context.newPage();page.setDefaultTimeout(60000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(/GL_INVALID|glTexSubImage|INVALID_FRAMEBUFFER/.test(m.text()))gpuWarnings.push(m.text())});
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    const url=new URL(base);url.searchParams.set('audit','1');url.searchParams.set('fps','1');
    const start=Date.now();await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!document.querySelector('#game-loading')||document.querySelector('#game-loading p')?.textContent.includes('未能启动'));
    assert.equal(await page.locator('#game-loading').count(),0,'usable frame must replace loading screen');
    assert.equal(await page.locator('header nav button').count(),2);
    assert.equal(await page.locator('a,#party-help,#character-picker,#starter-reveal,[data-key="KeyE"],[data-key="KeyR"]').count(),0);
    assert((await page.locator('#section').textContent()).includes('玩具门廊'));
    assert.equal(await page.locator('#character-name').textContent(),'缝线小熊');
    return {context,page,readyMs:Date.now()-start};
  }
  try{
    const desktop=await open(false),p=desktop.page;
    await p.locator('#open-settings').click();
    assert.equal(await p.locator('#render-priority').inputValue(),'clarity');
    assert.equal(await p.locator('[data-pack],#lamp-bright').count(),0);
    await p.locator('#render-priority').selectOption('native');
    await p.locator('#appearance [data-close]').click();
    await p.waitForFunction(()=>/2560×1600.*原生/.test(document.querySelector('#render-meter')?.textContent));
    await p.locator('#go').click();
    await p.waitForFunction(()=>window.__liteAudit.state?.phase==='race'&&window.__liteAudit.state.grounded);
    await p.waitForFunction(()=>!!window.__bubbleportLiteScenery);
    const before=await p.evaluate(()=>window.__liteAudit.state);
    await desktop.context.setOffline(true);
    await p.keyboard.down('KeyW');await p.waitForTimeout(850);
    await p.keyboard.down('KeyD');await p.waitForTimeout(400);await p.keyboard.up('KeyD');await p.keyboard.up('KeyW');
    const moved=await p.evaluate(()=>window.__liteAudit.state);
    assert(Math.hypot(moved.x-before.x,moved.z-before.z)>2,'W must accelerate');
    assert(Math.abs(moved.x-before.x)>.2,'D must steer');
    await p.keyboard.down('KeyS');await p.waitForTimeout(1000);await p.keyboard.up('KeyS');
    assert((await p.evaluate(()=>window.__liteAudit.state.z))<moved.z-2,'S must brake and reverse');
    await p.waitForFunction(()=>window.__liteAudit.state.grounded);
    await p.keyboard.down('Space');await p.waitForTimeout(120);await p.keyboard.up('Space');
    assert((await p.evaluate(()=>window.__liteAudit.state.vy))>1,'jump must launch the rider');
    await p.keyboard.press('KeyE');await p.keyboard.press('ShiftLeft');
    await p.waitForTimeout(2000);
    let audit=await p.evaluate(()=>window.__liteAudit);
    assert.equal(audit.state.ability,'');assert.equal(audit.state.awarded,null);assert(!audit.phases.some(p=>['draft','starter'].includes(p)));
    assert.deepEqual(audit.calls,[]);assert.equal(audit.progress.at(-1),'100%');assert(audit.progress.length>3);
    await p.keyboard.press('Alt');
    await p.locator('#reset').click();await p.waitForFunction(()=>window.__liteAudit.state?.phase==='ready');
    await p.screenshot({path:'/tmp/bubbleport-lite-desktop.png'});
    await desktop.context.close();

    const mobile=await open(true),phone=mobile.page;
    await phone.locator('#go').tap();
    await phone.waitForFunction(()=>window.__liteAudit.state?.phase==='race'&&window.__liteAudit.state.grounded);
    assert.equal(await phone.locator('.mobile-actions button').count(),1);
    assert.equal(await phone.locator('.mobile-actions button').textContent(),'跳跃');
    const initial=await phone.evaluate(()=>window.__liteAudit.state);
    const cdp=await mobile.context.newCDPSession(phone);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:85,y:580,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:100,y:500,id:1}]});
    await phone.waitForTimeout(1100);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const after=await phone.evaluate(()=>window.__liteAudit.state);
    assert(Math.hypot(after.x-initial.x,after.z-initial.z)>2,'touch stick must move the rider');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:85,y:580,id:2}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:85,y:660,id:2}]});
    await phone.waitForTimeout(1000);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert((await phone.evaluate(()=>window.__liteAudit.state.z))<after.z-2,'pulling the touch stick down must brake and reverse');
    await phone.locator('.mobile-actions [data-key="Space"]').tap();
    await phone.waitForTimeout(120);assert((await phone.evaluate(()=>window.__liteAudit.state.vy))>1,'touch jump must work');
    await phone.screenshot({path:'/tmp/bubbleport-lite-mobile.png'});
    audit=await phone.evaluate(()=>window.__liteAudit);assert.deepEqual(audit.calls,[]);
    await mobile.context.close();
    const origin=new URL(base).origin;
    assert(network.every(u=>new URL(u).origin===origin&&new URL(u).pathname.startsWith(new URL(base).pathname)),'all resources must come from this independent package');
    assert.deepEqual(errors,[]);assert.deepEqual(gpuWarnings,[]);
    console.log(JSON.stringify({result:'PASS',desktopReadyMs:desktop.readyMs,mobileReadyMs:mobile.readyMs,
      desktopAccelerationSteeringReverseJump:true,mobileStickReverseJump:true,offlinePlayAndRestart:true,
      removedMultiplayerEditorAndSkills:true,noFetchWorkerWebSocketWASM:true,gpuWarnings,errors},null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
