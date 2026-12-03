import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {purchaseOrderTermsSchema,purchaseOrderSchema} from '../lib/validation';
import {calculatePricing} from '../lib/pricing';
import {orderRatePlan} from '../lib/order-rate-plan';
import {savePurchaseOrderProductSql} from '../lib/product-sql';
import {generateBarcode} from '../lib/barcode';
import {buildSku} from '../lib/sku';
import type {Product} from '../lib/types';
test('changing an order rate reprices every product atomically and preserves old SKU aliases',async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(await readFile('database/migration.sql','utf8'));
 const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('FX supplier','FXS') returning id")).rows[0].id;
 const po=(await pg.query<{id:string}>('select * from create_purchase_order($1,$2,10,100)',[vendor,'2026-12-03'])).rows[0];
 async function add(price:number,unit:number,suffix:number,rate:number){const sku=buildSku('FXS',unit,suffix),svg=generateBarcode(sku);const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,$3,$4,$5) returning token',[sku,vendor,unit,rate,svg])).rows[0].token;return pg.query(savePurchaseOrderProductSql,['FX piece','',vendor,'2026-12-03',price,2,10,0,rate,null,token,unit,null,po.id]);}
 await add(1000,9,1,100);await add(2000,18,2,100);
 const products=async()=>{const rows=(await pg.query<Record<string,unknown>>('select p.*,updated_at::text as version from products p where purchase_order_id=$1 order by id',[po.id])).rows;return rows.map(r=>({...r,updated_at:r.version,entry_date:(r.entry_date as Date).toISOString().slice(0,10),price_inr:Number(r.price_inr),quantity:Number(r.quantity),discount_percent:Number(r.discount_percent),shipping_percent:Number(r.shipping_percent),exchange_rate:Number(r.exchange_rate)})) as Product[];};
 const reservations=async()=>(await pg.query<{sku:string;product_id:string|null}>('select sku,product_id from sku_reservations')).rows;
 const version=async()=>(await pg.query<{version:string}>('select updated_at::text as version from purchase_orders where id=$1',[po.id])).rows[0].version;
 const original=await products(),oldVersion=await version();
 const plan=orderRatePlan(original,'FXS',200,await reservations());
 await pg.query('select * from set_purchase_order_rate($1,200,$2,$3::jsonb)',[po.id,oldVersion,JSON.stringify(plan)]);
 const repriced=await products();assert.ok(repriced.every(p=>p.exchange_rate===200));
 assert.deepEqual(repriced.map(p=>Number(p.unit_gbp)),original.map(p=>Number(p.unit_gbp)/2));
 assert.deepEqual(repriced.map(p=>Number(p.retail_gbp)),original.map(p=>Number(p.retail_gbp)/2));
 for(const old of original){const result=(await pg.query<{id:string;sku:string}>('select p.id,p.sku from products p join sku_reservations r on r.product_id=p.id where r.sku=$1',[old.sku])).rows[0];assert.equal(result.id,old.id);assert.notEqual(result.sku,old.sku);}
 await assert.rejects(()=>pg.query('select * from set_purchase_order_rate($1,400,$2,$3::jsonb)',[po.id,oldVersion,JSON.stringify(plan)]));
 const nextPlan=orderRatePlan(repriced,'FXS',400,await reservations());nextPlan[1].sku=nextPlan[0].sku;nextPlan[1].barcode_svg=nextPlan[0].barcode_svg;
 const stableVersion=await version(),reservedBefore=(await reservations()).length;
 await assert.rejects(()=>pg.query('select * from set_purchase_order_rate($1,400,$2,$3::jsonb)',[po.id,stableVersion,JSON.stringify(nextPlan)]));
 assert.equal(await version(),stableVersion);assert.equal((await reservations()).length,reservedBefore);assert.deepEqual((await products()).map(p=>p.sku),repriced.map(p=>p.sku));
 // A draft reserved under the old rate cannot insert a stale SKU after repricing.
 await assert.rejects(()=>add(1000,9,33,100));
 const stalePlan=orderRatePlan(await products(),'FXS',400,await reservations());await add(1000,4.5,34,200);
 await assert.rejects(()=>pg.query('select * from set_purchase_order_rate($1,400,$2,$3::jsonb)',[po.id,stableVersion,JSON.stringify(stalePlan)]));
 // Returning to a prior rate reuses the same product's historical SKU, never another product's.
 const back=orderRatePlan(await products(),'FXS',100,await reservations());await pg.query('select * from set_purchase_order_rate($1,100,$2,$3::jsonb)',[po.id,stableVersion,JSON.stringify(back)]);
 for(const old of original)assert.equal((await products()).find(p=>p.id===old.id)!.sku,old.sku);
 }finally{await pg.close();}
});
test('migrating old orders adopts only unambiguous product rates without changing product costs',async()=>{
 const pg=new PGlite();
 try{
 const migration=await readFile('database/migration.sql','utf8');const marker=migration.indexOf('-- A purchase order owns its exchange rate.');await pg.exec(migration.slice(0,marker)+'COMMIT;');
 const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Historic supplier','HIS') returning id")).rows[0].id;
 const make=async()=>(await pg.query<{id:string}>("select * from create_purchase_order($1,'2026-12-01',0)",[vendor])).rows[0].id;
 const common=await make(),mixed=await make(),empty=await make();
 for(const [i,id,rate] of [[1,common,100],[2,mixed,100],[3,mixed,200]] as const){const unit=1000/rate,sku=buildSku('HIS',unit,i),svg=generateBarcode(sku);const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,$3,$4,$5) returning token',[sku,vendor,unit,rate,svg])).rows[0].token;await pg.query(savePurchaseOrderProductSql,['Historical','',vendor,'2026-12-01',1000,1,0,0,rate,null,token,unit,null,id]);}
 const before=(await pg.query('select id,exchange_rate,unit_gbp,sku from products order by id')).rows;
 await pg.exec(migration);
 const orders=(await pg.query<{id:string;exchange_rate:string|null}>('select id,exchange_rate from purchase_orders')).rows;
 assert.equal(Number(orders.find(o=>o.id===common)!.exchange_rate),100);assert.equal(orders.find(o=>o.id===mixed)!.exchange_rate,null);assert.equal(orders.find(o=>o.id===empty)!.exchange_rate,null);
 assert.deepEqual((await pg.query('select id,exchange_rate,unit_gbp,sku from products order by id')).rows,before);
 }finally{await pg.close();}
});

test('PO shipping is inherited and changes all landed costs, SKUs and retail prices atomically',async()=>{
 assert.equal(purchaseOrderSchema.safeParse({vendor_id:'00000000-0000-4000-8000-000000000001',order_date:'2026-12-03',discount_percent:0,exchange_rate:100,shipping_percent:10}).success,true);
 for(const value of [-1,1001,1.234])assert.equal(purchaseOrderTermsSchema.safeParse({shipping_percent:value,updated_at:'2026-12-03'}).success,false);
 assert.equal(purchaseOrderTermsSchema.safeParse({updated_at:'2026-12-03'}).success,false);
 const pg=new PGlite();try{
 const migration=await readFile('database/migration.sql','utf8');await pg.exec(migration);
 const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Shipping supplier','SHP') returning id")).rows[0].id;
 const po=(await pg.query<{id:string}>("select * from create_purchase_order($1,'2026-12-03',10,100,10)",[vendor])).rows[0];
 async function add(price:number,suffix:number,shipping:number){const unit=calculatePricing({price_inr:price,quantity:4,discount_percent:10,shipping_percent:shipping,exchange_rate:100}).unit_gbp,sku=buildSku('SHP',unit,suffix),svg=generateBarcode(sku);const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,$3,100,$4) returning token',[sku,vendor,unit,svg])).rows[0].token;return pg.query(savePurchaseOrderProductSql,['Shipping piece','',vendor,'2026-12-03',price,4,10,0,100,null,token,unit,null,po.id]);}
 await add(1000,1,10);await add(500,2,10);
 const products=async()=>(await pg.query<Record<string,unknown>>('select p.*,updated_at::text as version from products p where purchase_order_id=$1 order by price_inr desc',[po.id])).rows.map(r=>({...r,updated_at:r.version,price_inr:Number(r.price_inr),quantity:Number(r.quantity),discount_percent:Number(r.discount_percent),shipping_percent:Number(r.shipping_percent),exchange_rate:Number(r.exchange_rate)})) as Product[];
 const original=await products();assert.ok(original.every(p=>p.shipping_percent===10));assert.equal(Number(original[0].shipping_amount),360);assert.equal(Number(original[0].final_total_inr),3960);assert.equal(Number(original[0].unit_gbp),9.9);
 const version=async()=>(await pg.query<{v:string}>('select updated_at::text as v from purchase_orders where id=$1',[po.id])).rows[0].v;
 const oldVersion=await version(),reservations=(await pg.query<{sku:string;product_id:string|null}>('select sku,product_id from sku_reservations')).rows;
 const plan=orderRatePlan(original,'SHP',100,reservations,25);
 await pg.query('select * from set_purchase_order_terms($1,100,25,$2,$3::jsonb)',[po.id,oldVersion,JSON.stringify(plan)]);
 const revised=await products();assert.ok(revised.every(p=>p.shipping_percent===25 && p.exchange_rate===100));assert.equal(Number(revised[0].shipping_amount),900);assert.equal(Number(revised[0].final_total_inr),4500);assert.equal(Number(revised[0].unit_gbp),11.25);assert.equal(Number(revised[0].retail_gbp),33.75);
 for(const old of original){assert.notEqual(revised.find(p=>p.id===old.id)!.sku,old.sku);assert.equal((await pg.query<{product_id:string}>('select product_id from sku_reservations where sku=$1',[old.sku])).rows[0].product_id,old.id);}
 await assert.rejects(()=>pg.query('select * from set_purchase_order_terms($1,100,0,$2,$3::jsonb)',[po.id,oldVersion,JSON.stringify(plan)]));
 // A draft reserved before the shipping change cannot save a mismatched cost code.
 await assert.rejects(()=>add(1000,33,10));await add(1000,34,25);
 const stable=await version();await assert.rejects(()=>pg.query('select * from set_purchase_order_terms($1,100,-1,$2,$3::jsonb)',[po.id,stable,'[]']));assert.equal(await version(),stable);
 await pg.exec(migration);assert.equal((await pg.query<{shipping_percent:string}>('select shipping_percent from purchase_orders where id=$1',[po.id])).rows[0].shipping_percent,'25.00');assert.ok((await products()).every(p=>p.shipping_percent===25));
 }finally{await pg.close();}
});
