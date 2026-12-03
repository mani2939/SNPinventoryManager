import {redirect,notFound} from "next/navigation";
import {z} from "zod";
import {authenticated} from "@/lib/auth";
import {getPurchaseOrder} from "@/lib/repository";
import {ProductForm} from "@/components/product-form";
export default async function Page({params}:{params:Promise<{id:string}>}){
 if(!await authenticated())redirect('/login');const {id}=await params;
 if(!z.string().uuid().safeParse(id).success)notFound();const po=await getPurchaseOrder(id);if(!po)notFound();
 if(!po.exchange_rate)redirect(`/purchase-orders/${id}#exchange-rate`);
 return <ProductForm purchaseOrder={po}/>;
}
