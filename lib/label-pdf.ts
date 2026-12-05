import {labelQuantity} from "./label-quantity";
import {PDFDocument,rgb,pushGraphicsState,popGraphicsState,concatTransformationMatrix} from "pdf-lib";
import {printableLabelVectorPaths} from "./printable-label";
import {LABEL_WIDTH_MM,LABEL_HEIGHT_MM,LABEL_SVG_WIDTH} from "./label-size";
import type {Product} from "./types";
export async function barcodeLabelsPdf(products:Product[]) {
 if(!products.length)throw new Error("No products match these filters.");
 const doc=await PDFDocument.create();
 doc.setTitle("Shapes and Pieces barcode labels – 38 × 15 mm");
 const width=LABEL_WIDTH_MM*72/25.4,height=LABEL_HEIGHT_MM*72/25.4;
 for(const product of products){
  if(!product.sku)throw new Error("Some products need a SKU before labels can be printed.");
  const artwork=printableLabelVectorPaths({...product,sku:product.sku});
  const ratio=width/LABEL_SVG_WIDTH;
  const template=await PDFDocument.create();
   const page=template.addPage([width,height]);
   for(const glyph of artwork.glyphs){
    page.pushOperators(pushGraphicsState(),concatTransformationMatrix(glyph.scale*ratio,0,0,-glyph.scale*ratio,glyph.x*ratio,height-glyph.y*ratio));
    page.drawSvgPath(glyph.d,{color:rgb(0,0,0)});
    page.pushOperators(popGraphicsState());
   }
   for(const d of artwork.qr.paths)page.drawSvgPath(d,{x:24*ratio,y:height-27*ratio,scale:216/artwork.qr.size*ratio,color:rgb(0,0,0)});
   const embedded=await doc.embedPage(page);
   for(let copy=0;copy<labelQuantity(product.quantity);copy++)doc.addPage([width,height]).drawPage(embedded,{x:0,y:0,width,height});
 }
 return doc.save();
}
