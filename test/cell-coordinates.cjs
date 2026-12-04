const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await context.route('https://www.google.com/maps**',r=>r.fulfill({contentType:'text/html',body:'Maps destination'}));
 await page.addInitScript(()=>{let l;Object.defineProperty(window,'L',{configurable:true,get:()=>l,set:v=>{l=v;v.Map.addInitHook(function(){window.__map=this;});}});});
 await page.goto((process.env.PRENUNCIO_SITE||'http://127.0.0.1:8911/')+'?story=0#l=pt&m=cells&v=-9.1079,-65.4557,12',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__map&&document.querySelector('canvas.cells')?.dataset.key);await page.waitForTimeout(800);
 const point=await page.evaluate(()=>{const p=__map.latLngToContainerPoint([-9.1079,-65.4557]);return {x:p.x,y:p.y};});
 await page.mouse.move(point.x,point.y);await page.waitForSelector('.cell-coordinates');
 const coords=await page.locator('.cell-coordinates').textContent();assert.equal(coords,'-9.10567, -65.45793');
 assert.equal(await page.locator('button.cell-coordinates, .coord-copy').count(),0);
 const zoom=await page.evaluate(()=>__map.getZoom());const popup=context.waitForEvent('page');
 await page.mouse.click(point.x,point.y);const maps=await popup;await maps.waitForURL(/google\.com\/maps/);
 const destination=new URL(maps.url()).searchParams;
 assert.equal(destination.get('q'),coords);assert.equal(destination.get('ll'),coords);
 assert.equal(destination.get('t'),'k','satellite imagery');assert.equal(destination.get('z'),'14','surrounding landscape is visible');await maps.close();
 assert.equal(await page.evaluate(()=>__map.getZoom()),zoom,'click opens Maps without zooming');
 await page.mouse.move(point.x+35,point.y+10);await page.waitForTimeout(200);
 assert.notEqual(await page.locator('.cell-coordinates').textContent(),coords,'tooltip follows the next cell after clicking');
 const mark=await page.locator('path.cellmark').boundingBox();assert(mark&&point.x+35>=mark.x-1&&point.x+35<=mark.x+mark.width+1&&point.y+10>=mark.y-1&&point.y+10<=mark.y+mark.height+1,'highlight stays under cursor');
 let extra=0;context.on('page',()=>extra++);await page.mouse.click(point.x+35,point.y+10,{button:'right'});await page.waitForTimeout(200);assert.equal(extra,0,'right click does not open Maps');await page.keyboard.press('Escape');
 await page.mouse.move(100,20);await page.waitForTimeout(300);assert.equal(await page.locator('.leaflet-tooltip.cell').count(),0,'nothing stays pinned');
 assert.deepEqual(errors,[]);console.log('PASS left click Maps, exact cell centre, follows cursor, no copy/pin/right-click action');
 }finally{await browser.close();}
})();
