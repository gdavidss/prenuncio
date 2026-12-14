const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/fire-worker.mjs',r=>r.fulfill({contentType:'text/javascript',body:'self.onmessage=()=>self.postMessage({data:'+fs.readFileSync(path.join(__dirname,'../web/data/fires-live.json'),'utf8')+'});'}));
 await page.goto((process.env.PRENUNCIO_SITE||'http://127.0.0.1:8911/')+'fogo.html?hours=72',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.fireDemo?.ready);
 const run=async(ctrl=false,reverse=false)=>page.evaluate(async({ctrl,reverse})=>{
  const map=fireDemo.map;map.setView([-5,-55],7,{animate:false});
  const at=L.point(950,400),ll=map.containerPointToLatLng(at),node=map.getContainer(),samples=[];
  for(let frame=0;frame<85;frame++){
   if(frame<30)node.dispatchEvent(new WheelEvent('wheel',{clientX:at.x,clientY:at.y,deltaY:ctrl?-1.5:-6,ctrlKey:ctrl,bubbles:true,cancelable:true}));
   if(reverse&&frame>=30&&frame<50)node.dispatchEvent(new WheelEvent('wheel',{clientX:at.x,clientY:at.y,deltaY:ctrl?1.5:6,ctrlKey:ctrl,bubbles:true,cancelable:true}));
   await new Promise(requestAnimationFrame);
   samples.push({zoom:map.getZoom(),drift:map.latLngToContainerPoint(ll).distanceTo(at)});
  }
  return samples;
 },{ctrl,reverse});
 for(const [name,ctrl,reverse] of [['trackpad',false,false],['pinch',true,false],['reverse',false,true]]){
  const s=await run(ctrl,reverse),zs=s.map(p=>p.zoom),distinct=new Set(zs.slice(2,30).map(z=>z.toFixed(4))).size;
  assert(distinct>=24,`${name}: stepped or dropped wheel input (${distinct} changing frames)`);
  assert(Math.max(...s.map(p=>p.drift))<1.6,`${name}: pointer anchor drifts`);
  if(!reverse){assert(Math.abs(zs.at(-1)-7.9)<.005,`${name}: lost wheel input ${zs.at(-1)}`);assert(zs.slice(1).every((z,i)=>z>=zs[i]-.0001),`${name}: snaps backward`);}
  else assert(zs[33]<zs[30],`reversal keeps travelling toward stale target`);
  console.log(name,'changing frames',distinct,'final zoom',zs.at(-1).toFixed(4),'anchor drift',Math.max(...s.map(p=>p.drift)).toFixed(3));
 }
 // A drag or a municipality flight must be able to interrupt an active wheel gesture.
 await page.mouse.move(950,400);await page.mouse.wheel(0,-150);
 await page.mouse.down();await page.mouse.move(850,450,{steps:8});await page.mouse.up();await page.waitForTimeout(500);
 await page.evaluate(()=>fireDemo.map.flyTo([-5.5,-52],7,{duration:.6}));await page.waitForTimeout(800);
 const center=await page.evaluate(()=>fireDemo.map.getCenter());await page.waitForTimeout(250);
 assert.deepEqual(await page.evaluate(()=>fireDemo.map.getCenter()),center,'old wheel animation resumes after flight');
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})();
