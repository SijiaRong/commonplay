const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DEMO_URL||'http://127.0.0.1:8895/';
const shots=process.env.SHOT_DIR||'';

// Standard-mapping gamepads the page reads through navigator.getGamepads().
function fakePads(){
  const pads=window.__pads=[];
  window.__pad=(i,patch)=>{
    pads[i]??={index:i,id:'Test pad '+(i+1),connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    const pad=pads[i];
    if(patch.axes)pad.axes=patch.axes;
    for(const [b,on] of Object.entries(patch.buttons||{}))pad.buttons[b]={pressed:on,value:on?1:0};
    if('connected' in patch)pad.connected=patch.connected;
  };
  navigator.getGamepads=()=>pads.map(p=>p&&p.connected?{...p,axes:[...p.axes],buttons:p.buttons.map(b=>({...b}))}:null);
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  await context.addInitScript(fakePads);
  const page=await context.newPage();page.setDefaultTimeout(90000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,name+'.png')})}};
  const press=async(i,button)=>{
    await page.evaluate(([i,b])=>window.__pad(i,{buttons:{[b]:true}}),[i,button]);await page.waitForTimeout(120);
    await page.evaluate(([i,b])=>window.__pad(i,{buttons:{[b]:false}}),[i,button]);await page.waitForTimeout(120);
  };
  const audit=()=>page.evaluate(()=>window.__localAudit());
  try{
    // The single-player start screen links to the local mode.
    const solo=new URL(base);
    await page.goto(solo.href);
    await page.waitForFunction(()=>!document.querySelector('#game-loading'));
    assert(await page.locator('#local-mode').isVisible());
    const url=new URL(base);url.searchParams.set('mode','local');url.searchParams.set('audit','1');
    await page.locator('#local-mode').click();
    await page.waitForURL(u=>u.searchParams.get('mode')==='local');
    await page.goto(url.href);
    await page.waitForFunction(()=>!document.querySelector('#game-loading')&&window.__localAudit);
    assert.equal((await audit()).mode,'lobby');
    assert((await page.locator('#local-lobby').textContent()).includes('未检测到手柄'));
    await shot('local-lobby-empty');

    // Four pads join; a second A press from a seated pad does not take another seat.
    for(const i of [0,1,2,3])await page.evaluate(i=>window.__pad(i,{}),i);
    for(const i of [0,1,2,3])await press(i,0);
    await press(0,0);
    assert.deepEqual((await audit()).seats,[0,1,2,3]);
    // B leaves and the seats close up; A rejoins at the end.
    await press(1,1);
    assert.deepEqual((await audit()).seats,[0,2,3]);
    await press(1,0);
    assert.deepEqual((await audit()).seats,[0,2,3,1]);
    await shot('local-lobby-four');

    await press(2,9);
    await page.waitForFunction(()=>window.__localAudit().mode==='race');
    let a=await audit();
    assert.equal(a.state.players.length,4);
    assert.equal(await page.locator('.local-frame').count(),4);
    await page.waitForFunction(()=>window.__localAudit().state.phase==='race',null,{timeout:180000});
    await page.waitForTimeout(400);
    const start=(await audit()).state.players;
    // Seat order: P1 pad0, P2 pad2, P3 pad3, P4 pad1. P1–P3 run forward, P4 stays.
    for(const i of [0,2,3])await page.evaluate(i=>window.__pad(i,{axes:[0,-1,0,0]}),i);
    await page.waitForTimeout(1500);
    await shot('local-race-four');
    const moved=(await audit()).state.players;
    const dist=i=>Math.hypot(moved[i].x-start[i].x,moved[i].z-start[i].z);
    for(const i of [0,1,2])assert(dist(i)>3,'P'+(i+1)+' must run: '+dist(i));
    assert(dist(3)<1.5,'P4 has no input: '+dist(3));
    // Jump on P4.
    await page.evaluate(()=>window.__pad(1,{buttons:{0:true}}));
    await page.waitForFunction(()=>window.__localAudit().state.players[3].vy>1);
    await page.evaluate(()=>window.__pad(1,{buttons:{0:false}}));

    // Start pauses and resumes the race.
    await press(0,9);
    assert(await page.locator('#local-paused').isVisible());
    const t0=(await audit()).state.tick;await page.waitForTimeout(400);
    assert.equal((await audit()).state.tick,t0,'paused');
    await press(0,9);
    await page.waitForTimeout(300);
    assert((await audit()).state.tick>t0,'resumed');

    // A disconnected pad zeroes that runner and says so.
    await page.evaluate(()=>window.__pad(2,{connected:false}));
    await page.waitForFunction(()=>[...document.querySelectorAll('.local-frame em')].some(e=>e.textContent.includes('断开')));
    await page.evaluate(()=>window.__pad(2,{connected:true}));

    // Back to the lobby (重来) and a two-player side-by-side race.
    for(const i of [0,2,3])await page.evaluate(i=>window.__pad(i,{axes:[0,0,0,0]}),i);
    await page.locator('#reset').click();
    assert.equal((await audit()).mode,'lobby');
    await press(3,1);await press(1,1);
    assert.deepEqual((await audit()).seats,[0,2]);
    await page.locator('#local-lobby .mint-action').click();
    await page.waitForFunction(()=>window.__localAudit().state.phase==='race',null,{timeout:180000});
    const rects=await page.locator('.local-frame').evaluateAll(n=>n.map(e=>e.getBoundingClientRect()).map(r=>[r.x,r.y,r.width,r.height]));
    assert.deepEqual(rects,[[0,0,640,720],[640,0,640,720]]);
    await page.evaluate(()=>{window.__pad(0,{axes:[0,-1,0,0]});window.__pad(2,{axes:[.6,-1,0,0]})});
    await page.waitForTimeout(1200);
    await shot('local-race-two');
    const fps=await page.evaluate(()=>new Promise(r=>{let n=0;const t=performance.now();const f=()=>{n++;if(performance.now()-t<1000)requestAnimationFrame(f);else r(n)};requestAnimationFrame(f)}));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',lobby:true,join:'A',leave:'B',start:'Start',fourWay:true,twoWay:'side-by-side',pause:true,disconnect:true,headlessFps:fps},null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
