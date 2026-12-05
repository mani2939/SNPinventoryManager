import {creationEpochSeconds,sortProductsByCreation} from "@/lib/product-creation";
import Link from "next/link";
import {redirect,notFound} from "next/navigation";
import {z} from "zod";
import {authenticated} from "@/lib/auth";
import {getPurchaseOrder,listProducts} from "@/lib/repository";
import {money,displayDate} from "@/lib/client";
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{creation?:string}>}){
 if(!await authenticated())redirect('/login');
 const {id}=await params;if(!z.string().uuid().safeParse(id).success)notFound();
 const po=await getPurchaseOrder(id);if(!po)notFound();
 const {products,totals}=await listProducts({purchase_order:id,page:1},true);
 const creation=(await searchParams).creation==="desc"?"desc":"asc";
 const orderedProducts=sortProductsByCreation(products,creation);
 return <><div className="page-heading"><div><span className="eyebrow">PURCHASE ORDER</span><h1>{po.code}</h1><p className="muted">{po.supplier_name} · {displayDate(po.order_date)} · {po.discount_percent}% discount · {po.shipping_percent}% shipping{po.exchange_rate?` · £1 = ₹${po.exchange_rate}`:" · Exchange rate not set"}</p></div><Link className="button primary" href={po.exchange_rate?`/purchase-orders/${id}/products/new`:"/purchase-orders"}>{po.exchange_rate?"Add product":"Set exchange rate in PO list"}</Link></div>
 <section className="card po-summary"><div><span>Supplier</span><strong>{po.supplier_name}</strong><small>{po.code}</small></div><div><span>Products / pieces</span><strong>{products.length} / {totals.quantity}</strong></div><div><span>Purchase total without shipping · INR</span><strong>{money(totals.total_after_discount,'INR')}</strong></div><div><span>Purchase total · INR</span><strong>{money(totals.final_total_inr,'INR')}</strong></div><div><span>Purchase total · GBP</span><strong>{money(totals.batch_gbp,'GBP')}</strong></div></section>
 {po.notes?<section className="card po-order-notes"><h2>Notes</h2><p>{po.notes}</p></section>:null}
 <section className="card"><div className="table-title"><div><h2>Order products</h2><p>These products also appear in Inventory. The order discount applies to each item.</p></div><div className="register-actions"><a href={`/api/products/export?purchase_order=${id}&creation=${creation}`} className="button secondary">Download to Excel</a><Link href="/purchase-orders" className="button secondary">All purchase orders</Link></div></div>
 {products.length?<div className="table-scroll"><table><thead><tr><th scope="col">No.</th><th>Product</th><th>SKU</th><th scope="col" aria-sort={creation==="asc"?"ascending":"descending"}><Link href={`?creation=${creation==="asc"?"desc":"asc"}`} title="Unix epoch time in seconds" aria-label={`Sort creation time ${creation==="asc"?"newest":"oldest"} first`}>Creation time {creation==="asc"?"↑":"↓"}</Link></th><th>INR before discount</th><th>Quantity</th><th>Discount</th><th>Final total INR</th><th>Cost per piece GBP</th><th>Retail per piece GBP</th></tr></thead><tbody>{orderedProducts.map((p,index)=><tr key={p.id}><td>{index+1}</td><td><Link href={`/products/${p.id}`}>{p.item_name}</Link></td><td>{p.sku}</td><td>{creationEpochSeconds(p.created_at)??"—"}</td><td>{money(p.price_inr,'INR')}</td><td>{p.quantity}</td><td>{p.discount_percent}%</td><td>{money(p.final_total_inr,'INR')}</td><td>{money(p.unit_gbp,'GBP')}</td><td>{money(p.retail_gbp,'GBP')}</td></tr>)}</tbody></table></div>:<div className="po-empty"><h3>No products yet</h3><p>Add the items purchased from {po.supplier_name}. Each product will inherit this order’s date and discount.</p><Link className="button primary" href={`/purchase-orders/${id}/products/new`}>Add first product</Link></div>}</section></>;
}
