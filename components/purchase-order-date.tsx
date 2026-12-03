"use client";
import {useState} from "react";
import {Pencil,Check,X} from "lucide-react";
import {api,displayDate} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderDate({order,onSaved}:{order:PurchaseOrder;onSaved:(order:PurchaseOrder)=>void}){
 const [editing,setEditing]=useState(false),[date,setDate]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 function edit(){setDate(order.order_date);setError("");setSuccess("");setEditing(true);}
 function cancel(){if(!busy){setEditing(false);setError("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError("");
  try{
   const result=await api<PurchaseOrder&{products_updated:number}>(`/api/purchase-orders/${order.id}/date`,{method:"PATCH",body:JSON.stringify({order_date:date,updated_at:order.updated_at})});
   onSaved(result);setEditing(false);setSuccess(`${result.products_updated} product dates updated. Reprint labels and download fresh exports.`);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="po-date-cell">
  {editing?<form onSubmit={save} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();cancel();}}}>
   <div className="po-rate-controls"><input autoFocus aria-label={`Purchase order date for ${order.code}`} type="date" required value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/><button className="icon-button" title={`Save date`} aria-label={`Save date for ${order.code}`} disabled={busy}><Check size={16}/></button><button type="button" className="icon-button" title="Cancel" aria-label={`Cancel date edit`} disabled={busy} onClick={cancel}><X size={16}/></button></div>
   <small className="muted">{busy?"Updating all products…":"Updates all order products"}</small>
  </form>:<div className="po-rate-controls"><span>{displayDate(order.order_date)}</span><button type="button" className="icon-button" title={`Edit date`} aria-label={`Edit date for ${order.code}`} onClick={edit}><Pencil size={15}/></button></div>}
  {error?<small className="error" role="alert">{error}</small>:null}
  {success?<small className="muted" role="status">{success}</small>:null}
 </div>;
}
