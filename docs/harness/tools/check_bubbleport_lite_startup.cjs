const assert=require('node:assert/strict');
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DEMO_URL||'http://127.0.0.1:8895/';

function legacy(){
  for(const proto of [Array.prototype,String.prototype,Object.getPrototypeOf(Uint8Array.prototype)])
    Object.defineProperty(proto,'at',{value:undefined,writable:true,configurable:true});
  Object.defineProperty(Object,'hasOwn',{value:undefined,writable:true,configurable:true});
  if(window.HTMLDialogElement)Object.defineProperty(HTMLDialogElement.prototype,'showModal',{value:undefined,writable:true,configurable:true});
}
async function pageFor(browser){
  const context=await browser.newContext({...devices['iPhone 13']});
  const page=await context.newPage();page.setDefaultTimeout(90000);
  await page.addInitScript(()=>{window.__startupState=null;document.addEventListener('bubbleport-state',e=>window.__startupState=e.detail)});
  return {context,page};
}
async function ready(page){
  await page.goto(new URL('?audit=1',base).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!document.querySelector('#game-loading')||document.querySelector('#game-loading p')?.textContent.includes('未能启动'));
  if(await page.locator('#game-loading').count())throw Error(await page.locator('#loading-detail').textContent());
}
(async()=>{
  const results=[];
  for(const [name,engine,options] of [['chromium',chromium,{channel:'chrome',headless:true}],['webkit',webkit,{headless:true}]]){
    const browser=await engine.launch(options);
    try{
      const {context,page}=await pageFor(browser),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await context.addInitScript(legacy);
      const started=Date.now();await ready(page);
      const readyMs=Date.now()-started;
      await page.locator('#open-settings').tap();
      assert.equal(await page.locator('#appearance').getAttribute('open'),'');
      await page.locator('#appearance [data-close]').tap();
      await page.locator('#go').tap();
      await page.waitForFunction(()=>window.__startupState?.phase==='race'&&window.__startupState.grounded);
      const z=await page.evaluate(()=>window.__startupState.z);
      await page.keyboard.down('KeyW');await page.waitForTimeout(1100);await page.keyboard.up('KeyW');
      const ahead=await page.evaluate(()=>window.__startupState.z);assert(ahead>z+3);
      await page.keyboard.down('KeyS');await page.waitForTimeout(1000);await page.keyboard.up('KeyS');
      assert((await page.evaluate(()=>window.__startupState.z))<ahead-2,'reverse must work in '+name);
      await page.locator('.mobile-actions [data-key="Space"]').tap();
      await page.waitForTimeout(100);assert((await page.evaluate(()=>window.__startupState.vy))>1);
      assert.deepEqual(errors,[]);
      await page.screenshot({path:'/tmp/bubbleport-lite-startup-'+name+'.png'});
      results.push({engine:name,readyMs,legacyBuiltins:true,dialogFallback:true,forwardReverse:true,touchStartJump:true,errors});
      await context.close();
      if(name==='chromium'){
        const cached=await pageFor(browser);
        await cached.page.route('**/*',async route=>{
          if(!route.request().isNavigationRequest())return route.continue();
          const response=await route.fetch();
          await route.fulfill({response,body:(await response.text()).replace(/<small id="loading-detail">[^<]*<\/small>/,'')});
        });
        await ready(cached.page);await cached.context.close();
        results.push({cachedMarkupCompatible:true});
        const slow=await pageFor(browser);let release;
        const held=new Promise(resolve=>{release=resolve});
        await slow.page.route('**/app.js*',async route=>{await held;await route.continue()});
        await slow.page.goto(new URL('?audit=1',base).href,{waitUntil:'domcontentloaded'});
        await slow.page.waitForTimeout(1500);
        const percent=await slow.page.locator('#loading-percent').textContent();
        assert(Number.parseInt(percent)>0&&Number.parseInt(percent)<100,'slow engine must show real completed startup steps, not stay at 0%');
        await slow.page.screenshot({path:'/tmp/bubbleport-lite-startup-progress.png'});
        release();await slow.page.waitForFunction(()=>!document.querySelector('#game-loading'));
        await slow.context.close();
        results.push({slowProgramShowsProgress:true,heldPercent:percent});
        for(const mode of ['download','syntax']){
          const broken=await pageFor(browser);
          await broken.page.route('**/app.js*',route=>mode==='download'?route.abort('failed'):route.fulfill({status:200,contentType:'application/javascript',body:'class Broken {'}));
          await broken.page.goto(base,{waitUntil:'domcontentloaded'});
          await broken.page.locator('[data-reload]').waitFor({state:'visible'});
          assert((await broken.page.locator('#game-loading p').textContent()).includes('未能启动'));
          assert((await broken.page.locator('#loading-detail').textContent()).length>0);
          await broken.page.screenshot({path:'/tmp/bubbleport-lite-startup-'+mode+'-error.png'});
          await broken.page.unroute('**/app.js*');
          await broken.page.locator('[data-reload]').click();
          await broken.page.waitForFunction(()=>!document.querySelector('#game-loading'));
          await broken.context.close();results.push({failure:mode,visibleReasonAndRetry:true,recoveredAfterRetry:true});
        }
      }
    }finally{await browser.close()}
  }
  console.log(JSON.stringify({result:'PASS',cases:results},null,2));
})().catch(e=>{console.error(e);process.exit(1)});
