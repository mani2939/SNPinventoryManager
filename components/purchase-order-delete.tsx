"use client";
import {useEffect,useRef,useState} from "react";
import {Trash2} from "lucide-react";
import {api} from "@/lib/client";
import type {PurchaseOrder} from "@/lib/types";
export function PurchaseOrderDelete({order,onDeleted}:{order:PurchaseOrder&{product_count:number};onDeleted:()=>void}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="icon-button danger" title="Delete purchase order" aria-label={`Delete purchase order ${order.code}`} onClick={()=>setOpen(true)}><Trash2 size={17}/></button>{open?<DeleteConfirmation order={order} close={()=>setOpen(false)} onDeleted={onDeleted}/>:null}</>;
}
function DeleteConfirmation({order,close,onDeleted}:{order:PurchaseOrder&{product_count:number};close:()=>void;onDeleted:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{ref.current?.showModal();},[]);
 async function remove(){if(busy)return;setBusy(true);setError("");try{await api(`/api/purchase-orders/${order.id}`,{method:"DELETE",body:JSON.stringify({confirm:true,updated_at:order.updated_at,product_count:order.product_count})});close();onDeleted();}catch(e){setError((e as Error).message);setBusy(false);}}
 return <dialog ref={ref} className="modal" aria-labelledby={`delete-po-${order.id}`} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
  <h2 id={`delete-po-${order.id}`}>Delete purchase order?</h2>
  <p><strong>{order.code}</strong> and all <strong>{order.product_count} products</strong> under it will be removed from Inventory. This cannot be undone.</p>
  {error?<p className="error" role="alert">{error}</p>:null}
  <div className="modal-actions"><button type="button" autoFocus className="button secondary" disabled={busy} onClick={close}>Keep purchase order</button><button type="button" className="button delete-button" disabled={busy} onClick={remove}>{busy?"Deleting…":"Delete PO and products"}</button></div>
 </dialog>;
}
