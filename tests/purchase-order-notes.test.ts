import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {purchaseOrderSchema,purchaseOrderNotesSchema} from '../lib/validation';
import {updatePurchaseOrderNotesSql} from '../lib/purchase-order-notes';
test('PO notes accept optional multiline free text, clearing and bounded updates',()=>{
 const input={vendor_id:'00000000-0000-4000-8000-000000000001',order_date:'2026-12-03',discount_percent:0,exchange_rate:120};
 assert.equal(purchaseOrderSchema.parse(input).notes,'');
 const notes="Supplier's instructions\nKeep packaging & labels";
 assert.equal(purchaseOrderSchema.parse({...input,notes}).notes,notes);
 assert.equal(purchaseOrderNotesSchema.parse({notes:'',updated_at:'2026-12-03T12:00:00Z'}).notes,'');
 for(const notes of [null,42,'x'.repeat(5001)])assert.equal(purchaseOrderNotesSchema.safeParse({notes,updated_at:'2026-12-03'}).success,false);
 assert.equal(purchaseOrderNotesSchema.safeParse({notes:'Test'}).success,false);
});
test('notes migration supports historic orders and atomic edits preserve prices and reject stale versions',async()=>{
 const pg=new PGlite();try{
 const migration=await readFile('database/migration.sql','utf8'),marker=migration.indexOf('-- Optional free-text notes');
 await pg.exec(migration.slice(0,marker)+'COMMIT;');
 const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Notes supplier','NTS') returning id")).rows[0].id;
 const old=(await pg.query<{id:string}>('select * from create_purchase_order($1,$2,10,120,5)',[vendor,'2026-12-03'])).rows[0];
 await pg.exec(migration);
 const version=async(id:string)=>(await pg.query<{v:string}>('select updated_at::text as v from purchase_orders where id=$1',[id])).rows[0].v;
 assert.equal((await pg.query<{notes:string}>('select notes from purchase_orders where id=$1',[old.id])).rows[0].notes,'');
 const text="Supplier's instructions\n<script>alert('x')</script> & details";
 const created=(await pg.query<{id:string;notes:string;exchange_rate:string;shipping_percent:string}>('select * from create_purchase_order($1,$2,10,120,5,$3)',[vendor,'2026-12-03',text])).rows[0];
 assert.equal(created.notes,text);
 const initialVersion=await version(old.id);
 const updated=(await pg.query<{notes:string;exchange_rate:string;shipping_percent:string}>(updatePurchaseOrderNotesSql,[old.id,text,initialVersion])).rows[0];
 assert.equal(updated.notes,text);assert.equal(Number(updated.exchange_rate),120);assert.equal(Number(updated.shipping_percent),5);
 assert.equal((await pg.query(updatePurchaseOrderNotesSql,[old.id,'stale',initialVersion])).rows.length,0);
 await pg.query(updatePurchaseOrderNotesSql,[old.id,'',await version(old.id)]);assert.equal((await pg.query<{notes:string}>('select notes from purchase_orders where id=$1',[old.id])).rows[0].notes,'');
 await pg.exec(migration);assert.equal((await pg.query<{notes:string}>('select notes from purchase_orders where id=$1',[created.id])).rows[0].notes,text);
 await assert.rejects(()=>pg.query('select * from create_purchase_order($1,$2,10,120,5,$3)',[vendor,'2026-12-03','x'.repeat(5001)]));
 }finally{await pg.close();}
});
