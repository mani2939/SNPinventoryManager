"use client";
import {useState} from "react";
import {Pencil,Check,X} from "lucide-react";
import {api} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderRate({order,onSaved,field="exchange_rate"}:{order:PurchaseOrder;field?:"exchange_rate"|"shipping_percent";onSaved:(order:PurchaseOrder)=>void}){
 const shipping=field==="shipping_percent",label=shipping?"shipping percentage":"exchange rate";
 const [editing,setEditing]=useState(false),[rate,setRate]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 function edit(){setRate(order[field]!==null?String(order[field]):"");setError("");setSuccess("");setEditing(true);}
 function cancel(){if(!busy){setEditing(false);setError("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError("");
  try{
   const result=await api<PurchaseOrder&{products_updated:number}>(`/api/purchase-orders/${order.id}`,{method:"PATCH",body:JSON.stringify({[field]:Number(rate),updated_at:order.updated_at})});
   onSaved(result);setEditing(false);setSuccess(`${result.products_updated} products updated. Reprint labels and download fresh exports.`);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="po-rate-cell">
  {editing?<form onSubmit={save} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();cancel();}}}>
   <div className="po-rate-controls"><input autoFocus aria-label={`${shipping?"Shipping %":"INR per 1 GBP"} for ${order.code}`} type="number" min={shipping?"0":"0.0001"} max={shipping?"1000":"100000"} step={shipping?"0.01":"0.0001"} required value={rate} disabled={busy} onChange={e=>setRate(e.target.value)}/><button className="icon-button" title={`Save ${label}`} aria-label={`Save ${label} for ${order.code}`} disabled={busy}><Check size={16}/></button><button type="button" className="icon-button" title="Cancel" aria-label={`Cancel ${label} edit`} disabled={busy} onClick={cancel}><X size={16}/></button></div>
   <small className="muted">{busy?"Updating all products…":`${shipping?"Shipping %":"INR per £1"} · Updates all order products`}</small>
  </form>:<div className="po-rate-controls"><span>{shipping?`${order.shipping_percent}%`:order.exchange_rate?`£1 = ₹${order.exchange_rate}`:"Not set"}</span><button type="button" className="icon-button" title={`Edit ${label}`} aria-label={`Edit ${label} for ${order.code}`} onClick={edit}><Pencil size={15}/></button></div>}
  {error?<small className="error" role="alert">{error}</small>:null}
  {success?<small className="muted" role="status">{success}</small>:null}
 </div>;
}
