import {test,expect} from '@playwright/test';
test('purchase order creation owns product entry and inventory links',async({page})=>{
 const headers={Origin:'http://127.0.0.1:3010'};
 await page.goto('/login');await page.getByLabel('Username').fill('SNPAdmin');await page.getByLabel('Password').fill('SNPRocks');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 const config=await (await page.request.get('/api/config')).json();
 let code='';for(let n=5000;!code;n++){const candidate=n.toString(36).toUpperCase().padStart(3,'0');if(!config.vendors.some((v:{pseudo_code:string})=>v.pseudo_code===candidate))code=candidate;}
 const supplier='PO supplier '+Date.now();
 const vendor=await (await page.request.post('/api/vendors',{headers,data:{name:supplier,pseudo_code:code}})).json();
 expect((await page.request.patch('/api/config',{headers,data:{exchange_rate:100}})).ok()).toBe(true);
 await page.getByRole('link',{name:'Purchase Orders',exact:true}).first().click();
 await expect(page.getByRole('link',{name:'Add product',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'New purchase order',exact:true}).click();
 await page.getByLabel('Supplier name').selectOption(vendor.id);await page.getByLabel('Date',{exact:true}).fill('2026-12-03');await page.getByLabel('Discount (%)',{exact:true}).fill('10');
 await page.getByRole('button',{name:'Create purchase order',exact:true}).click();
 await expect(page.getByRole('heading',{name:supplier+'-00001',exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Add product',exact:true}).click();
 await expect(page.getByLabel('Vendor',{exact:true})).toBeDisabled();await expect(page.getByLabel('Date',{exact:true})).toBeDisabled();await expect(page.getByLabel('Discount (%)',{exact:true})).toHaveCount(0);
 await page.getByLabel('Item name',{exact:true}).fill('PO test piece');await page.getByLabel('Price per piece (INR)').fill('1000');await page.getByLabel('Quantity',{exact:true}).fill('2');
 await expect(page.locator('.gbp-cost strong')).toHaveText('£9.00');
 await page.getByRole('button',{name:'Save product',exact:true}).click();
 await expect(page.getByRole('link',{name:'PO test piece',exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Inventory',exact:true}).click();
 const row=page.locator('tbody tr').filter({has:page.getByRole('link',{name:'PO test piece',exact:true})});await expect(row).toContainText(supplier+'-00001');await expect(row).toContainText('10%');
 await page.goto('/products/new');await expect(page).toHaveURL(/purchase-orders$/);
});
