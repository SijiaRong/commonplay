const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DEMO_URL||'http://127.0.0.1:8895/';

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>{
    window.__motionAudit={state:null,pose:null,course:null,history:[]};
    const a=window.__motionAudit;
    document.addEventListener('bubbleport-course',e=>a.course=e.detail);
    document.addEventListener('bubbleport-state',e=>{a.state=e.detail;a.history.push({...e.detail,pose:a.pose});if(a.history.length>6000)a.history.shift()});
    document.addEventListener('bubbleport-pose',e=>a.pose=e.detail);
  });
  try{
    const url=new URL(base);url.searchParams.set('audit','1');url.searchParams.set('seed','20261108');
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!document.querySelector('#game-loading'),null,{timeout:60000});
    await page.locator('#go').tap();
    await page.waitForFunction(()=>window.__motionAudit.state?.phase==='race'&&window.__motionAudit.state.grounded,null,{timeout:30000});
    const cdp=await context.newCDPSession(page);
    let finger=0;
    const stick=async(x,y)=>{
      if(!finger){finger=1;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:85,y:580,id:1}]})}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:85+x*65,y:580+y*65,id:1}]});
    };
    const release=async()=>{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});finger=0};
    const read=()=>page.evaluate(()=>{const {history,...a}=window.__motionAudit;return a});
    const initial=(await read()).state;
    await stick(0,-1);await page.waitForTimeout(1100);await release();
    const ahead=(await read()).state;
    assert(ahead.z>initial.z+3,'pushing the stick forward must advance');
    await stick(0,1);await page.waitForTimeout(1000);await release();
    const back=(await read()).state;
    assert(back.z<ahead.z-3&&back.vz<-.5,'pulling down must brake and move backward');
    // Follow the visible track with the same touch stick a player uses. The
    // audit copies supply observations only: no teleport, speed or state writes.
    const slides=(await read()).course.pieces.filter(p=>['shortSlide','curvedSlide'].includes(p.name));
    const deadline=Date.now()+90000,screenshots=new Set();
    let nextJump=0;
    while(Date.now()<deadline){
      const a=await read(),s=a.state,p=a.course.path;
      if(s.s>slides[slides.length-1].s1+4)break;
      assert.equal(s.tp,initial.tp,'normal approach must not respawn');
      const i=Math.min(s.sample+4,p.s.length-1),dx=p.x[i]-s.x,dz=p.z[i]-s.z,d=Math.hypot(dx,dz)||1;
      const h=a.pose.heading,f=(dx*Math.sin(h)+dz*Math.cos(h))/d,r=(-dx*Math.cos(h)+dz*Math.sin(h))/d;
      await stick(r,-f);
      // Jump the low hurdles on the approach, then land before the chute.
      const piece=a.course.pieces.find(p=>s.s>=p.s0&&s.s<p.s1);
      if(slides.some(p=>p.name===piece?.name)&&a.pose.action==='Slide'&&!screenshots.has(piece.name)){
        await page.screenshot({path:'/tmp/bubbleport-lite-'+piece.name+'.png'});screenshots.add(piece.name);
      }
      if(piece?.name==='hurdleDeck'&&s.grounded&&Date.now()>nextJump){
        await page.locator('.mobile-actions [data-key="Space"]').tap();nextJump=Date.now()+850;
      }
      await page.waitForTimeout(80);
    }
    await release();
    const a=await page.evaluate(()=>window.__motionAudit),results=[];
    for(const slide of slides){
      const inside=a.history.filter(s=>s.phase==='race'&&s.s>=slide.s0&&s.s<slide.s1);
      assert(a.state.s>slide.s1,'touch controls must reach and leave '+slide.name);
      const first=inside.find(s=>s.sliding),seated=inside.find(s=>s.pose?.action==='Slide'&&s.pose.seat>.9);
      assert(first&&first.s<slide.s0+.15*(slide.s1-slide.s0),slide.name+' must trigger in the first 15%');
      assert(seated&&seated.s<slide.s0+.5*(slide.s1-slide.s0),slide.name+' seated animation must begin before the midpoint');
      const fraction=inside.filter(s=>s.sliding).length/inside.length;
      assert(fraction>.75,slide.name+' must remain stable through most of the chute');
      results.push({name:slide.name,firstSlideFraction:(first.s-slide.s0)/(slide.s1-slide.s0),firstSeatedFraction:(seated.s-slide.s0)/(slide.s1-slide.s0),slidingFraction:fraction});
    }
    await page.screenshot({path:'/tmp/bubbleport-lite-movement.png'});
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',touchForwardBackward:true,slides:results,noRespawn:true,errors},null,2));
  }catch(e){
    const fs=require('node:fs');fs.writeFileSync('/tmp/bubbleport-lite-movement-failure.json',JSON.stringify(await page.evaluate(()=>window.__motionAudit),null,2));
    await page.screenshot({path:'/tmp/bubbleport-lite-movement-failure.png'});throw e;
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
