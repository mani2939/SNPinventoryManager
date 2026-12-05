import {test,expect} from '@playwright/test';
test('order products default to first-created first, retain reverse sorting and export the selected order',async({page})=>{
 const headers={Origin:'http://127.0.0.1:3010'};
 await page.goto('/login');await page.getByLabel('Username').fill('SNPAdmin');await page.getByLabel('Password').fill('SNPRocks');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/inventory/);
 const config=await(await page.request.get('/api/config')).json();let code='';for(let n=7000;!code;n++){const candidate=n.toString(36).toUpperCase().padStart(3,'0');if(!config.vendors.some((v:{pseudo_code:string})=>v.pseudo_code===candidate))code=candidate;}
 const vendor=await(await page.request.post('/api/vendors',{headers,data:{name:`Creation order ${Date.now()}`,pseudo_code:code}})).json();
 const response=await page.request.post('/api/purchase-orders',{headers,data:{vendor_id:vendor.id,order_date:'2026-12-05',exchange_rate:100,discount_percent:0}});expect(response.status()).toBe(201);const po=await response.json();
 for(const name of ['First created bracelet','Second created earrings']){
  await page.goto(`/purchase-orders/${po.id}/products/new`);await page.getByLabel('Item name',{exact:true}).fill(name);await page.getByLabel('Price per piece (INR)').fill('500');await page.getByLabel('Quantity',{exact:true}).fill('1');await expect(page.getByRole('button',{name:'Save product',exact:true})).toBeEnabled();
  const saving=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/products'&&r.request().method()==='POST');await page.getByRole('button',{name:'Save product',exact:true}).click();expect((await saving).status()).toBe(201);
 }
 await page.goto(`/purchase-orders/${po.id}`);
 const rows=page.locator('tbody tr');await expect(rows).toHaveCount(2);await expect(rows.first()).toContainText('First created bracelet');await expect(rows.first().locator('td').first()).toHaveText('1');await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort','ascending');
 await expect(page.getByRole('link',{name:'Download to Excel',exact:true})).toHaveAttribute('href',`/api/products/export?purchase_order=${po.id}&creation=asc`);
 await page.getByRole('link',{name:'Sort creation time newest first'}).click();await expect(rows.first()).toContainText('Second created earrings');await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort','descending');await expect(page.getByRole('link',{name:'Download to Excel',exact:true})).toHaveAttribute('href',`/api/products/export?purchase_order=${po.id}&creation=desc`);
 await page.goto(`/purchase-orders/${po.id}`);await expect(rows.first()).toContainText('First created bracelet');
});
