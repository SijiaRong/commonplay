const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DEMO_URL||'http://127.0.0.1:8894/';

// Observe the actual GPU allocations/uploads while driving the public game UI.
// Reading image.width alone missed the original immutable-storage failure.
function observeUploads(){
  window.__textureAudit={uploads:[],overflows:[]};
  const states=new WeakMap(),p=WebGL2RenderingContext.prototype;
  const state=gl=>{if(!states.has(gl))states.set(gl,{unit:0,bound:new Map(),sizes:new WeakMap()});return states.get(gl)};
  const target=(gl,t)=>t>=gl.TEXTURE_CUBE_MAP_POSITIVE_X&&t<=gl.TEXTURE_CUBE_MAP_NEGATIVE_Z?gl.TEXTURE_CUBE_MAP:t;
  const bound=(gl,t)=>{const s=state(gl);return s.bound.get(s.unit+':'+target(gl,t))};
  for(const name of ['activeTexture','bindTexture','texStorage2D','texImage2D','texSubImage2D']){
    const original=p[name];
    p[name]=function(...a){
      const s=state(this);
      if(name==='activeTexture')s.unit=a[0];
      if(name==='bindTexture')s.bound.set(s.unit+':'+a[0],a[1]);
      if(name==='texStorage2D'&&bound(this,a[0]))s.sizes.set(bound(this,a[0]),[a[3],a[4]]);
      if(name==='texImage2D'&&a[1]===0&&bound(this,a[0])){
        const image=a.at(-1),size=typeof a[3]==='number'?[a[3],a[4]]:[image?.width,image?.height];
        if(size[0])s.sizes.set(bound(this,a[0]),size);
      }
      if(name==='texSubImage2D'){
        const image=a.at(-1),size=s.sizes.get(bound(this,a[0]));
        const width=image?.width||(a.length>=9?a[4]:0),height=image?.height||(a.length>=9?a[5]:0);
        if(width&&size){
          const entry={width,height,allocated:size,url:image?.currentSrc||image?.src||'',target:target(this,a[0])};
          window.__textureAudit.uploads.push(entry);
          if(a[2]+width>Math.max(1,size[0]>>a[1])||a[3]+height>Math.max(1,size[1]>>a[1]))window.__textureAudit.overflows.push(entry);
        }
      }
      return original.apply(this,a);
    };
  }
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[],gpuWarnings=[];
  try{
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    await context.addInitScript(observeUploads);
    const page=await context.newPage();page.setDefaultTimeout(90000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(/GL_INVALID|glTexSubImage|INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text()))gpuWarnings.push(m.text())});
    let release;const held=new Promise(resolve=>{release=resolve});
    await page.route('**/startup/full/*',async route=>{await held;await route.continue()});
    const url=new URL(base);url.searchParams.set('fps','1');url.searchParams.set('seed','20261108');
    await page.goto(url.href);
    await page.waitForFunction(()=>!document.querySelector('#game-loading')&&!document.querySelector('#go').disabled);
    const startedBeforeFull=true;
    release();
    await page.waitForFunction(()=>{
      const uploads=window.__textureAudit.uploads;
      return ['teddy-0.webp','runway-0.webp','runway-1.webp','ivory-enamel/basecolor.jpg'].every(name=>
        uploads.some(u=>u.url.endsWith(name)&&u.width>=1024&&u.width===u.allocated[0]&&u.height===u.allocated[1]));
    });
    await page.waitForTimeout(12000);
    const autoMeter=await page.locator('#render-meter').textContent();
    const sceneSize=autoMeter.match(/fps · (\d+)×(\d+)/);
    assert(sceneSize&&Number(sceneSize[1])>=2880&&Number(sceneSize[2])>=1620,'default clarity must retain original Retina density: '+autoMeter);
    const firstAudit=await page.evaluate(()=>({overflows:window.__textureAudit.overflows,
      full:window.__textureAudit.uploads.filter(u=>/startup\/full\/|ivory-enamel\/basecolor.jpg/.test(u.url))}));
    assert.deepEqual(firstAudit.overflows,[],'first-load GPU storage must fit every upload');
    async function select(mode){
      await page.locator('#open-settings').click();
      await page.locator('#render-priority').selectOption(mode);
      await page.locator('#appearance [data-close]').click();
    }
    await select('native');
    await page.waitForFunction(()=>/3840×2160.*原生/.test(document.querySelector('#render-meter')?.textContent));
    const nativeMeter=await page.locator('#render-meter').textContent();
    await select('performance');
    await page.reload();
    await page.waitForFunction(()=>!document.querySelector('#game-loading')&&!document.querySelector('#go').disabled);
    await page.locator('#open-settings').click();
    assert.equal(await page.locator('#render-priority').inputValue(),'performance','selection must survive reload');
    await page.locator('#render-priority').selectOption('clarity');
    await page.locator('#appearance [data-close]').click();
    await page.locator('#go').click();
    await page.waitForFunction(()=>document.querySelector('#launch').hidden);
    await page.keyboard.down('KeyW');await page.waitForTimeout(1200);await page.keyboard.up('KeyW');
    const audit=await page.evaluate(()=>({overflows:window.__textureAudit.overflows,full:window.__textureAudit.uploads.filter(u=>/startup\/full\/|ivory-enamel\/basecolor.jpg/.test(u.url))}));
    assert.deepEqual(audit.overflows,[],'GPU storage must fit every upload');
    assert.deepEqual(gpuWarnings,[],'no rejected high-resolution uploads');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',startedBeforeFull,autoMeter,nativeMeter,persistedMode:true,fullUploads:firstAudit.full.length,gpuWarnings,errors},null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
