import {test} from "node:test";
import assert from "node:assert/strict";
import {PDFDocument,PDFName} from "pdf-lib";
import {barcodeLabelsPdf} from "../lib/label-pdf";
import type {Product} from "../lib/types";
test("batch label PDF contains exactly one 38x15mm page per piece",async()=>{
 const products=Array.from({length:10},(_,i)=>({sku:`AAA-OZUG-00${i}`,item_name:"Studs",entry_date:"2026-12-03",retail_gbp:23.55,order_number:1,quantity:4} as Product));
 const pdf=await PDFDocument.load(await barcodeLabelsPdf(products));assert.equal(pdf.getPageCount(),40);
 for(const page of pdf.getPages()){assert.ok(Math.abs(page.getWidth()-38*72/25.4)<0.001);assert.ok(Math.abs(page.getHeight()-15*72/25.4)<0.001);}
 await assert.rejects(()=>barcodeLabelsPdf([{...products[0],sku:null}]));
 await assert.rejects(()=>barcodeLabelsPdf([]));
 // A zoomable vector PDF must not contain a raster label image.
 for(const [,object] of pdf.context.enumerateIndirectObjects()){
  if("dict" in object)assert.notEqual((object as any).dict.get(PDFName.of("Subtype"))?.toString(),"/Image");
 }
});
