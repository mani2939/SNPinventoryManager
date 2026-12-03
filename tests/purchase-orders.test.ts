import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {savePurchaseOrderProductSql} from '../lib/product-sql';
import {buildSku} from '../lib/sku';
import {generateBarcode} from '../lib/barcode';
import {purchaseOrderSchema} from '../lib/validation';
import {productFilter} from '../lib/inventory-summary';
test('purchase order validation rejects invalid dates and discounts',()=>{
 assert.equal(purchaseOrderSchema.safeParse({vendor_id:'00000000-0000-4000-8000-000000000001',order_date:'2026-02-30',discount_percent:10}).success,false);
 assert.equal(purchaseOrderSchema.safeParse({vendor_id:'00000000-0000-4000-8000-000000000001',order_date:'2026-12-01',discount_percent:100.01}).success,false);
});
test('supplier purchase orders number independently, apply discounts and retain inventory membership',async()=>{
 const pg=new PGlite();
 try{
 const migration=await readFile('database/migration.sql','utf8');await pg.exec(migration);
 const a=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Supplier A','AAA') returning id")).rows[0].id;
 const b=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Supplier B','BBB') returning id")).rows[0].id;
 type PO={id:string;code:string;monthly_order_number:number};
 const create=async(vendor:string,date='2026-12-01',discount=10)=>(await pg.query<PO>('select * from create_purchase_order($1,$2,$3,$4)',[vendor,date,discount,100])).rows[0];
 const first=await create(a),second=await create(a),other=await create(b),nextMonth=await create(a,'2027-01-01');
 assert.equal(first.code,'Supplier A-00001');assert.equal(second.code,'Supplier A-00002');assert.equal(other.code,'Supplier B-00001');assert.equal(nextMonth.code,'Supplier A-00003');
 assert.deepEqual([first,second,other,nextMonth].map(p=>p.monthly_order_number),[1,2,3,1]);
 for(let i=1;i<=2;i++){
  const sku=buildSku('AAA',9,i),svg=generateBarcode(sku);
  const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,9,100,$3) returning token',[sku,a,svg])).rows[0].token;
  const saved=(await pg.query<{discount_percent:string;vendor_id:string;purchase_order_id:string;unit_gbp:string;entry_date:Date;order_number:number}>(savePurchaseOrderProductSql,['Piece '+i,'',a,'2026-12-01',1000,2,10,0,100,null,token,9,null,first.id])).rows[0];
  assert.equal(saved.purchase_order_id,first.id);assert.equal(Number(saved.discount_percent),10);assert.equal(Number(saved.unit_gbp),9);assert.equal(saved.order_number,1);
 }
 const filter=productFilter({purchase_order:first.id,page:1});
 assert.equal((await pg.query('select * from products p '+filter.clause,filter.params)).rows.length,2);
 assert.equal((await pg.query('select * from products')).rows.length,2);
 const thirdSku=buildSku('AAA',9,3),thirdSvg=generateBarcode(thirdSku);
 const thirdToken=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,9,100,$3) returning token',[thirdSku,a,thirdSvg])).rows[0].token;
 const secondOrderProduct=(await pg.query<{order_number:number}>(savePurchaseOrderProductSql,['Other order piece','',a,'2026-12-01',1000,1,10,0,100,null,thirdToken,9,null,second.id])).rows[0];
 assert.equal(secondOrderProduct.order_number,2);
 await assert.rejects(()=>pg.query('delete from purchase_orders where id=$1',[first.id]));
 const product=(await pg.query<{id:string}>('select id from products limit 1')).rows[0];
 await pg.query('update products set vendor_id=$1,entry_date=$2,discount_percent=0 where id=$3',[b,'2027-01-01',product.id]);
 const enforced=(await pg.query<{vendor_id:string;discount_percent:string;entry_date:Date}>('select vendor_id,discount_percent,entry_date from products where id=$1',[product.id])).rows[0];
 assert.equal(enforced.vendor_id,a);assert.equal(Number(enforced.discount_percent),10);assert.equal(enforced.entry_date.toISOString().slice(0,10),'2026-12-01');
 await assert.rejects(()=>pg.query('update products set purchase_order_id=$1 where id=$2',[second.id,product.id]));
 await pg.exec(migration);
 assert.equal((await pg.query('select * from purchase_orders')).rows.length,4);
 await pg.query('update vendors set active=false where id=$1',[a]);await assert.rejects(()=>create(a));
 await assert.rejects(()=>create(b,'2026-12-01',101));
 }finally{await pg.close();}
});
