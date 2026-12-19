import { chromium } from "playwright"
import {createServer} from 'vite'
const s=await createServer({server:{host:'127.0.0.1',port:5280}})
await s.listen()
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{const p=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
p.on('pageerror',console.error)
await p.goto(s.resolvedUrls.local[0])
await p.waitForSelector('canvas');await p.waitForTimeout(800)
await p.screenshot({path:'mobile.jpg'})
await p.route('**/api/screenings/**',route=>{let id=route.request().url().split('/').pop();return route.fulfill({json:id==='history'?[]:{id,status:id}})})
for(const id of ['pending','ungradable']){
await p.goto(s.resolvedUrls.local[0]+'studio?session='+id)
await p.waitForSelector('[role=status]')
console.log(await p.getByRole('status').first().innerText())
await p.getByText('Images',{exact:true}).click()
await p.getByText('No analyzed images available.').waitFor({timeout:5000})
await p.screenshot({path:'mobile-studio.jpg'})
}
}finally{await b.close();await s.close()}
