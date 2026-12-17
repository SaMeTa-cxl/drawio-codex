const {chromium}=require('playwright'),path=require('node:path')
async function open(){
 const ext=path.resolve(process.env.TEST_EXTENSION||'extension');require('node:fs').mkdirSync('tests/profile',{recursive:true})
 const context=await chromium.launchPersistentContext(require('node:fs').mkdtempSync(path.resolve('tests/profile/temp-')),{executablePath:process.env.TEST_CHROME,channel:process.env.TEST_CHROME?undefined:'msedge',headless:true,ignoreDefaultArgs:['--disable-extensions'],args:['--load-extension='+ext,'--no-first-run']})
 return context
}
module.exports=open
if(require.main===module)open().then(async ctx=>{try{const w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});console.log(w.url())}finally{await ctx.close()}})
