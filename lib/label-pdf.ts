import {labelQuantity} from "./label-quantity";
import {PDFDocument} from "pdf-lib";
import {printableLabelPng} from "./printable-label";
import {LABEL_WIDTH_MM,LABEL_HEIGHT_MM} from "./label-size";
import type {Product} from "./types";
export async function barcodeLabelsPdf(products:Product[]) {
 if(!products.length)throw new Error("No products match these filters.");
 const doc=await PDFDocument.create();
 doc.setTitle("Shapes and Pieces barcode labels – 38 × 15 mm");
 const width=LABEL_WIDTH_MM*72/25.4,height=LABEL_HEIGHT_MM*72/25.4;
 for(const product of products){
  if(!product.sku)throw new Error("Some products need a SKU before labels can be printed.");
  const image=await doc.embedPng(await printableLabelPng({...product,sku:product.sku}));
  for(let copy=0;copy<labelQuantity(product.quantity);copy++){
   const page=doc.addPage([width,height]);page.drawImage(image,{x:0,y:0,width,height});
  }
 }
 return doc.save();
}
