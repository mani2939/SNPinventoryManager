"use client";
import {useState} from "react";
import {Pencil,Check,X} from "lucide-react";
import {api} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderRate({order,onSaved}:{order:PurchaseOrder;onSaved:(order:PurchaseOrder)=>void}){
 const [editing,setEditing]=useState(false),[rate,setRate]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 function edit(){setRate(order.exchange_rate?String(order.exchange_rate):"");setError("");setSuccess("");setEditing(true);}
 function cancel(){if(!busy){setEditing(false);setError("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError("");
  try{
   const result=await api<PurchaseOrder&{products_updated:number}>(`/api/purchase-orders/${order.id}`,{method:"PATCH",body:JSON.stringify({exchange_rate:Number(rate),updated_at:order.updated_at})});
   onSaved(result);setEditing(false);setSuccess(`${result.products_updated} products updated. Reprint labels and download fresh exports.`);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="po-rate-cell">
  {editing?<form onSubmit={save} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();cancel();}}}>
   <div className="po-rate-controls"><input autoFocus aria-label={`INR per 1 GBP for ${order.code}`} type="number" min="0.0001" max="100000" step="0.0001" required value={rate} disabled={busy} onChange={e=>setRate(e.target.value)}/><button className="icon-button" title="Save exchange rate" aria-label={`Save exchange rate for ${order.code}`} disabled={busy}><Check size={16}/></button><button type="button" className="icon-button" title="Cancel" aria-label="Cancel exchange rate edit" disabled={busy} onClick={cancel}><X size={16}/></button></div>
   <small className="muted">{busy?"Updating all products…":"INR per £1 · Updates all order products"}</small>
  </form>:<div className="po-rate-controls"><span>{order.exchange_rate?`£1 = ₹${order.exchange_rate}`:"Not set"}</span><button type="button" className="icon-button" title="Edit exchange rate" aria-label={`Edit exchange rate for ${order.code}`} onClick={edit}><Pencil size={15}/></button></div>}
  {error?<small className="error" role="alert">{error}</small>:null}
  {success?<small className="muted" role="status">{success}</small>:null}
 </div>;
}
