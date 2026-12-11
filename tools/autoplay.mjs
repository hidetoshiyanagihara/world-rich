// 画面を実際に押して最後まで遊ぶ検証
import {open} from './shot.mjs';
const N=+(process.argv[2]??4); const {b,p}=await open('file:///home/claude/world-rich/dist/index.html',+(process.env.WW||390),+(process.env.HH||844)); let err=0; p.on('pageerror',()=>err++);
await p.waitForFunction('window.__wr',null,{timeout:60000}); await p.evaluate(()=>{__wr.W.manual=true});
for(let g=0;g<N;g++){ const r=await p.evaluate(async g=>{ const c=q=>document.querySelector(q), click=q=>{const e=c(q); if(e&&!e.disabled&&e.offsetParent!==null){e.click();return true}return false}; const step=async n=>{for(let i=0;i<n;i++){__wr.W.frame(1/30,false);for(let k=0;k<6;k++)await null;}};
 click('#rt'); click('#tp'); click(`#setup [data-n="${3-g%3}"]`); click('#sg'); const t0=__wr.clock.now; const seen={}; let badMoney=0,overflow=0,idle=0; let last='';
 for(let k=0;k<6000;k++){ await step(6); if(k%20===0)await new Promise(r=>setTimeout(r,0));
  if(!c('#result').hidden) break; const S=__wr.S; const key=S.round+':'+S.turn+':'+S.phase; idle=key===last?idle+1:0; last=key; if(idle>400) return {stuck:key,html:c('#panel').innerHTML.slice(0,300)};
  if(document.documentElement.scrollWidth>innerWidth) overflow++;
  if(c('.tip button')&&Math.random()<.5){c('.tip button').click();seen.tip=1;}
  if(!c('#order').hidden&&c('#order [data-k]')){document.querySelectorAll('#order [data-k]')[0].click(); seen.order=1; continue;}
  if(!c('#mini').hidden&&c('#mini [data-k]')&&c('#mr button')){ if(Math.random()<.25&&c('#mq'))c('#mq').click(); else document.querySelectorAll('#mini [data-k]')[Math.floor(Math.random()*3)].click(); seen.mini=1; continue; }
  if(c('#panel').hidden) continue; seen[S.turn===__wr.me?S.phase:'cpu']=1; const R=Math.random();
  if(c('.nums')){ const a=document.querySelectorAll('.nums button'); const x=a[Math.floor(Math.random()*a.length)]; x.click(); x.click(); seen.navi=1; continue; }
  if(c('#skip')){click('#skip');seen.skip=1;continue;}
  if(R<.25&&c('#panel .cd:not([disabled])')&&!c('#dc')){click('#panel .cd:not([disabled])');seen.card=1;continue;}
  if(R<.2&&click('#dc'))continue; if(c('.chips')&&!c('.chips .on')&&R<.8){const a=document.querySelectorAll('.chips button');a[Math.floor(Math.random()*a.length)].click();seen.chips=1;}
  if(R<.12&&click('#no'))continue; if(c('[data-b]'))document.querySelectorAll('[data-b]')[Math.floor(Math.random()*3)].click(); click('#roll')||click('#ok'); }
 await step(10); const S=__wr.S; return {n:S.players.length,reason:S.reason,round:S.round,rank:S.ranking.indexOf(__wr.me)+1,gameSec:Math.round(__wr.clock.now-t0),overflow,seen:Object.keys(seen).join(','),result:!c('#result').hidden,save:localStorage.getItem('wr-save-1')}; },g); console.log(JSON.stringify(r)); if(r.stuck)break; }
console.log('画面エラー',err); await b.close();
