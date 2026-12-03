"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {Plus} from "lucide-react";
import {api,today,displayDate} from "@/lib/client";
import type {PurchaseOrder,Vendor} from "@/lib/types";
export function PurchaseOrders(){
 const router=useRouter();const [orders,setOrders]=useState<PurchaseOrder[]>([]),[vendors,setVendors]=useState<Vendor[]>([]);
 const [creating,setCreating]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [vendor,setVendor]=useState(""),[date,setDate]=useState(today()),[discount,setDiscount]=useState("0");
 useEffect(()=>{let live=true;Promise.all([api<{orders:PurchaseOrder[]}>("/api/purchase-orders"),api<{vendors:Vendor[]}>("/api/config")]).then(([p,c])=>{if(live){setOrders(p.orders);setVendors(c.vendors);}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
 const selectedVendor=vendors.find(v=>v.id===vendor);
 const nextNumber=1+Math.max(0,...orders.filter(o=>o.vendor_id===vendor).map(o=>o.sequence_number));
 const previewCode=selectedVendor ? `${selectedVendor.name}-${String(nextNumber).padStart(5,"0")}` : "";
 async function create(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const po=await api<PurchaseOrder>("/api/purchase-orders",{method:"POST",body:JSON.stringify({vendor_id:vendor,order_date:date,discount_percent:Number(discount)})});setOrders(current=>[po,...current]);setCreating(false);router.push(`/purchase-orders/${po.id}`);router.refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><div className="page-heading"><div><span className="eyebrow">SUPPLIER PURCHASES</span><h1>Purchase Orders</h1><p className="muted">Create an order, then add its products to inventory.</p></div><button className="button primary" disabled={loading} onClick={()=>setCreating(true)}><Plus size={18}/>New purchase order</button></div>
 {error?<p className="error" role="alert">{error}</p>:null}
 {creating?<form className="card po-form" onSubmit={create}><h2>New purchase order</h2><div className="field-grid"><label>Supplier name<select required value={vendor} onChange={e=>setVendor(e.target.value)}><option value="">Select a supplier</option>{vendors.filter(v=>v.active).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label><label>Purchase order ID<input readOnly value={previewCode} placeholder="Assigned when created"/></label><label>Date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label>Discount (%)<input type="number" min="0" max="100" step="0.01" required value={discount} onChange={e=>setDiscount(e.target.value)}/></label></div><p className="field-hint">The final purchase order ID is assigned when created as SupplierName-00001, incrementing separately for each supplier. This discount applies to every product in the order.</p><div className="register-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setCreating(false)}>Cancel</button><button className="button primary" disabled={busy||!vendor}>{busy?'Creating…':'Create purchase order'}</button></div></form>:null}
 <section className="card"><div className="table-title"><h2>Purchase orders</h2><span className="count-pill">{orders.length} orders</span></div>{loading?<p className="po-empty">Loading orders…</p>:orders.length?<div className="table-scroll"><table><thead><tr><th>Purchase order ID</th><th>Supplier name</th><th>Date</th><th>Discount</th></tr></thead><tbody>{orders.map(po=><tr key={po.id}><td><Link href={`/purchase-orders/${po.id}`}>{po.code}</Link></td><td>{po.supplier_name}</td><td>{displayDate(po.order_date)}</td><td>{po.discount_percent}%</td></tr>)}</tbody></table></div>:<div className="po-empty"><h3>Your supplier orders start here</h3><p>Create your first purchase order to add products. Existing stock remains available in Inventory.</p></div>}</section></>;
}
