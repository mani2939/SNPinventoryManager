import {test,expect} from '@playwright/test';
for(const width of [390,430])test(`mobile ${width}px camera photo saves, reloads and can be replaced`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const ctx=canvas.getContext('2d')!;
   ctx.fillStyle='#923d5b';ctx.fillRect(0,0,640,480);
   setInterval(()=>{ctx.fillStyle='#923d5b';ctx.fillRect(0,0,640,480);},100);
   return canvas.captureStream(10);
  }}});
 });
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/login');await page.getByLabel('Username').fill('SNPAdmin');await page.getByLabel('Password').fill('SNPRocks');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/inventory/);
 const headers={Origin:'http://127.0.0.1:3010'};
 const config=await(await page.request.get('/api/config')).json();let code='';for(let n=6000;!code;n++){const candidate=n.toString(36).toUpperCase().padStart(3,'0');if(!config.vendors.some((v:{pseudo_code:string})=>v.pseudo_code===candidate))code=candidate;}
 const vendor=await(await page.request.post('/api/vendors',{headers,data:{name:`Mobile photos ${width} ${Date.now()}`,pseudo_code:code}})).json();
 const poResponse=await page.request.post('/api/purchase-orders',{headers,data:{vendor_id:vendor.id,order_date:'2026-12-05',exchange_rate:100,discount_percent:0,shipping_percent:0}});expect(poResponse.status()).toBe(201);const po=await poResponse.json();
 await page.goto(`/purchase-orders/${po.id}/products/new`);await page.getByLabel('Item name',{exact:true}).fill('Camera bracelet');await page.getByLabel('Price per piece (INR)').fill('500');await page.getByLabel('Quantity',{exact:true}).fill('1');
 async function capture(){await page.getByRole('button',{name:/^(Take|Retake) product photo$/}).click();await expect(page.getByRole('button',{name:'Capture photo',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Capture photo',exact:true}).click();await expect(page.getByAltText('Product photo preview')).toBeVisible();}
 await capture();await expect(page.getByRole('button',{name:'Save product',exact:true})).toBeEnabled();
 const savedPromise=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/products'&&r.request().method()==='POST');await page.getByRole('button',{name:'Save product',exact:true}).click();const savedResponse=await savedPromise;expect(savedResponse.status()).toBe(201);const saved=await savedResponse.json();expect(saved.photo_key).toMatch(/^products\/.+\.webp$/);
 const photo=await page.request.get(`/api/products/${saved.id}/photo`);expect(photo.status()).toBe(200);expect(photo.headers()['content-type']).toBe('image/webp');expect((await photo.body()).subarray(8,12).toString()).toBe('WEBP');
 await page.goto(`/products/${saved.id}`);await expect(page.getByAltText('Product photo preview')).toBeVisible();await page.reload();await expect(page.getByAltText('Product photo preview')).toBeVisible();await capture();
 const editedPromise=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/products/${saved.id}`&&r.request().method()==='PUT');await page.getByRole('button',{name:'Save changes',exact:true}).click();const edited=await editedPromise;expect(edited.status()).toBe(200);expect((await edited.json()).photo_key).not.toBe(saved.photo_key);
 expect((await page.request.get(`/api/products/${saved.id}/photo`)).status()).toBe(200);
 expect((await page.request.put('/api/uploads?key=products/11111111-1111-4111-8111-111111111111.webp',{headers:{Origin:'https://untrusted.invalid'},data:Buffer.from('bad')})).status()).toBe(403);expect(errors).toEqual([]);
});
