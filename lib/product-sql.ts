// One statement makes claiming an identifier and saving its product atomic.
export const reserveSkuSql = `
insert into sku_reservations(sku,vendor_id,unit_gbp,exchange_rate,barcode_svg)
select $1,id,$3,$4,$5 from vendors where id=$2 and active and pseudo_code=$6
on conflict(sku) do nothing returning *`;

export const saveNewProductSql = `
with claim as (
  update sku_reservations set redeemed=true
  where token=$11 and not redeemed and vendor_id=$3
    and unit_gbp=$12 and exchange_rate=$9
    and exists(select 1 from vendors v where v.id=sku_reservations.vendor_id and v.active and v.pseudo_code=left(sku_reservations.sku,3))
  returning *
)
insert into products(
  item_name,description,vendor_id,entry_date,price_inr,quantity,
  discount_percent,shipping_percent,exchange_rate,photo_key,sku,barcode_svg,product_type_id
)
select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,sku,barcode_svg,$13 from claim
returning *`;

// Lock the current version before claiming the replacement; stale saves consume no token.
export const updateProductSkuSql = `
with current as (select id from products where id=$11 and updated_at=$12 for update),
claim as (
 update sku_reservations set redeemed=true,product_id=$11
 where token=$14 and not redeemed and vendor_id=$3 and unit_gbp=$15 and exchange_rate=$9
 and exists(select 1 from current)
 and exists(select 1 from vendors v where v.id=vendor_id and v.active and v.pseudo_code=left(sku_reservations.sku,3))
 returning sku,barcode_svg
)
update products p set item_name=$1,description=$2,vendor_id=$3,entry_date=$4,price_inr=$5,quantity=$6,
 discount_percent=$7,shipping_percent=$8,exchange_rate=$9,photo_key=$10,product_type_id=$13,
 sku=claim.sku,barcode_svg=claim.barcode_svg
from claim where p.id=$11 and p.updated_at=$12 returning p.*`;

export const savePurchaseOrderProductSql=saveNewProductSql.replace("barcode_svg,product_type_id\n","barcode_svg,product_type_id,purchase_order_id\n").replace("$13 from claim","$13,$14 from claim");
