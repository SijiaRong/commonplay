import assert from 'node:assert/strict';
import {parse} from 'acorn';

function replace(text, before, after) {
  assert(text.includes(before), 'Source anchor missing: ' + before.slice(0, 85));
  return text.replace(before, after);
}

function cut(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end, a);
  assert(a >= 0 && b > a, 'Source range missing: ' + start);
  return text.slice(0, a) + text.slice(b);
}

function methods(text, className, edits = {}, remove = []) {
  const ast = parse(text, {ecmaVersion: 'latest', sourceType: 'module'});
  const cls = ast.body.map(n => n.declaration || n).find(n => n.type === 'ClassDeclaration' && n.id.name === className);
  assert(cls, className);
  const patches = [];
  for (const node of cls.body.body) {
    const name = node.key.name;
    if (remove.includes(name)) patches.push([node.start, node.end, '']);
    else if (Object.hasOwn(edits, name)) patches.push([node.value.body.start, node.value.body.end, '{' + edits[name] + '}']);
  }
  for (const key of [...Object.keys(edits), ...remove]) assert(cls.body.body.some(n => n.key.name === key), className + '.' + key);
  for (const [a, b, value] of patches.sort((a, b) => b[0] - a[0])) text = text.slice(0, a) + value + text.slice(b);
  return text;
}

export function transform(relative, input) {
  let s = input;
  if (relative === 'solo/play.js') {
    s = s.replace(/^import .*from '(?:\.\.\/slide\/lost-pack|\.\/material-edits)\.js';\n/gm, '');
    s = cut(s, 'const cards={', 'const canMove=');
    s = replace(s, ",ShiftLeft:'KeyE',ShiftRight:'KeyE'", '');
    s = replace(s, "  const style=document.createElement('link');style.rel='stylesheet';style.href='./solo/solo.css?v=start5';document.head.append(style);\n", '');
    s = cut(s, '  const editorLink=', '  const courseID=');
    s = cut(s, '  const change=', "  $('.keys').innerHTML=");
    s = replace(s, '  const seed=courseSeed(new URLSearchParams(location.search));', "  const seed=courseSeed(new URLSearchParams(location.search));\n  const audit=new URLSearchParams(location.search).has('audit');");
    s = replace(s, "  $('.keys').innerHTML=" + s.split("  $('.keys').innerHTML=")[1].split('\n')[0],
      "  $('.keys').innerHTML='<span><kbd>A</kbd><kbd>D</kbd> 转向</span><span><kbd>W</kbd><kbd>S</kbd> 前进 / 后退</span><span><kbd>空格</kbd> 跳跃</span><span id=\"view-hint\">拖动或点击场景控制视角</span>';" );
    s = replace(s, "[['KeyR','复位'], ['KeyE','技能'], ['Space','跳跃']]", "[['Space','跳跃']]");
    s = cut(s, '  const reveal=', '  const runwayUrl=');
    s = replace(s, "  const runwayUrl=new URL('./models/quilted-runway-startup.glb',import.meta.url);", "  document.body.append(countdown);\n  const runwayUrl={href:'runway'};");
    s = cut(s, '  const needsWood=', '  let worker,course,state,previous');
    s = replace(s, "const btn=Number(held.has('Space')||!!gamepad?.jump)+2*Number(held.has('KeyE')||!!gamepad?.skill)+4*Number(held.has('KeyR')||!!gamepad?.reset);",
      "const btn=Number(held.has('Space')||!!gamepad?.jump);");
    s = replace(s, '    reveal.hidden=countdown.hidden=true;', '    countdown.hidden=true;');
    s = replace(s, 'if(course){restoreEdits();scene.remove(course.group);course.dispose()}', 'if(course){scene.remove(course.group);course.dispose()}');
    s = replace(s, '        const edits=materialEdits(seed,m.stage.index);\n', '');
    s = replace(s, 'course=new CourseView(m.stage,quality,runway,edits.separate,parkModels);', 'course=new CourseView(m.stage,quality,runway,()=>false,parkModels);');
    s = replace(s, '        restoreEdits=applyGameEdits(course,edits,presetSources(course,runway,wood));\n', '');
    s = replace(s, "        editorLink.href='./editor/?seed='+seed+'&stage='+(m.stage.index+1);\n", '');
    s = cut(s, '    reveal.hidden=!state.awarded;', '    if(ph!==lastPhase)');
    s = replace(s, "new Set(['KeyW','KeyA','KeyS','KeyD','KeyE','KeyR','Space'])", "new Set(['KeyW','KeyA','KeyS','KeyD','Space'])");
    s = replace(s, '    const ph=state.phase,atStart=', "    if(audit) document.dispatchEvent(new CustomEvent('bubbleport-state',{detail:{...state}}));\n    const ph=state.phase,atStart=");
    s = replace(s, '        scene.add(course.group);', "        scene.add(course.group);\n        if(audit) document.dispatchEvent(new CustomEvent('bubbleport-course',{detail:{stage:m.stage.index,pieces:m.stage.pieces.map(({name,s0,s1})=>({name,s0,s1})),path:Object.fromEntries(['s','x','y','z','tx','tz'].map(key=>[key,Array.from(m.stage.path[key])]))}}));");
    s = replace(s, '    rider.animate(dt,side,speed);', "    rider.animate(dt,side,speed);\n    if(audit) document.dispatchEvent(new CustomEvent('bubbleport-pose',{detail:{action,seat:motion.seat,s:a.s,stage:a.stage,heading:yaw+view.yaw+mobile.yaw}}));");
  }
  if (relative === 'solo/backend.js') {
    s = s.replace(/^import .*from '\.\/shared\/(cards|rng)\.js';\n/gm, '');
    s = methods(s, 'SoloShow', {
      startDraft: `
        this.draftRound=round;
        for(const p of this.players){p.hand=[];p.draft=null;}
        if(round>0)this.startStage(round);
      `,
      perkMods: `player.mods.speed=player.mods.accel=1;applySlideBoost(player,this.slideMode);`
    });
    s = replace(s, s.split('    this.show=new SoloShow(')[1].split('\n')[0], "{seed,fieldSize:1,entrants:[{name:'玩家'}]});");
    s = methods(s, 'SoloSession', {
      start: `if(this.running||this.show.phase!=='starter')return;this.show.startStage(0);this.running=true;`,
      controls: `btn=btn & BTN_JUMP;this.edges|=btn & ~this.input.btn;this.input={x,z,btn};`
    });
    s = replace(s, "      awarded:s.phase==='draft'?[p.draft.options[p.draft.picked]]:\n        stage.index===0&&s.phase==='intro'?this.starters:null,", '      awarded:null,');
  }
  if (relative === 'solo/shared/sim.js') {
    s = replace(s, 'export { CARD_BY_ID };', '');
    s = replace(s, "import { computeStats, drawOffer, botScore, sanitizeLoadout, CARD_BY_ID, STARTER_CARDS, CARDS, STARTER_OFFER, STARTER_PICKS } from './cards.js';",
      "import {computeStats,sanitizeLoadout} from './cards.js';");
    s = replace(s, 'const loadout = e && e.loadout ? sanitizeLoadout(e.loadout) : this.botLoadout(botLevel);', 'const loadout = sanitizeLoadout({});');
    s = replace(s, 'ai: bot ? this.makeAi(skill) : null,', 'ai: null,');
    s = cut(s, '    if (ph === PHASE.STARTER && this.skipTo > 0)', '    if (ph === PHASE.INTRO || ph === PHASE.COUNTDOWN)');
    s = replace(s, '      if (p.bot || !p.connected) this.think(p, frozen);\n', '');
    s = replace(s, '      const fired = controlStep(b, p.ctl, inp, p.st, p.mods, frozen);\n      if (fired) this.abilityEffect(p, fired);',
      '      controlStep(b, p.ctl, inp, p.st, p.mods, frozen);');
    s = methods(s, 'Show', {}, ['makeAi','botLoadout','startDraft','field','emitDraft','choose','reroll','botPick','finishDraft','draftDone','skipStages','perkMods','abilityEffect','think','thinkBowl','thinkJumps','wantsAbility','chooseBranch','disconnect','reconnect','snapshotState']);
  }
  if (relative === 'solo/shared/cards.js') {
    const a = s.indexOf('export const BASE_STATS ='), b = s.indexOf('\nconst CAPS', a);
    s = s.slice(a,b) + '\nexport function computeStats(){return {...BASE_STATS};}\nexport function sanitizeLoadout(){return {deck:[],levels:{}};}\n';
  }
  if (relative === 'solo/shared/control.js') {
    s = replace(s, 'export const BTN_ABILITY = 2;', 'export const BTN_ABILITY = 0;');
    s = replace(s, 'export const BTN_RESPAWN = 4;', 'export const BTN_RESPAWN = 0;');
    s = replace(s, 'const btn = inp.btn | 0;', 'const btn = inp.btn & BTN_JUMP;');
    s = s.replace(/^  ctl\.(abilityCdT|turboT|rocketT|ghostT|anchorT) = Math.max.*\n/gm, '');
    s = replace(s, '  if (!frozen) ctl.headStartT = Math.max(0, ctl.headStartT - dt);\n', '');
    s = s.replace(/body\.ghost = ctl\.ghostT > 0 \|\| body.spawnGhost > 0;/g, 'body.ghost = body.spawnGhost > 0;');
    s = s.replace(/body\.anchored = ctl\.anchorT > 0;/g, 'body.anchored = false;');
    s = cut(s, '  if (ctl.headStartT > 0)', '  if (!grounded) acc');
    s = cut(s, '  if (ctl.rocketT > 0)', '  if (grounded)');
    s = replace(s, 'ctl.airJumps = st.doubleJump | 0;', 'ctl.airJumps = 0;');
    s = replace(s, '    } else if (!grounded && ctl.airJumps > 0) {\n      ctl.airJumps--;\n      body.vy = Math.max(body.vy, 0) + st.jump * 0.85;\n      ctl.justJumped = 2;\n    }', '    }');
    s = s.slice(0, s.indexOf('  // Active ability (press edge).')) + '  return null;\n}\n';
  }
  if (relative === 'slide/workshop.js') {
    s = `import * as T from 'three';import {image} from 'lite:assets';
      export async function loadWorkshop(scene){
        const room=await new T.CubeTextureLoader().loadAsync(['px','nx','py','ny','pz','nz'].map(f=>image('room/'+f)));
        room.colorSpace=T.SRGBColorSpace;scene.userData.neutralBackground=new T.Color();scene.background=room;scene.environment=room;
      }`;
  }
  if (relative === 'solo/js/render/park.js') {
    s = replace(s, "const url = new URL('../../models/park/'+name+'.glb', import.meta.url);", "const url={href:'park/'+name};");
  }
  if (relative === 'solo/js/render/materials.js') {
    s = replace(s, "import {afterReady, replaceTexturePixels} from '../../../slide/progressive-assets.js';", "import {image} from 'lite:assets';");
    s = replace(s, "import {createBubbleportMaterials} from '../../../vendor/bubbleport-materials.mjs';\n", '');
    s = cut(s, 'const surfaceUpgrades =', 'let loadedSurfaces =');
    s = replace(s, "new URL('../../../slide/surfaces/' + name + '/' + file, import.meta.url).href", "image('surface/'+name+'/'+layer)");
    s = cut(s, '    surfaceUpgrades.push(', '    return [slot, texture];');
    s = replace(s, "  for (const [key,mat] of Object.entries(createBubbleportMaterials())) cache['lab-'+key]=mat;\n", '');
    s = replace(s, "new URL('../../../slide/surfaces/metal-brush-startup.webp', import.meta.url).href", "image('surface/metal-brush')");
    s = replace(s, "new URL('../../../slide/surfaces/coral-enamel/saturn-emblem.png', import.meta.url).href", "image('surface/saturn-emblem')");
    s = cut(s, '      surfaceUpgrades.push(', '    })\n  ]).then');
    s = replace(s, '    enableSurfaceUpgrades();\n', '');
  }
  if (relative === 'slide/preferences.js') {
    s = replace(s, "const key = 'bubblecity-appearance-v1';", "const key = 'bubbleport-lite-appearance-v1';");
  }
  if (relative === 'slide/rider.js') {
    // Play the complete authored transitions at a responsive speed; keep the
    // pose state machine and animation mixer on the same effective duration.
    s = replace(s, "  let action=null;", "  actions.SitDown.timeScale=actions.SitDown.getClip().duration/.28;\n  actions.StandUp.timeScale=actions.StandUp.getClip().duration/.32;\n  let action=null;");
    s = replace(s, "duration:name=>actions[name].getClip().duration,", "duration:name=>actions[name].getClip().duration/actions[name].timeScale,");
  }
  if (relative === 'slide/render-settings.js' || relative === 'slide/lens-settings.js') {
    s = s.replace('commonplay-rendering-v1', 'bubbleport-lite-rendering-v1').replace('commonplay-lens-v1', 'bubbleport-lite-lens-v1');
  }
  if (relative === 'solo/view-input.js') {
    s = replace(s, ', skill: pressed(2), reset: pressed(3)', '');
  }
  if (relative === 'slide/mobile-controls.js') {
    s = cut(s, "  const style = document.createElement('link');", '  function release(stick)');
  }
  return s;
}
