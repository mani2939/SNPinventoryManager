import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {purchaseOrderDateSchema} from '../lib/validation';import {savePurchaseOrderProductSql} from '../lib/product-sql';import {generateBarcode} from '../lib/barcode';import {buildSku} from '../lib/sku';
test('PO dates reject invalid dates and require an edit version',()=>{for(const date of ['2026-02-30','03/12/2026',''])assert.equal(purchaseOrderDateSchema.safeParse({order_date:date,updated_at:'2026-12-03'}).success,false);assert.equal(purchaseOrderDateSchema.safeParse({order_date:'2026-12-03'}).success,false);});
test('PO date changes update all products and monthly labels atomically without changing prices or SKUs',async()=>{
 const pg=new PGlite();try{
 const migration=await readFile('database/migration.sql','utf8');await pg.exec(migration);
 const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Date supplier','DTE') returning id")).rows[0].id;
 const make=async(date:string)=>(await pg.query<{id:string;monthly_order_number:number}>('select * from create_purchase_order($1,$2,0,100,0)',[vendor,date])).rows[0];
 const po=await make('2026-12-03');await make('2027-01-01');
 async function add(suffix:number){const sku=buildSku('DTE',10,suffix),svg=generateBarcode(sku);const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,10,100,$3) returning token',[sku,vendor,svg])).rows[0].token;return pg.query(savePurchaseOrderProductSql,['Date product','',vendor,'2020-01-01',1000,4,0,0,100,null,token,10,null,po.id]);}
 await add(1);await add(2);
 const version=async()=>(await pg.query<{v:string}>('select updated_at::text as v from purchase_orders where id=$1',[po.id])).rows[0].v;
 const rows=async()=>(await pg.query<{entry_date:Date;order_number:number;sku:string;unit_gbp:string;retail_gbp:string}>('select entry_date,order_number,sku,unit_gbp,retail_gbp from products where purchase_order_id=$1 order by id',[po.id])).rows;
 const before=await rows(),v=await version();await pg.query('select * from set_purchase_order_date($1,$2,$3)',[po.id,'2026-12-15',v]);assert.ok((await rows()).every(p=>p.entry_date.toISOString().startsWith('2026-12-15')&&p.order_number===1));
 await assert.rejects(()=>pg.query('select * from set_purchase_order_date($1,$2,$3)',[po.id,'2027-01-03',v]));
 await pg.query('select * from set_purchase_order_date($1,$2,$3)',[po.id,'2027-01-03',await version()]);const after=await rows();assert.ok(after.every(p=>p.entry_date.toISOString().startsWith('2027-01-03')&&p.order_number===2));assert.deepEqual(after.map(({sku,unit_gbp,retail_gbp})=>({sku,unit_gbp,retail_gbp})),before.map(({sku,unit_gbp,retail_gbp})=>({sku,unit_gbp,retail_gbp})));
 // A new order cannot reuse the moved order's old December number.
 assert.equal((await make('2026-12-20')).monthly_order_number,2);
 await pg.query('select * from set_purchase_order_date($1,$2,$3)',[po.id,'2026-12-03',await version()]);assert.ok((await rows()).every(p=>p.order_number===1));
 // API-independent trigger enforcement also prevents a product-level date override.
 await pg.query("update products set entry_date='2025-01-01' where purchase_order_id=$1",[po.id]);assert.ok((await rows()).every(p=>p.entry_date.toISOString().startsWith('2026-12-03')));
 // Empty historic orders do not need an exchange rate just to change dates.
 const empty=(await pg.query<{id:string}>("select * from create_purchase_order($1,'2026-11-01',0)",[vendor])).rows[0];const ev=(await pg.query<{v:string}>('select updated_at::text as v from purchase_orders where id=$1',[empty.id])).rows[0].v;await pg.query('select * from set_purchase_order_date($1,$2,$3)',[empty.id,'2026-11-02',ev]);
 await pg.exec(migration);assert.equal((await pg.query<{n:number}>('select count(*)::int as n from purchase_order_month_numbers where purchase_order_id=$1',[po.id])).rows[0].n,2);
 }finally{await pg.close();}
});
