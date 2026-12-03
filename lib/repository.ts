import {updatePurchaseOrderNotesSql} from "./purchase-order-notes";
import {PURCHASE_ORDER_PAGE_SIZE,purchaseOrderWhere,purchaseOrderListSql,type PurchaseOrderFilters} from "./purchase-order-list";
import {orderRatePlan} from "./order-rate-plan";
import "server-only";
import { randomUUID, randomInt } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { query } from "./database";
import { demoMode } from "./auth";
import { HttpError } from "./http";
import { calculatePricing } from "./pricing";
import { buildSku, encodePrice, anonymousVendorCode } from "./sku";
import { generateBarcode } from "./barcode";
import { reserveSkuSql, saveNewProductSql, updateProductSkuSql, savePurchaseOrderProductSql } from "./product-sql";
import { productFilter, inventorySummarySql, summarizeInventory, type ProductFilters } from "./inventory-summary";
import type { PurchaseOrder, Product, ProductType, Settings, Vendor, SkuReservation, InventoryTotals } from "./types";
import type { productSchema, reservationSchema } from "./validation";
import type { z } from "zod";
type Demo = {
  purchaseOrders?:PurchaseOrder[];
  vendors: Vendor[];
  productTypes: ProductType[];
  settings: Settings;
  products: Product[];
  reservations: SkuReservation[];
  orderMonthNumbers?:{purchase_order_id:string;order_month:string;order_number:number}[];
  vendorOrders?: {vendor_id:string; purchase_date:string; order_number:number}[];
};
const demoFile = path.join(process.cwd(), ".demo-data", "data.json");
let queue: Promise<unknown> = Promise.resolve();
async function readDemo(): Promise<Demo> {
  try {
    const data = JSON.parse(await readFile(demoFile, "utf8"));
    const used = new Set<string>(data.vendors.map((v: Vendor) => v.pseudo_code).filter(Boolean));
    const vendors = data.vendors.map((v: Vendor) => {
      if (v.pseudo_code) return v;
      for (let n = 0; n < 46656; n++) {
        const code = anonymousVendorCode(v.id, n);
        if (!used.has(code)) { used.add(code); return { ...v, pseudo_code: code }; }
      }
      throw new Error("All vendor codes are used.");
    });
    return { ...data, vendors, orderMonthNumbers:data.orderMonthNumbers||(data.purchaseOrders||[]).map((po:PurchaseOrder)=>({purchase_order_id:po.id,order_month:po.order_month,order_number:po.monthly_order_number})), purchaseOrders:(data.purchaseOrders||[]).map((po:PurchaseOrder)=>{
      const rates=[...new Set(data.products.filter((p:Product)=>p.purchase_order_id===po.id).map((p:Product)=>Number(p.exchange_rate)))];
      return {...po,deleted_at:po.deleted_at??null,notes:po.notes??"",shipping_percent:po.shipping_percent??0,exchange_rate:po.exchange_rate??(rates.length===1?rates[0]:null),updated_at:po.updated_at||po.created_at};
    }), productTypes: data.productTypes || [],
      products: data.products.map((p: Product) => ({...p, product_type_id:p.product_type_id || null})),
      reservations: data.reservations || [] };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return {
      vendors: [],
      productTypes: [],
      settings: { id: 1, exchange_rate: null },
      products: [],
      reservations: [],
    };
  }
}
async function mutateDemo<T>(fn: (d: Demo) => T): Promise<T> {
  const task = queue.then(async () => {
    const d = await readDemo();
    const result = fn(d);
    await mkdir(path.dirname(demoFile), { recursive: true });
    await writeFile(`${demoFile}.tmp`, JSON.stringify(d));
    await rename(`${demoFile}.tmp`, demoFile);
    return result;
  });
  queue = task.catch(() => {});
  return task;
}
function productRow(row: Record<string, unknown>): Product {
  const result = { ...row };
  for (const k of [
    "price_inr",
    "quantity",
    "discount_percent",
    "shipping_percent",
    "exchange_rate",
    "total_before_discount",
    "total_after_discount",
    "shipping_amount",
    "final_total_inr",
    "batch_gbp",
    "unit_gbp",
    "retail_gbp",
  ])
    result[k] = Number(result[k]);
  if (result.vendor_name) result.vendors = { name: result.vendor_name };
  delete result.vendor_name;
  if (result.product_type_name) result.product_types = { name: result.product_type_name };
  delete result.product_type_name;
  return result as Product;
}
function reservationRow(row: Record<string, unknown>): SkuReservation {
  return {
    ...row,
    unit_gbp: Number(row.unit_gbp),
    exchange_rate: Number(row.exchange_rate),
  } as SkuReservation;
}
export async function getConfig() {
  if (demoMode()) {
    const d = await readDemo();
    return { vendors: d.vendors, productTypes:d.productTypes, settings: d.settings, demo: true };
  }
  const [vendors, settings, productTypes] = await Promise.all([
    query<Vendor>("select id,name,pseudo_code,active from vendors order by name"),
    query<Record<string, unknown>>("select * from settings where id=1"),
    query<ProductType>("select id,name,active from product_types order by name"),
  ]);
  if (!settings[0]) throw new Error("Run the database migration.");
  return {
    vendors,
    productTypes,
    settings: {
      id: 1,
      exchange_rate:
        settings[0].exchange_rate === null
          ? null
          : Number(settings[0].exchange_rate),
    },
    demo: false,
  };
}
export async function addVendor(name: string, pseudo_code: string) {
  if (demoMode())
    return mutateDemo((d) => {
      if (d.vendors.some((v) => v.name.toLowerCase() === name.toLowerCase()))
        throw new HttpError("A vendor with this name already exists.", 409);
      if (d.vendors.some(v => v.pseudo_code === pseudo_code))
        throw new HttpError("This vendor code is already in use.",409);
      const v = { id: randomUUID(), name, pseudo_code, active: true };
      d.vendors.push(v);
      return v;
    });
  try {
    return (
      await query<Vendor>(
        "insert into vendors(name,pseudo_code) values($1,$2) returning id,name,pseudo_code,active",
        [name,pseudo_code],
      )
    )[0];
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      throw new HttpError("A vendor with this name or code already exists.", 409);
    throw e;
  }
}
export async function updateVendor(id: string, changes: Partial<Pick<Vendor,"name"|"pseudo_code"|"active">>) {
  if (demoMode())
    return mutateDemo((d) => {
      const v = d.vendors.find((v) => v.id === id);
      if (!v) throw new HttpError("Vendor not found.", 404);
      if (d.vendors.some(other => other.id !== id &&
        ((changes.name !== undefined && other.name.toLowerCase() === changes.name.toLowerCase()) ||
         (changes.pseudo_code !== undefined && other.pseudo_code === changes.pseudo_code))))
        throw new HttpError("A vendor with this name or code already exists.",409);
      Object.assign(v, changes);
      return v;
    });
  try {
    const r = await query<Vendor>(
      "update vendors set name=coalesce($2,name),pseudo_code=coalesce($3,pseudo_code),active=coalesce($4,active) where id=$1 returning id,name,pseudo_code,active",
      [id, changes.name ?? null, changes.pseudo_code ?? null, changes.active ?? null],
    );
    if (!r[0]) throw new HttpError("Vendor not found.", 404);
    return r[0];
  } catch(e) {
    if ((e as {code?:string}).code === "23505") throw new HttpError("A vendor with this name or code already exists.",409);
    throw e;
  }
}
export async function addProductType(name: string) {
  if (demoMode()) return mutateDemo(d => {
    if (d.productTypes.some(t => t.name.toLowerCase() === name.toLowerCase()))
      throw new HttpError("A product type with this name already exists.",409);
    const value = {id:randomUUID(),name,active:true};
    d.productTypes.push(value); return value;
  });
  try {
    return (await query<ProductType>("insert into product_types(name) values($1) returning id,name,active",[name]))[0];
  } catch(e) {
    if ((e as {code?:string}).code === "23505") throw new HttpError("A product type with this name already exists.",409);
    throw e;
  }
}
export async function updateProductType(id: string, changes: Partial<Pick<ProductType,"name"|"active">>) {
  if (demoMode()) return mutateDemo(d => {
    const value=d.productTypes.find(t => t.id === id);
    if (!value) throw new HttpError("Product type not found.",404);
    if (changes.name !== undefined && d.productTypes.some(t => t.id !== id && t.name.toLowerCase() === changes.name!.toLowerCase()))
      throw new HttpError("A product type with this name already exists.",409);
    Object.assign(value,changes); return value;
  });
  try {
    const rows=await query<ProductType>("update product_types set name=coalesce($2,name),active=coalesce($3,active) where id=$1 returning id,name,active",[id,changes.name ?? null,changes.active ?? null]);
    if (!rows[0]) throw new HttpError("Product type not found.",404);
    return rows[0];
  } catch(e) {
    if ((e as {code?:string}).code === "23505") throw new HttpError("A product type with this name already exists.",409);
    throw e;
  }
}
export async function setRate(exchange_rate: number) {
  if (demoMode())
    return mutateDemo((d) => {
      d.settings.exchange_rate = exchange_rate;
      return d.settings;
    });
  const r = await query<Record<string, unknown>>(
    "update settings set exchange_rate=$1 where id=1 returning *",
    [exchange_rate],
  );
  if (!r[0]) throw new Error("Run the database migration.");
  return { id: 1, exchange_rate: Number(r[0].exchange_rate) };
}
export type Filters = ProductFilters;
export async function listProducts(f: Filters, all = false) {
  if (demoMode()) {
    const d = await readDemo();
    const alias=f.sku ? d.reservations.find(r=>r.sku===f.sku)?.product_id : undefined;
    if(alias)f={...f,sku:d.products.find(p=>p.id===alias)?.sku||f.sku};
    const rows = d.products
      .filter(
        (p) =>
          (!f.purchase_order || p.purchase_order_id === f.purchase_order) &&
          (!f.vendor || p.vendor_id === f.vendor) &&
          (!f.from || p.entry_date >= f.from) &&
          (!f.to || p.entry_date <= f.to) &&
          (!f.sku || p.sku === f.sku),
      )
      .sort(
        (a, b) =>
          b.entry_date.localeCompare(a.entry_date) ||
          b.created_at.localeCompare(a.created_at),
      );
    return {
      products: rows
        .slice(all ? 0 : (f.page - 1) * 25, all ? undefined : f.page * 25)
        .map((p) => ({
          ...p,
          purchase_order_code:d.purchaseOrders?.find(o=>o.id===p.purchase_order_id)?.code||null,
          vendors: {
            name:
              d.vendors.find((v) => v.id === p.vendor_id)?.name || "Unknown",
          },
          product_types: d.productTypes.find(t => t.id === p.product_type_id) || null,
        })),
      count: rows.length,
      totals: summarizeInventory(rows),
    };
  }
  if(f.sku) {
    const alias=await query<{sku:string}>("select p.sku from products p join sku_reservations r on r.product_id=p.id where r.sku=$1",[f.sku]);
    if(alias[0])f={...f,sku:alias[0].sku};
  }
  const { params, clause } = productFilter(f);
  const [rows, summary] = await Promise.all([
    query<Record<string, unknown>>(
      `select p.*,v.name as vendor_name,t.name as product_type_name,po.code as purchase_order_code from products p join vendors v on v.id=p.vendor_id left join product_types t on t.id=p.product_type_id left join purchase_orders po on po.id=p.purchase_order_id ${clause} order by p.entry_date desc,p.created_at desc,p.id ${all ? "" : `limit 25 offset $${params.length + 1}`}`,
      all ? params : [...params, (f.page - 1) * 25],
    ),
    query<Record<string, string>>(
      inventorySummarySql(clause),
      params,
    ),
  ]);
  const { count, ...totals } = summary[0];
  return {
    products: rows.map(productRow), count: Number(count),
    totals: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, Number(value)])) as InventoryTotals,
  };
}
export async function getProduct(id: string): Promise<Product | null> {
  if (demoMode())
    return (await readDemo()).products.find((p) => p.id === id) || null;
  const r = await query<Record<string, unknown>>(
    "select * from products where id=$1",
    [id],
  );
  return r[0] ? productRow(r[0]) : null;
}
async function getReservation(token: string): Promise<SkuReservation | null> {
  if (demoMode())
    return (
      (await readDemo()).reservations.find((r) => r.token === token) || null
    );
  const r = await query<Record<string, unknown>>(
    "select * from sku_reservations where token=$1",
    [token],
  );
  return r[0] ? reservationRow(r[0]) : null;
}
export async function reserveSku(input: z.infer<typeof reservationSchema>, savedRate?: number) {
  if(input.purchase_order_id){const po=await getPurchaseOrder(input.purchase_order_id);if(!po)throw new HttpError("Purchase order not found.",404);if(!po.exchange_rate)throw new HttpError("Set the exchange rate on this purchase order first.");savedRate=po.exchange_rate;input={...input,vendor_id:po.vendor_id,discount_percent:po.discount_percent,shipping_percent:po.shipping_percent};}
  const { vendors, settings } = await getConfig();
  const vendor = vendors.find((v) => v.id === input.vendor_id && v.active);
  if (!vendor) throw new HttpError("Select an active vendor.");
  if (!(savedRate || settings.exchange_rate))
    throw new HttpError("Set your exchange rate first.");
  const rate = savedRate || settings.exchange_rate!;
  const unit = calculatePricing({ ...input, exchange_rate: rate }).unit_gbp;
  const start = randomInt(1000);
  if (demoMode())
    return mutateDemo((d) => {
      if(input.purchase_order_id && !d.purchaseOrders?.some(po=>po.id===input.purchase_order_id&&!po.deleted_at))throw new HttpError("Purchase order was deleted. Refresh and retry.",409);
      const currentVendor = d.vendors.find(v => v.id === vendor.id);
      if (!currentVendor?.active || currentVendor.pseudo_code !== vendor.pseudo_code)
        throw new HttpError("Vendor settings changed. Try generating the barcode again.",409);
      for (let n = 0; n < 1000; n++) {
        const sku = buildSku(vendor.pseudo_code, unit, (start + n) % 1000);
        if (
          d.reservations.some((r) => r.sku === sku) ||
          d.products.some((p) => p.sku === sku)
        )
          continue;
        const r = {
          token: randomUUID(),
          sku,
          barcode_svg: generateBarcode(sku),
          vendor_id: vendor.id,
          unit_gbp: unit,
          exchange_rate: rate,
          redeemed: false,
        };
        d.reservations.push(r);
        return r;
      }
      throw new HttpError(
        "All 1,000 suffixes for this vendor prefix and price have been used. A longer suffix is needed.",
        409,
      );
    });
  const prefix = buildSku(vendor.pseudo_code, unit, 0).slice(0, -3);
  const used = new Set(
    (
      await query<{ sku: string }>(
        "select sku from sku_reservations where sku like $1",
        [prefix + "%"],
      )
    ).map((r) => r.sku),
  );
  for (let n = 0; n < 1000; n++) {
    const sku = buildSku(vendor.pseudo_code, unit, (start + n) % 1000);
    if (used.has(sku)) continue;
    const svg = generateBarcode(sku);
    const r = await query<Record<string, unknown>>(
      reserveSkuSql,
      [sku, vendor.id, unit, rate, svg,vendor.pseudo_code],
    );
    if (r[0]) return reservationRow(r[0]);
    const currentVendor = (await query<Vendor>("select id,name,pseudo_code,active from vendors where id=$1",[vendor.id]))[0];
    if (!currentVendor?.active || currentVendor.pseudo_code !== vendor.pseudo_code)
      throw new HttpError("Vendor settings changed. Try generating the barcode again.",409);
  }
  throw new HttpError(
    "All 1,000 suffixes for this vendor prefix and price have been used. A longer suffix is needed.",
    409,
  );
}
export async function saveProduct(
  input: z.infer<typeof productSchema>,
  id?: string,
) {
  const { vendors, productTypes } = await getConfig();
  const old = id ? await getProduct(id) : null;
  let purchaseOrderRate:number|undefined;
  const purchaseOrderId=old?.purchase_order_id||input.purchase_order_id;
  if(old && input.purchase_order_id && old.purchase_order_id!==input.purchase_order_id)throw new HttpError("Purchase order membership cannot be changed.",409);
  if(purchaseOrderId){const po=await getPurchaseOrder(purchaseOrderId);if(!po)throw new HttpError("Purchase order not found.",404);if(!po.exchange_rate)throw new HttpError("Set the exchange rate on this purchase order first.");purchaseOrderRate=po.exchange_rate;input={...input,purchase_order_id:po.id,vendor_id:po.vendor_id,entry_date:po.order_date,discount_percent:po.discount_percent,shipping_percent:po.shipping_percent};}
  if(old && !purchaseOrderId)input={...input,entry_date:old.entry_date};
  if (id && !old) throw new HttpError("Product not found.", 404);
  if (old && !old.sku)
    throw new HttpError(
      "Run the SKU backfill before editing older products.",
      409,
    );
  const vendor = vendors.find((v) => v.id === input.vendor_id);
  if (!vendor || (!vendor.active && old?.vendor_id !== input.vendor_id))
    throw new HttpError("Select an active vendor.");
  if (input.product_type_id) {
    const type = productTypes.find(t => t.id === input.product_type_id);
    if (!type || (!type.active && old?.product_type_id !== type.id))
      throw new HttpError("Select an active product type.");
  }
  let reserved =
    !old?.sku && input.sku_token ? await getReservation(input.sku_token) : null;
  if (!old?.sku && !reserved)
    throw new HttpError("Generate the SKU and barcode before saving.");
  if (reserved && !reserved.redeemed && reserved.sku.slice(0,3) !== vendor.pseudo_code)
    throw new HttpError("The vendor code changed. Refresh the entry and generate a new barcode.",409);
  const rate = purchaseOrderRate || old?.exchange_rate || reserved!.exchange_rate;
  const pricing = calculatePricing({ ...input, exchange_rate: rate });
  if (old?.sku && (old.sku.split("-")[1] !== encodePrice(pricing.unit_gbp) || old.vendor_id !== input.vendor_id)) {
    reserved = await reserveSku(input, rate);
  }

  if (
    reserved &&
    (reserved.vendor_id !== input.vendor_id ||
      reserved.unit_gbp !== pricing.unit_gbp ||
      reserved.exchange_rate !== rate)
  )
    throw new HttpError(
      "Pricing changed. Generate a new SKU before saving.",
      409,
    );
  const { updated_at, sku_token, ...fields } = input;
  const values = { ...fields, exchange_rate: rate };
  const sku = reserved?.sku || old!.sku!;
  const barcode_svg = reserved?.barcode_svg || old!.barcode_svg;
  if (demoMode())
    return mutateDemo((d) => {
      const reservation = reserved
        ? d.reservations.find((r) => r.token === reserved.token)
        : null;
      if(input.purchase_order_id && !d.purchaseOrders?.some(po=>po.id===input.purchase_order_id&&!po.deleted_at))throw new HttpError("Purchase order was deleted. Refresh and retry.",409);
      const currentVendor = d.vendors.find(v => v.id === input.vendor_id);
      if (!currentVendor || (!currentVendor.active && old?.vendor_id !== input.vendor_id))
        throw new HttpError("Select an active vendor.");
      if (reservation && !reservation.redeemed && reservation.sku.slice(0,3) !== currentVendor.pseudo_code)
        throw new HttpError("The vendor code changed. Refresh the entry and generate a new barcode.",409);
      if (input.product_type_id) {
        const currentType = d.productTypes.find(t => t.id === input.product_type_id);
        if (!currentType || (!currentType.active && old?.product_type_id !== currentType.id))
          throw new HttpError("Select an active product type.");
      }
      if (reservation?.redeemed && !id) {
        const p = d.products.find((p) => p.sku === sku);
        if (p && matches(p, values)) return p;
        throw new HttpError(
          "This SKU was already saved. Generate a new one.",
          409,
        );
      }
      if (
        input.photo_key &&
        d.products.some((p) => p.id !== id && p.photo_key === input.photo_key)
      )
        throw new HttpError(
          "This photo belongs to another product. Upload it again.",
          409,
        );
      d.vendorOrders ||= [];
      const month = input.entry_date.slice(0,7);
      let order = input.purchase_order_id ? {order_number:d.purchaseOrders!.find(o=>o.id===input.purchase_order_id)!.monthly_order_number} : d.vendorOrders.find(o => o.vendor_id === input.vendor_id && o.purchase_date === input.entry_date);
      if (!order) {
        order = {vendor_id:input.vendor_id,purchase_date:input.entry_date,order_number:1+Math.max(0,...d.vendorOrders.filter(o=>o.purchase_date.startsWith(month)).map(o=>o.order_number),...(d.purchaseOrders||[]).filter(o=>o.order_date.startsWith(month)).map(o=>o.monthly_order_number))};
        d.vendorOrders.push(order as {vendor_id:string;purchase_date:string;order_number:number});
      }
      const order_number = input.purchase_order_id ? d.purchaseOrders!.find(o=>o.id===input.purchase_order_id)!.monthly_order_number : order.order_number;
      const now = new Date().toISOString();
      if (id) {
        const index = d.products.findIndex((p) => p.id === id);
        if (index < 0) throw new HttpError("Product not found.", 404);
        if (d.products[index].updated_at !== updated_at)
          throw new HttpError(
            "This product changed. Refresh and try again.",
            409,
          );
        if (reservation) { reservation.redeemed = true; reservation.product_id = id; }
        const previous = d.reservations.find(r=>r.sku===d.products[index].sku);
        if(previous)previous.product_id=id;
        const p = {
          ...d.products[index],
          ...values,
          order_number,
          ...pricing,
          sku,
          barcode_svg,
          updated_at: now,
        };
        d.products[index] = p;
        return p;
      }
      if (!reservation || reservation.redeemed)
        throw new HttpError("Generate a new SKU before saving.", 409);
      reservation.redeemed = true;
      const p = {
        ...values,
        order_number,
        ...pricing,
        sku,
        barcode_svg,
        id: randomUUID(),
        created_at: now,
        updated_at: now,
      };
      reservation.product_id=p.id;
      d.products.push(p);
      return p;
    });
  const params = [
    fields.item_name,
    fields.description,
    fields.vendor_id,
    fields.entry_date,
    fields.price_inr,
    fields.quantity,
    fields.discount_percent,
    fields.shipping_percent,
    rate,
    fields.photo_key,
  ];
  let rows: Record<string, unknown>[];
  try {
    if (id && reserved) {
      rows = await query<Record<string, unknown>>(updateProductSkuSql,[...params,id,updated_at || null,fields.product_type_id,reserved.token,pricing.unit_gbp]);
    } else if (id) {
      rows = await query<Record<string, unknown>>(
        "update products set item_name=$1,description=$2,vendor_id=$3,entry_date=$4,price_inr=$5,quantity=$6,discount_percent=$7,shipping_percent=$8,exchange_rate=$9,photo_key=$10,product_type_id=$13 where id=$11 and updated_at=$12 returning *",
        [...params, id, updated_at || null,fields.product_type_id],
      );
    } else {
      rows = await query<Record<string, unknown>>(
        fields.purchase_order_id ? savePurchaseOrderProductSql : saveNewProductSql,
        [...params, reserved!.token, pricing.unit_gbp,fields.product_type_id,...(fields.purchase_order_id?[fields.purchase_order_id]:[])],
      );
      if (!rows.length) {
        const saved = await query<Record<string, unknown>>(
          "select * from products where sku=$1",
          [sku],
        );
        if (saved[0] && matches(productRow(saved[0]), values))
          return productRow(saved[0]);
        throw new HttpError(
          "This SKU is no longer available. Refresh the entry and generate a new barcode.",
          409,
        );
      }
    }
  } catch (e) {
    if ((e as { code?: string }).code === "23514")
      throw new HttpError("A setting changed. Check the selected product type and try again.",409);
    if ((e as { code?: string }).code === "23505")
      throw new HttpError("This photo or SKU belongs to another product.", 409);
    throw e;
  }
  if (!rows.length)
    throw new HttpError("This product changed. Refresh and try again.", 409);
  return productRow(rows[0]);
}
function matches(p: Product, values: Record<string, unknown>) {
  return Object.entries(values).every(([k, v]) => p[k as keyof Product] === v);
}
export async function deleteProduct(id: string, version: string) {
  if (demoMode())
    return mutateDemo((d) => {
      const p = d.products.find((p) => p.id === id);
      if (!p) throw new HttpError("Product not found.", 404);
      if (p.updated_at !== version)
        throw new HttpError(
          "This product changed. Refresh and try again.",
          409,
        );
      d.products = d.products.filter((p) => p.id !== id);
    });
  const r = await query(
    "delete from products where id=$1 and updated_at=$2 returning id",
    [id, version],
  );
  if (!r.length)
    throw new HttpError("This product changed. Refresh and try again.", 409);
}

function orderRow(row:Record<string,unknown>):PurchaseOrder{return {...row,notes:String(row.notes??""),shipping_percent:Number(row.shipping_percent),exchange_rate:row.exchange_rate===null?null:Number(row.exchange_rate),discount_percent:Number(row.discount_percent),sequence_number:Number(row.sequence_number),monthly_order_number:Number(row.monthly_order_number)} as PurchaseOrder;}
export async function listPurchaseOrders(filters:PurchaseOrderFilters={page:1}){
 if(demoMode()){
  const d=await readDemo();const rows=(d.purchaseOrders||[]).filter(o=>!o.deleted_at&&(!filters.vendor||o.vendor_id===filters.vendor)&&(!filters.from||o.order_date>=filters.from)&&(!filters.to||o.order_date<=filters.to)).sort((a,b)=>b.order_date.localeCompare(a.order_date)||b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
  return {orders:rows.slice((filters.page-1)*PURCHASE_ORDER_PAGE_SIZE,filters.page*PURCHASE_ORDER_PAGE_SIZE).map(po=>({...po,product_count:d.products.filter(p=>p.purchase_order_id===po.id).length})),count:rows.length,page:filters.page,pageSize:PURCHASE_ORDER_PAGE_SIZE};
 }
 const {clause,params}=purchaseOrderWhere(filters);
 const [rows,total]=await Promise.all([query<Record<string,unknown>>(purchaseOrderListSql(clause,params.length),[...params,(filters.page-1)*PURCHASE_ORDER_PAGE_SIZE]),query<{count:string}>(`select count(*) as count from purchase_orders po ${clause}`,params)]);
 return {orders:rows.map(r=>({...orderRow(r),product_count:Number(r.product_count)})),count:Number(total[0].count),page:filters.page,pageSize:PURCHASE_ORDER_PAGE_SIZE};
}
export async function getPurchaseOrder(id:string):Promise<PurchaseOrder|null>{
 if(demoMode())return (await readDemo()).purchaseOrders?.find(o=>o.id===id&&!o.deleted_at)||null;
 const rows=await query<Record<string,unknown>>("select * from purchase_orders where id=$1 and deleted_at is null",[id]);return rows[0]?orderRow(rows[0]):null;
}
export async function createPurchaseOrder(input:{vendor_id:string;order_date:string;discount_percent:number;exchange_rate:number;shipping_percent?:number;notes?:string}){
 if(demoMode())return mutateDemo(d=>{
  const v=d.vendors.find(v=>v.id===input.vendor_id&&v.active);if(!v)throw new HttpError("Select an active supplier.");
  d.purchaseOrders ||= [];const month=input.order_date.slice(0,7);
  let n=1+Math.max(0,...d.purchaseOrders.filter(o=>o.vendor_id===v.id).map(o=>o.sequence_number));
  while(d.purchaseOrders.some(o=>o.code===`${v.name}-${String(n).padStart(5,"0")}`))n++;
  if(n>99999)throw new HttpError("Supplier order sequence is exhausted.");
  const monthly=1+Math.max(0,...d.purchaseOrders.filter(o=>o.order_date.startsWith(month)).map(o=>o.monthly_order_number),...(d.vendorOrders||[]).filter(o=>o.purchase_date.startsWith(month)).map(o=>o.order_number),...(d.orderMonthNumbers||[]).filter(o=>o.order_month.startsWith(month)).map(o=>o.order_number));
  const po:PurchaseOrder={notes:input.notes??"",shipping_percent:input.shipping_percent??0,exchange_rate:input.exchange_rate,updated_at:new Date().toISOString(),id:randomUUID(),vendor_id:v.id,supplier_name:v.name,sequence_number:n,code:`${v.name}-${String(n).padStart(5,"0")}`,order_date:input.order_date,discount_percent:input.discount_percent,order_month:month+"-01",monthly_order_number:monthly,created_at:new Date().toISOString()};d.purchaseOrders.push(po);d.orderMonthNumbers ||= [];d.orderMonthNumbers.push({purchase_order_id:po.id,order_month:po.order_month,order_number:monthly});return po;
 });
 try{return orderRow((await query<Record<string,unknown>>("select * from create_purchase_order($1,$2,$3,$4,$5,$6)",[input.vendor_id,input.order_date,input.discount_percent,input.exchange_rate,input.shipping_percent??0,input.notes??""]))[0]);}catch(e){if((e as {code?:string}).code==='23514')throw new HttpError("Check the supplier, date and discount; supplier must be active.");throw e;}
}

export async function setPurchaseOrderTerms(id:string,changes:{exchange_rate?:number;shipping_percent?:number},version:string){
 for(let attempt=0;attempt<3;attempt++){
  const po=await getPurchaseOrder(id);if(!po)throw new HttpError("Purchase order not found.",404);
  if(po.updated_at!==version)throw new HttpError("This purchase order changed. Refresh and retry.",409);
  const rate=changes.exchange_rate??po.exchange_rate,shipping=changes.shipping_percent??po.shipping_percent;
  if(!rate)throw new HttpError("Set the purchase order exchange rate first.");
  const {products}=await listProducts({purchase_order:id,page:1},true);
  const {vendors}=await getConfig();const vendor=vendors.find(v=>v.id===po.vendor_id);if(!vendor)throw new HttpError("Supplier not found.",404);
  const reservations=demoMode()?(await readDemo()).reservations:await query<{sku:string;product_id:string|null}>("select sku,product_id from sku_reservations where vendor_id=$1",[po.vendor_id]);
  let plan;try{plan=orderRatePlan(products,vendor.pseudo_code,rate,reservations,shipping);}catch(e){throw new HttpError((e as Error).message,409);}
  if(demoMode())return mutateDemo(d=>{
   const current=d.purchaseOrders?.find(o=>o.id===id&&!o.deleted_at);
   const currentProducts=d.products.filter(p=>p.purchase_order_id===id);
   if(!current || current.updated_at!==version || currentProducts.length!==plan.length || plan.some(item=>!currentProducts.some(p=>p.id===item.id && p.updated_at===item.updated_at)))throw new HttpError("Order products changed. Refresh and retry.",409);
   if(plan.some(item=>d.reservations.some(r=>r.sku===item.sku && r.product_id!==item.id && !currentProducts.some(p=>p.id===item.id && p.sku===item.sku))))throw new HttpError("SKU conflict. Retry the rate change.",409);
   const now=new Date().toISOString();current.exchange_rate=rate;current.shipping_percent=shipping;current.updated_at=now;
   for(const item of plan){
    const p=currentProducts.find(p=>p.id===item.id)!;
    if(p.sku!==item.sku){
     const previous=d.reservations.find(r=>r.sku===p.sku);if(previous)previous.product_id=p.id;
     const existing=d.reservations.find(r=>r.sku===item.sku);
     if(existing)Object.assign(existing,{product_id:p.id,unit_gbp:item.unit_gbp,exchange_rate:rate,barcode_svg:item.barcode_svg,redeemed:true});
     else d.reservations.push({token:randomUUID(),sku:item.sku,product_id:p.id,vendor_id:p.vendor_id,unit_gbp:item.unit_gbp,exchange_rate:rate,barcode_svg:item.barcode_svg,redeemed:true});
    }
    Object.assign(p,calculatePricing({...p,discount_percent:current.discount_percent,shipping_percent:shipping,exchange_rate:rate}),{discount_percent:current.discount_percent,shipping_percent:shipping,exchange_rate:rate,sku:item.sku,barcode_svg:item.barcode_svg,updated_at:now});
   }
   return {...current,products_updated:plan.length};
  });
  try{
   const rows=await query<Record<string,unknown>>("select * from set_purchase_order_terms($1,$2,$3,$4,$5::jsonb)",[id,rate,shipping,version,JSON.stringify(plan)]);
   return {...orderRow(rows[0]),products_updated:plan.length};
  }catch(e){const code=(e as {code?:string}).code;if(code==='23505')continue;if(code==='40001')throw new HttpError("Order products changed. Refresh and retry.",409);throw e;}
 }
 throw new HttpError("SKU allocation changed. Retry the rate change.",409);
}

export async function setPurchaseOrderNotes(id:string,notes:string,version:string){
 if(demoMode())return mutateDemo(d=>{
  const po=d.purchaseOrders?.find(o=>o.id===id&&!o.deleted_at);
  if(!po)throw new HttpError("Purchase order not found.",404);
  if(po.updated_at!==version)throw new HttpError("This purchase order changed. Refresh and retry.",409);
  po.notes=notes;po.updated_at=new Date().toISOString();return po;
 });
 const rows=await query<Record<string,unknown>>(updatePurchaseOrderNotesSql,[id,notes,version]);
 if(!rows.length)throw new HttpError("This purchase order changed. Refresh and retry.",409);
 return orderRow(rows[0]);
}

export async function setPurchaseOrderDate(id:string,date:string,version:string){
 if(demoMode())return mutateDemo(d=>{
  const po=d.purchaseOrders?.find(o=>o.id===id&&!o.deleted_at);
  if(!po)throw new HttpError("Purchase order not found.",404);
  if(po.updated_at!==version)throw new HttpError("This purchase order changed. Refresh and retry.",409);
  d.orderMonthNumbers ||= [];
  const month=date.slice(0,7)+"-01";
  if(month!==po.order_month){
   let number=d.orderMonthNumbers.find(o=>o.purchase_order_id===id && o.order_month===month)?.order_number;
   if(!number){number=1+Math.max(0,...d.orderMonthNumbers.filter(o=>o.order_month===month).map(o=>o.order_number),...(d.vendorOrders||[]).filter(o=>o.purchase_date.startsWith(date.slice(0,7))).map(o=>o.order_number),...(d.purchaseOrders||[]).filter(o=>o.order_month===month).map(o=>o.monthly_order_number));d.orderMonthNumbers.push({purchase_order_id:id,order_month:month,order_number:number});}
   po.order_month=month;po.monthly_order_number=number;
  }
  const now=new Date().toISOString();po.order_date=date;po.updated_at=now;let count=0;
  for(const p of d.products)if(p.purchase_order_id===id){p.entry_date=date;p.order_number=po.monthly_order_number;p.updated_at=now;count++;}
  return {...po,products_updated:count};
 });
 try{
  const rows=await query<Record<string,unknown>>("select po.*,(select count(*) from products where purchase_order_id=$1) as products_updated from set_purchase_order_date($1,$2,$3) po",[id,date,version]);
  return {...orderRow(rows[0]),products_updated:Number(rows[0].products_updated)};
 }catch(e){if((e as {code?:string}).code==='40001')throw new HttpError("This purchase order changed. Refresh and retry.",409);throw e;}
}

export async function deletePurchaseOrder(id:string,version:string,expectedCount:number){
 if(demoMode())return mutateDemo(d=>{
  const po=d.purchaseOrders?.find(o=>o.id===id&&!o.deleted_at);
  if(!po || po.updated_at!==version)throw new HttpError("This purchase order changed. Refresh and retry.",409);
  const products=d.products.filter(p=>p.purchase_order_id===id);
  if(products.length!==expectedCount)throw new HttpError("Order products changed. Refresh and confirm again.",409);
  const ids=new Set(products.map(p=>p.id));d.products=d.products.filter(p=>!ids.has(p.id));
  for(const r of d.reservations)if(r.product_id&&ids.has(r.product_id))delete r.product_id;
  po.deleted_at=new Date().toISOString();po.updated_at=po.deleted_at;
  return {ok:true,products_deleted:products.length};
 });
 try{const rows=await query<{products_deleted:number}>("select delete_purchase_order($1,$2,$3) as products_deleted",[id,version,expectedCount]);return {ok:true,products_deleted:Number(rows[0].products_deleted)};}
 catch(e){if((e as {code?:string}).code==='40001')throw new HttpError("The purchase order or its products changed. Refresh and confirm again.",409);throw e;}
}
