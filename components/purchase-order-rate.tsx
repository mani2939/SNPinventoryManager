"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {api} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderRate({order}:{order:PurchaseOrder}){
 const router=useRouter();const [rate,setRate]=useState(order.exchange_rate?String(order.exchange_rate):""),[version,setVersion]=useState(order.updated_at),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");setSuccess("");try{const result=await api<PurchaseOrder&{products_updated:number}>(`/api/purchase-orders/${order.id}`,{method:"PATCH",body:JSON.stringify({exchange_rate:Number(rate),updated_at:version})});setVersion(result.updated_at);setSuccess(`Exchange rate saved. ${result.products_updated} products updated, including prices, SKUs and labels.`);router.refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="card po-form" id="exchange-rate"><h2>Purchase order exchange rate</h2>{!order.exchange_rate?<p className="notice">Set this order’s exchange rate before adding products. Existing product costs stay unchanged until you save a rate.</p>:null}<form onSubmit={save}><label>INR per 1 GBP<input type="number" min="0.0001" max="100000" step="0.0001" required value={rate} onChange={e=>setRate(e.target.value)}/></label><p className="field-hint">Applies to every product in this order. Saving recalculates GBP costs, retail prices and SKU/barcodes together. Reprint labels and download fresh exports after a rate change.</p>{error?<p role="alert" className="error">{error}</p>:null}{success?<p role="status" className="success">{success}</p>:null}<button className="button primary" disabled={busy}>{busy?"Updating all products…":"Save exchange rate"}</button></form></section>;
}
