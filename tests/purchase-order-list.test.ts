import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {parsePurchaseOrderFilters,purchaseOrderWhere,purchaseOrderListSql,PURCHASE_ORDER_PAGE_SIZE} from '../lib/purchase-order-list';
test('purchase-order filters validate supplier, inclusive dates and pagination',()=>{
 assert.throws(()=>parsePurchaseOrderFilters(new URLSearchParams('page=0')));
 assert.throws(()=>parsePurchaseOrderFilters(new URLSearchParams('vendor=wrong')));
 assert.throws(()=>parsePurchaseOrderFilters(new URLSearchParams('from=2026-12-31&to=2026-12-01')));
 assert.throws(()=>parsePurchaseOrderFilters(new URLSearchParams('from=2026-02-30')));
 assert.equal(parsePurchaseOrderFilters(new URLSearchParams()).page,1);
});
test('purchase-order pages return filtered order counts and per-order product records',async()=>{
 const pg=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
 try{
 await pg.exec('create table purchase_orders(id int,vendor_id uuid,order_date date,created_at timestamptz default now(),deleted_at timestamptz);create table products(id int,purchase_order_id int,quantity int);');
 await pg.query("insert into purchase_orders select n,$1::uuid,'2026-12-01',now(),null from generate_series(1,25)n",[a]);await pg.query("insert into purchase_orders select n,$1::uuid,'2026-11-30',now(),null from generate_series(26,28)n",[b]);
 await pg.exec('insert into products values(1,1,500),(2,1,400),(3,26,10)');
 const f=parsePurchaseOrderFilters(new URLSearchParams({vendor:a,from:'2026-12-01',to:'2026-12-01'})),where=purchaseOrderWhere(f);
 const first=await pg.query(purchaseOrderListSql(where.clause,where.params.length),[...where.params,0]);const second=await pg.query<{id:number;product_count:number}>(purchaseOrderListSql(where.clause,where.params.length),[...where.params,PURCHASE_ORDER_PAGE_SIZE]);
 assert.equal(first.rows.length,20);assert.equal(second.rows.length,5);assert.equal(second.rows.find(r=>r.id===1)!.product_count,2);
 assert.equal(Number((await pg.query<{count:string}>(`select count(*) from purchase_orders po ${where.clause}`,where.params)).rows[0].count),25);
 await pg.exec('delete from products where id=2');assert.equal((await pg.query<{product_count:number}>('select count(*)::int as product_count from products where purchase_order_id=1')).rows[0].product_count,1);
 }finally{await pg.close();}
});
