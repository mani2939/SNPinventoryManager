import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { buildSku, encodePrice, vendorPrefix } from "../lib/sku";
import { generateBarcode } from "../lib/barcode";
import { skuSchema } from "../lib/validation";
import { saveNewProductSql } from "../lib/product-sql";

test("BACKGROUND encodes GBP including pence and preserves all three suffix digits", () => {
  assert.equal(encodePrice("1234567890.12"), "BACKGROUNDZBA");
  assert.equal(buildSku("V01", 12.34, 1), "V01-BAZCK-001");
  assert.equal(buildSku("V02", 9.45, 0), "V02-NZKG-000");
  assert.equal(buildSku("Tes", 0, 999), "TES-DZDD-999");
  assert.equal(encodePrice("1.005"), "BZDB");
  assert.throws(() => vendorPrefix("Jaipur"));
  assert.equal(vendorPrefix(" v01 "), "V01");
  assert.throws(() => encodePrice(-1));
  assert.throws(() => buildSku("Tes", 1, 1000));
  assert.equal(skuSchema.safeParse("tes-bazck-001").success, true);
  assert.equal(skuSchema.safeParse("TES-XYZ-001").success, false);
  const svg = generateBarcode("TES-BAZCK-001");
  assert.match(svg, /<svg/);
  assert.match(svg, /<path/);
  assert.doesNotMatch(svg, /<script/);
});

test("Postgres reservations are unique and claims plus product saves are atomic", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(await readFile("database/migration.sql", "utf8"));
    const vendor = (
      await pg.query<{ id: string }>(
        "insert into vendors(name,pseudo_code) values('Test','V01') returning id",
      )
    ).rows[0].id;
    const sku = buildSku("V01", 12.34, 1),
      svg = generateBarcode(sku);
    const token = (
      await pg.query<{ token: string }>(
        "insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,12.34,100,$3) returning token",
        [sku, vendor, svg],
      )
    ).rows[0].token;
    const duplicate = await pg.query(
      "insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,12.34,100,$3) on conflict(sku) do nothing returning *",
      [sku, vendor, svg],
    );
    assert.equal(duplicate.rows.length, 0);
    await assert.rejects(() =>
      pg.query(
        "insert into products(item_name,vendor_id,price_inr,quantity,exchange_rate) values($1,$2,1234,1,100)",
        ["Missing SKU", vendor],
      ),
    );
    const params = [
      "Necklace",
      "",
      vendor,
      "2026-10-02",
      1234,
      1,
      0,
      0,
      100,
      null,
      token,
      12.34,
      null,
    ];
    // A mismatched GBP cost cannot claim this reservation.
    assert.equal(
      (await pg.query(saveNewProductSql, [...params.slice(0, 11), 99, null])).rows
        .length,
      0,
    );
    // A failed product constraint rolls back the reservation claim too.
    await assert.rejects(() =>
      pg.query(saveNewProductSql, ["", ...params.slice(1)]),
    );
    assert.equal(
      (
        await pg.query<{ redeemed: boolean }>(
          "select redeemed from sku_reservations where token=$1",
          [token],
        )
      ).rows[0].redeemed,
      false,
    );
    const first = await pg.query<{ sku: string; barcode_svg: string }>(
      saveNewProductSql,
      params,
    );
    assert.equal(first.rows[0].sku, sku);
    assert.equal(first.rows[0].barcode_svg, svg);
    assert.equal((await pg.query(saveNewProductSql, params)).rows.length, 0);
    assert.equal((await pg.query("select * from products")).rows.length, 1);
    await pg.query("delete from products where sku=$1", [sku]);
    assert.equal(
      (
        await pg.query<{ redeemed: boolean }>(
          "select redeemed from sku_reservations where token=$1",
          [token],
        )
      ).rows[0].redeemed,
      true,
    );
  } finally {
    await pg.close();
  }
});

test('cost edits atomically replace SKU/barcode, preserve old lookup, and reject stale saves',async()=>{
 const {updateProductSkuSql}=await import('../lib/product-sql');
 const pg=new PGlite();
 try {
  await pg.exec(await readFile('database/migration.sql','utf8'));
  const vendor=(await pg.query<{id:string}>("insert into vendors(name,pseudo_code) values('Test cost edits','29J') returning id")).rows[0].id;
  const reserve=async(cost:number,suffix:number)=>{
   const sku=buildSku('29J',cost,suffix),svg=generateBarcode(sku);
   const token=(await pg.query<{token:string}>('insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg) values($1,$2,$3,124.5,$4) returning token',[sku,vendor,cost,svg])).rows[0].token;
   return {sku,svg,token};
  };
  assert.equal(encodePrice(7.85),'OZUG');assert.equal(encodePrice(7.95),'OZNG');
  const old=await reserve(.46,20);
  const saved=(await pg.query<{id:string}>(saveNewProductSql,['Necklace','',vendor,'2026-12-01',57.27,5,0,0,124.5,null,old.token,.46,null])).rows[0];
  const version=(await pg.query<{version:string}>('select updated_at::text as version from products where id=$1',[saved.id])).rows[0].version;
  const replacement=await reserve(7.85,21);
  const params=['Necklace','',vendor,'2026-12-01',977.5,5,0,0,124.5,null,saved.id,version,null,replacement.token,7.85];
  const row=(await pg.query<{sku:string;barcode_svg:string;unit_gbp:string;retail_gbp:string}>(updateProductSkuSql,params)).rows[0];
  assert.equal(row.sku,'29J-OZUG-021');assert.equal(row.barcode_svg,replacement.svg);
  assert.equal(Number(row.unit_gbp),7.85);assert.equal(Number(row.retail_gbp),23.55);
  const alias=await pg.query<{sku:string}>('select p.sku from products p join sku_reservations r on r.product_id=p.id where r.sku=$1',[old.sku]);
  assert.equal(alias.rows[0].sku,replacement.sku);
  const stale=await reserve(7.95,22);
  assert.equal((await pg.query(updateProductSkuSql,[...params.slice(0,14),7.95].map((v,i)=>i===4?989.78:i===13?stale.token:v))).rows.length,0);
  assert.equal((await pg.query<{redeemed:boolean}>('select redeemed from sku_reservations where token=$1',[stale.token])).rows[0].redeemed,false);
  await assert.rejects(()=>pg.query('update products set sku=$1,barcode_svg=$2 where id=$3',[stale.sku,stale.svg,saved.id]));
  const latestVersion=(await pg.query<{version:string}>('select updated_at::text as version from products where id=$1',[saved.id])).rows[0].version;
  const next=[...params];next[4]=989.78;next[11]=latestVersion;next[13]=stale.token;next[14]=7.95;
  const nextSaved=(await pg.query<{sku:string}>(updateProductSkuSql,next)).rows[0];assert.equal(nextSaved.sku,'29J-OZNG-022');
  assert.equal((await pg.query<{sku:string}>('select p.sku from products p join sku_reservations r on r.product_id=p.id where r.sku=$1',[old.sku])).rows[0].sku,nextSaved.sku);
  await pg.query('delete from products where id=$1',[saved.id]);
  assert.equal((await pg.query('select product_id from sku_reservations where product_id=$1',[saved.id])).rows.length,0);
 }finally{await pg.close();}
});
