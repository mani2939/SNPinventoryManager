import {NextRequest} from "next/server";
import {guard,failure,HttpError} from "@/lib/http";
import {parseProductFilters} from "@/lib/product-filters";
import {listProducts} from "@/lib/repository";
import {barcodeLabelsPdf} from "@/lib/label-pdf";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(req:NextRequest){
 try{
  await guard(req);const {products}=await listProducts(parseProductFilters(req.nextUrl.searchParams),true);
  if(!products.length)throw new HttpError("No products match these filters.");
  if(products.some(p=>!p.sku))throw new HttpError("Some matching products need a SKU. Save them before downloading labels.");
  const data=await barcodeLabelsPdf(products);
  return new Response(new Uint8Array(data),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="barcode-labels-38x15mm.pdf"',"Cache-Control":"private, no-store"}});
 }catch(e){return failure(e);}
}
