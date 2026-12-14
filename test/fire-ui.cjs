const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
for(const [lang,width] of [['pt',1440],['en',390]]){
 const p=await b.newPage({viewport:{width,height:900}});p.setDefaultTimeout(45000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/fire-worker.mjs',r=>r.fulfill({contentType:'text/javascript',body:'self.onmessage=()=>self.postMessage({data:'+fs.readFileSync(require('node:path').join(__dirname,'../web/data/fires-live.json'),'utf8')+'});'}));
 await p.goto((process.env.PRENUNCIO_SITE || 'http://127.0.0.1:8910/')+'fogo.html?view=forecast&lang='+lang,{waitUntil:'networkidle'});await p.waitForFunction(()=>window.fireDemo?.ready);
 const count=()=>p.locator('#count').textContent();const actual=await p.evaluate(()=>{let d=fireDemo.data,end=Date.parse(d.generated_at)/1000;return d.points.filter(p=>p[2]>=end-86400&&p[2]<=end).length});assert.equal((await count()).replace(/\D/g,''),String(actual));
 await p.locator('[data-hours="72"]').click();assert(Number((await count()).replace(/\D/g,''))>=actual);
 await p.locator('#play').click();await p.waitForTimeout(700);assert(await p.evaluate(()=>fireDemo.until<Date.parse(fireDemo.data.generated_at)/1000-100));await p.locator('#play').click();await p.locator('#now').click();
 // The municipality list is hidden; the comparison card with a state picker replaces it.
 if(width>760){await p.locator('#area').selectOption('Pará');assert.equal(await p.locator('#delta').innerText(),'+158%');assert.equal(new URL(p.url()).searchParams.get('area'),'Pará');}
 assert.equal(await p.locator('#ambient-sound').count(),0);
 assert.equal(await p.locator('#predicted').count(),0);assert(await p.locator('#timebar').isVisible());
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 await p.screenshot({path:'/tmp/fire-final-'+lang+'.png'});console.log('PASS',lang,width,'counts, replay, legacy link, layout',errors);await p.close();
}await b.close()})();
