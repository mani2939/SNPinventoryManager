"use client";
import {labelQuantity} from "@/lib/label-quantity";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Printer} from "lucide-react";
import {ProductLabel,type ProductLabelData} from "./product-label";
import {LABEL_WIDTH_MM,LABEL_HEIGHT_MM} from "@/lib/label-size";
export function OrderLabelPrinter({products,orderId,orderCode}:{products:ProductLabelData[];orderId:string;orderCode:string}){
 const labelCount=products.reduce((sum,p)=>sum+labelQuantity(p.quantity),0);
 const sheet=useRef<HTMLDivElement>(null),printed=useRef(false);
 const [ready,setReady]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  Promise.all(Array.from(sheet.current?.querySelectorAll("img")||[]).map(img=>img.decode())).then(()=>{
   if(!active)return;setReady(true);
   if(!printed.current){printed.current=true;try{window.print();}catch{setError("Automatic printing was blocked. Use your browser’s Print command.");}}
  }).catch(()=>{if(active)setError("Some labels could not load. Refresh this page and try again before printing.");});
  return()=>{active=false;};
 },[]);
 return <><div className="print-controls"><div className="page-heading"><div><span className="eyebrow">PURCHASE ORDER LABELS</span><h1>{orderCode}</h1><p>{labelCount} labels · 38 × 15 mm · one per piece</p></div><Link className="button secondary" href={`/purchase-orders/${orderId}`}>Back to purchase order</Link></div><p className="notice">Select 38 × 15 mm stock, print all pages at 100% scale, and turn off browser headers and footers.</p>{error?<p role="alert" className="error">{error}</p>:null}<button className="button primary" disabled={!ready} onClick={()=>window.print()}><Printer size={17}/>{ready?"Print Bar codes":"Preparing all labels…"}</button></div>
 <style>{`@media print{@page{size:${LABEL_WIDTH_MM}mm ${LABEL_HEIGHT_MM}mm;margin:0}.printed-label{width:${LABEL_WIDTH_MM}mm!important;height:${LABEL_HEIGHT_MM}mm!important;}}`}</style>
 <div ref={sheet} className="labels-sheet" style={{"--label-width":`${LABEL_WIDTH_MM}mm`,"--label-height":`${LABEL_HEIGHT_MM}mm`} as React.CSSProperties}>{products.flatMap(p=>Array.from({length:labelQuantity(p.quantity)},(_,copy)=><article className="printed-label" key={`${p.id}-${copy}`}><ProductLabel product={p}/></article>))}</div></>;
}
