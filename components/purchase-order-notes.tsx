"use client";
import {useState} from "react";
import {Pencil,Check,X} from "lucide-react";
import {api} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderNotes({order,onSaved}:{order:PurchaseOrder;onSaved:(order:PurchaseOrder)=>void}){
 const [editing,setEditing]=useState(false),[notes,setNotes]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 function edit(){setNotes(order.notes||"");setError("");setSaved(false);setEditing(true);}
 function cancel(){if(!busy){setEditing(false);setError("");}}
 async function save(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError("");try{
  const updated=await api<PurchaseOrder>(`/api/purchase-orders/${order.id}/notes`,{method:"PATCH",body:JSON.stringify({notes,updated_at:order.updated_at})});onSaved(updated);setEditing(false);setSaved(true);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <div className="po-notes-cell">{editing?<form onSubmit={save} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();cancel();}}}>
  <textarea autoFocus rows={3} maxLength={5000} aria-label={`Notes for ${order.code}`} value={notes} disabled={busy} onChange={e=>setNotes(e.target.value)}/>
  <div className="po-rate-controls"><button className="icon-button" title="Save notes" aria-label={`Save notes for ${order.code}`} disabled={busy}><Check size={16}/></button><button type="button" className="icon-button" title="Cancel" aria-label="Cancel notes edit" disabled={busy} onClick={cancel}><X size={16}/></button><small className="muted">{busy?"Saving…":`${notes.length}/5000`}</small></div>
 </form>:<><span className="po-notes-preview">{order.notes||"—"}</span><button type="button" className="icon-button" title="Edit notes" aria-label={`Edit notes for ${order.code}`} onClick={edit}><Pencil size={15}/></button></>}
 {error?<small className="error" role="alert">{error}</small>:null}{saved?<small className="muted" role="status">Notes saved.</small>:null}</div>;
}
