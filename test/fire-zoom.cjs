const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../web/data/fires-live.json')));
 const target=data.points.find(p=>p[0]<-2&&p[0]>-8&&p[1]<-50&&p[1]>-60);assert(target);
 // One real observation makes its raster centre unambiguous in every frame.
 data.points=[target];data.generated_at=new Date(target[2]*1000+60000).toISOString();
 await page.route('**/api/fires',r=>r.fulfill({json:data}));
 const forecast={cells:[[target[0],target[1],1]],cell_degrees:.1,issued_at:new Date().toISOString(),valid_until:new Date(Date.now()+86400000).toISOString()};
 await page.route('**/api/fire-forecast',r=>r.fulfill({json:forecast}));
 await page.addInitScript(()=>{
  const arc=CanvasRenderingContext2D.prototype.arc,rect=CanvasRenderingContext2D.prototype.fillRect;
  CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){if(this.canvas.classList.contains('fire-canvas')){window.dot={x:x+w/2,y:y+h/2};window.paints=(window.paints||0)+1;}return rect.call(this,x,y,w,h);};
  CanvasRenderingContext2D.prototype.arc=function(x,y,...rest){if(this.canvas.classList.contains('fire-canvas')){window.dot={x,y};window.paints=(window.paints||0)+1;}return arc.call(this,x,y,...rest);};
 });
 await page.goto((process.env.PRENUNCIO_SITE || 'http://127.0.0.1:8911/')+'fogo.html',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.fireDemo?.ready&&window.dot);
 await page.evaluate(([lat,lon])=>{
  const map=fireDemo.map;map.setView([lat,lon],7,{animate:false});
  window.anchor=L.circleMarker([lat,lon],{radius:1,weight:0,fillOpacity:0,interactive:false}).addTo(map);
  window.samples=[];window.sampling=false;
  function sample(){if(sampling){const c=document.querySelector('.fire-canvas'),box=c.getBoundingClientRect(),matrix=new DOMMatrix(getComputedStyle(c).transform),r=anchor.getElement().getBoundingClientRect();samples.push({error:Math.hypot(box.left+dot.x*matrix.a-(r.left+r.width/2),box.top+dot.y*matrix.d-(r.top+r.height/2)),scale:matrix.a,paints});}requestAnimationFrame(sample);}requestAnimationFrame(sample);
 },target);
 const check=async(name,action,wait=800)=>{
  await page.evaluate(()=>{samples=[];sampling=true;});await action();await page.waitForTimeout(wait);
  const samples=await page.evaluate(()=>{sampling=false;return window.samples;});
  assert(samples.length>5,`${name}: frames captured`);
  const max=Math.max(...samples.map(x=>x.error));assert(max<3,`${name}: overlay drifts ${max.toFixed(2)}px`);
  console.log(name,samples.length,'frames, max drift',max.toFixed(3),'px, raster draws',samples.at(-1).paints-samples[0].paints);
 };
 await check('zoom button',()=>page.locator('.leaflet-control-zoom-in').click());
 await page.mouse.move(900,440);await check('wheel zoom',()=>page.mouse.wheel(0,-240));
 await check('double click',()=>page.mouse.dblclick(900,440));
 await check('drag',async()=>{await page.mouse.move(900,440);await page.mouse.down();await page.mouse.move(750,520,{steps:15});await page.mouse.up();});
 await check('fly to',()=>page.evaluate(()=>fireDemo.map.flyTo(anchor.getLatLng(),7,{duration:1.2})),1500);
 await check('zoom out',()=>page.locator('.leaflet-control-zoom-out').click());
 await page.evaluate(()=>{fireDemo.map.setView(anchor.getLatLng(),8,{animate:false});});
 const hit=await page.evaluate(()=>{const p=fireDemo.map.latLngToContainerPoint(anchor.getLatLng());return {x:p.x,y:p.y};});
 await page.mouse.click(hit.x,hit.y);await page.waitForSelector('.fire-popup');
 await page.locator('#predicted').click();await page.waitForTimeout(700);
 await page.evaluate(()=>fireDemo.map.setView(anchor.getLatLng(),7,{animate:false}));
 await check('forecast zoom',()=>page.locator('.leaflet-control-zoom-in').click());
 await check('forecast fly',()=>page.evaluate(()=>fireDemo.map.flyTo(anchor.getLatLng(),9,{duration:.6})),900);
 assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/prenuncio-fire-zoom-fixed.png'});
 }finally{await browser.close();}
})();
