import Link from "next/link";
import {redirect,notFound} from "next/navigation";
import {z} from "zod";
import {authenticated} from "@/lib/auth";
import {getPurchaseOrder,listProducts} from "@/lib/repository";
import {OrderLabelPrinter} from "@/components/order-label-printer";
export default async function Page({params}:{params:Promise<{id:string}>}){
 if(!await authenticated())redirect("/login");const {id}=await params;
 if(!z.string().uuid().safeParse(id).success)notFound();const po=await getPurchaseOrder(id);if(!po)notFound();
 const {products}=await listProducts({purchase_order:id,page:1},true);
 if(!products.length || products.some(p=>!p.sku))return <section className="card po-empty"><h1>{po.code}</h1><p>{products.length?"Some products need a SKU before the complete order can be printed. Save those products first.":"This purchase order has no products to print yet."}</p><Link className="button secondary" href={`/purchase-orders/${id}`}>Back to purchase order</Link></section>;
 return <OrderLabelPrinter orderId={id} orderCode={po.code} products={products.map(({id,item_name,sku,entry_date,order_number,retail_gbp,quantity})=>({quantity,id,item_name,sku,entry_date,order_number,retail_gbp,barcode_svg:null}))}/>;
}
