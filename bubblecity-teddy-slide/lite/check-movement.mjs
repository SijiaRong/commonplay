import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
import {HERE, BASE, sourcePlugin} from './build.mjs';

await build({stdin:{contents:`export {SoloSession} from '${path.join(BASE,'solo/backend.js')}';export {SlideMode} from '${path.join(BASE,'slide/ground-motion.mjs')}';export {slideInput} from '${path.join(BASE,'solo/slide-handling.js')}';`,resolveDir:HERE},
  bundle:true,plugins:[sourcePlugin()],platform:'node',format:'esm',outfile:path.join(HERE,'.cache/check-movement.mjs'),logLevel:'warning'});
const {SoloSession,SlideMode,slideInput}=await import('./.cache/check-movement.mjs');
const results=[];
function fixture(seed,index,name,speed=8,lane=0){
  const session=new SoloSession(seed);session.running=true;
  const show=session.show;show.startStage(index);show.startRace();
  const player=show.players[0],path=show.stage.path,piece=show.slidePieces.find(p=>p.name===name);
  const entry=path.s.findIndex(s=>s>=piece.s0-6),offset=path.hw[entry]*lane;player.s=path.s[entry];player.sampleIdx=entry;
  Object.assign(player.body,{x:path.x[entry]+path.tz[entry]*offset,y:path.y[entry]+player.body.r+.05,z:path.z[entry]-path.tx[entry]*offset,vx:path.tx[entry]*speed,vz:path.tz[entry]*speed});
  return {session,show,player,path,piece,offset};
}
function advance(f,btn=0,reverse=false){
  const {session,player:p,path}=f,i=Math.min(p.sampleIdx+4,path.n-1);
  const dx=path.x[i]+path.tz[i]*f.offset-p.body.x,dz=path.z[i]-path.tx[i]*f.offset-p.body.z,d=Math.hypot(dx,dz)||1;
  session.controls(reverse?-path.tx[p.sampleIdx]:dx/d,reverse?-path.tz[p.sampleIdx]:dz/d,btn);session.step();
}
for(const seed of [20261108,12,73])for(const [index,name] of [[0,'shortSlide'],[0,'curvedSlide'],[1,'saturnSlide']]){
  for(const [speed,lane] of seed===20261108?[[0,0],[8,0],[18,0],[8,-.5],[8,.25]]:[[8,0]]){
    const f=fixture(seed,index,name,speed,lane),tp=f.player.body.tp;
    let first=null,frames=0,sliding=0;
    for(let tick=0;tick<900&&f.player.s<f.piece.s1+4;tick++){
      advance(f);
      assert.equal(f.player.body.tp,tp,'slide traversal must not teleport');
      if(f.player.s>=f.piece.s0&&f.player.s<f.piece.s1){
        frames++;
        if(f.show.slideMode.sliding){sliding++;first??=(f.player.s-f.piece.s0)/(f.piece.s1-f.piece.s0)}
      }
    }
    assert(f.player.s>f.piece.s1,'must leave the chute');
    assert(first!==null&&first<=.1,`${name} late entry: ${first}`);
    assert(sliding/frames>.75,`${name} unstable slide: ${sliding}/${frames}`);
    results.push({seed,name,speed,lane,firstFraction:first,slidingFraction:sliding/frames});
  }
}
for(const name of ['shortSlide','curvedSlide','saturnSlide']){
  const f=fixture(20261108,name==='saturnSlide'?1:0,name);
  for(let i=0;i<300&&!f.show.slideMode.sliding;i++)advance(f);
  assert(f.show.slideMode.sliding,'fixture must reach natural sliding');
  const before=f.player.s;
  advance(f,0,true);assert.equal(f.show.slideMode.sliding,false,'reverse intent must immediately cancel auto-drive');
  let peak=f.player.s;
  for(let i=0;i<90;i++){advance(f,0,true);peak=Math.max(peak,f.player.s);assert.equal(f.show.slideMode.sliding,false)}
  assert(f.player.s<peak-2,`${name} must be able to reverse up the chute from ${before}`);
}
{
  const f=fixture(20261108,0,'shortSlide');
  for(let i=0;i<300&&!f.show.slideMode.sliding;i++)advance(f);
  const y=f.player.body.y;advance(f,1);
  assert.equal(f.show.slideMode.sliding,false,'jump must release the chute');
  for(let i=0;i<8;i++)advance(f);
  assert(f.player.body.y>y+.5&&!f.player.body.grounded,'surface adhesion must not swallow a real jump');
}
{
  const mode=new SlideMode(),body={r:.6,grounded:true,groundT:0,x:0,y:1,z:0,vx:5,vy:0,vz:0,gnx:.5,gny:Math.sqrt(.75),gnz:0};
  const player={body,input:{mx:0,mz:0,btn:0},sampleIdx:0,s:5,ctl:{prevBtn:0},st:{topSpeed:14}};
  const pieces=[{s0:0,s1:10,surfaces:[]}],path={tx:[0],tz:[1]};
  for(let i=0;i<60;i++)slideInput(player,mode,pieces,path);
  assert.equal(mode.sliding,false,'a lateral bank is not downhill travel');
  body.vx=0;body.vz=5;body.gnx=0;body.gny=Math.cos(Math.PI/9);body.gnz=-Math.sin(Math.PI/9);
  for(let i=0;i<60;i++)slideInput(player,mode,pieces,path);
  assert.equal(mode.sliding,false,'an actual uphill surface must not trigger');
  body.gnz=-body.gnz;body.vz=5;player.input.mz=1;
  for(let i=0;i<5;i++)slideInput(player,mode,pieces,path);
  assert(mode.sliding,'positive slope starts the latch');
  body.grounded=false;body.groundT=.2;slideInput(player,mode,pieces,path);
  assert.equal(mode.sliding,false,'real airborne motion must clear the latch');
}
console.log(JSON.stringify({result:'PASS',traversals:results,reverseOnAllChutes:true,jumpReleasesSurface:true,bankUphillAirborneGuards:true},null,2));
