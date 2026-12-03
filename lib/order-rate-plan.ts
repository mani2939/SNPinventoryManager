import {randomInt} from "node:crypto";
import {calculatePricing} from "./pricing";
import {encodePrice,buildSku} from "./sku";
import {generateBarcode} from "./barcode";
import type {Product} from "./types";
export type RateReservation={sku:string;product_id?:string|null};
export function orderRatePlan(products:Product[],vendorCode:string,rate:number,reservations:RateReservation[],shipping?:number){
 const used=new Set(reservations.map(r=>r.sku));
 return products.map(p=>{
  const unit=calculatePricing({...p,exchange_rate:rate,shipping_percent:shipping??p.shipping_percent}).unit_gbp,encoded=encodePrice(unit);
  let sku=p.sku;
  if(!sku || sku.split('-')[1]!==encoded){
   sku=reservations.find(r=>r.product_id===p.id && r.sku.split('-')[1]===encoded)?.sku||null;
   if(!sku){const start=randomInt(1000);for(let n=0;n<1000;n++){const candidate=buildSku(vendorCode,unit,(start+n)%1000);if(!used.has(candidate)){sku=candidate;used.add(candidate);break;}}}
   if(!sku)throw new Error("All SKU suffixes for a revised cost are in use. The order was not changed.");
  }
  return {id:p.id,updated_at:p.updated_at,sku,barcode_svg:sku===p.sku && p.barcode_svg?p.barcode_svg:generateBarcode(sku),unit_gbp:unit};
 });
}
