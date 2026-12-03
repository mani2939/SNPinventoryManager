import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {purchaseOrderDeleteSchema} from '../lib/validation';import {savePurchaseOrderProductSql} from '../lib/product-sql';import {buildSku} from '../lib/sku';import {generateBarcode} from '../lib/barcode';import {purchaseOrderWhere,purchaseOrderListSql} from '../lib/purchase-order-list';
test('PO deletion requires explicit confirmation, version and the displayed product count',()=>{const input={confirm:true,updated_at:'2026-12-03',product_count:2};assert.equal(purchaseOrderDeleteSchema.safeParse(input).success,true);for(const value of [{...input,confirm:false},{...input,confirm:undefined},{...input,product_count:-1},{...input,updated_at:undefined}])assert.equal(purchaseOrderDeleteSchema.safeParse(value).success,false);});
test('PO deletion atomically removes only its products and retains reserved identities',async()=>{
 const pg=new PGlite();try{
 const migration=await readFile('database/migration.sql','utf8');await pg.exec(migration);const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Delete supplier','DEL') returning id")).rows[0].id;
 const make=async()=>(await pg.query<{id:string;sequence_number:number;monthly_order_number:number}>("select * from create_purchase_order($1,'2026-12-03',0,100,0)",[vendor])).rows[0];const po=await make(),other=await make();
 const version=async(id:string)=>(await pg.query<{v:string}>('select updated_at::text as v from purchase_orders where id=$1',[id])).rows[0].v;
 async function add(id:string,n:number){const sku=buildSku('DEL',10,n),svg=generateBarcode(sku),token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,10,100,$3) returning token',[sku,vendor,svg])).rows[0].token;await pg.query(savePurchaseOrderProductSql,['Delete item','',vendor,'2026-12-03',1000,4,0,0,100,null,token,10,null,id]);return sku;}
 const sku=await add(po.id,1);await add(po.id,2);await add(other.id,3);const v=await version(po.id);
 await assert.rejects(()=>pg.query('select delete_purchase_order($1,$2,1)',[po.id,v]));
 await assert.rejects(()=>pg.query("select delete_purchase_order($1,'2020-01-01',2)",[po.id]));
 // A product deletion failure must roll back the order marker and every product deletion.
 await pg.exec("create function fail_po_delete() returns trigger language plpgsql as $$ begin raise exception 'test failure'; end $$;create trigger test_fail_delete before delete on products for each row execute function fail_po_delete();");
 await assert.rejects(()=>pg.query('select delete_purchase_order($1,$2,2)',[po.id,v]));assert.equal((await pg.query<{n:number}>('select count(*)::int as n from products')).rows[0].n,3);assert.equal((await pg.query<{deleted_at:unknown}>('select deleted_at from purchase_orders where id=$1',[po.id])).rows[0].deleted_at,null);
 await pg.exec('drop trigger test_fail_delete on products;drop function fail_po_delete();');
 assert.equal((await pg.query<{n:number}>('select delete_purchase_order($1,$2,2) as n',[po.id,v])).rows[0].n,2);
 assert.equal((await pg.query<{n:number}>('select count(*)::int as n from products where purchase_order_id=$1',[other.id])).rows[0].n,1);
 const r=(await pg.query<{redeemed:boolean;product_id:string|null}>('select redeemed,product_id from sku_reservations where sku=$1',[sku])).rows[0];assert.equal(r.redeemed,true);assert.equal(r.product_id,null);
 const where=purchaseOrderWhere({page:1});assert.deepEqual((await pg.query<{id:string}>(purchaseOrderListSql(where.clause,0),[0])).rows.map(r=>r.id),[other.id]);
 await assert.rejects(()=>pg.query('select delete_purchase_order($1,$2,0)',[po.id,v]));await assert.rejects(()=>add(po.id,4));await assert.rejects(()=>pg.query("select * from set_purchase_order_date($1,'2026-12-04',$2)",[po.id,v]));
 const next=await make();assert.equal(next.sequence_number,3);assert.equal(next.monthly_order_number,3);assert.equal((await pg.query<{n:number}>('select delete_purchase_order($1,$2,0) as n',[next.id,await version(next.id)])).rows[0].n,0);
 await pg.exec(migration);assert.equal((await pg.query<{n:number}>('select count(*)::int as n from purchase_orders where deleted_at is null')).rows[0].n,1);
 }finally{await pg.close();}
});
