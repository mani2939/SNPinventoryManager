import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {labelOrderCode} from "../lib/label-code";
test("label price rounding and monthly order code",()=>{
 assert.equal(labelOrderCode("2026-11-20",3.2,8),"11-04-08");
 assert.equal(labelOrderCode("2026-11-20",3,8),"11-03-08");
 assert.equal(labelOrderCode("2026-11-20",103.01,108),"11-104-108");
 assert.equal(labelOrderCode("2026-11-20",3,undefined),null);
});
test("orders share a monthly sequence across vendors and preserve groups and deleted numbers",async()=>{
 const pg=new PGlite();
 try {
 const migration=await readFile("database/migration.sql","utf8");
 const orderSql=migration.slice(migration.indexOf("-- Shared monthly order number"),migration.indexOf("-- Retain prior SKUs"));
 await pg.exec(`create table vendors(id uuid primary key); create table products(id int primary key,vendor_id uuid,entry_date date,created_at timestamp default now());
 insert into vendors values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');`);
 await pg.exec(orderSql);
 await pg.exec(`insert into products(id,vendor_id,entry_date) select n,'00000000-0000-4000-8000-000000000001','2026-11-01' from generate_series(1,500)n;
 insert into products(id,vendor_id,entry_date) select n,'00000000-0000-4000-8000-000000000002','2026-11-02' from generate_series(501,900)n;
 insert into products values(901,'00000000-0000-4000-8000-000000000001','2026-12-01',now(),null);`);
 assert.deepEqual((await pg.query("select order_number,count(*)::int as count from products group by order_number order by order_number")).rows,[{order_number:1,count:501},{order_number:2,count:400}]);
 await pg.exec("delete from products where order_number=2");
 await pg.exec(`insert into products(id,vendor_id,entry_date) values(902,'00000000-0000-4000-8000-000000000002','2026-11-03');`);
 assert.equal((await pg.query<{order_number:number}>("select order_number from products where id=902")).rows[0].order_number,3);
 await pg.exec(orderSql);
 assert.equal((await pg.query<{order_number:number}>("select order_number from products where id=902")).rows[0].order_number,3);
 }finally{await pg.close();}
});
