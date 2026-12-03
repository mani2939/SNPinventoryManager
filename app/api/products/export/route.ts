import {sortProductsByCreation} from "@/lib/product-creation";
import {NextRequest} from "next/server";
import {guard,failure} from "@/lib/http";
import {parseProductFilters} from "@/lib/product-filters";
import {listProducts} from "@/lib/repository";
import {inventoryWorkbook} from "@/lib/inventory-excel";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(req:NextRequest){
 try {
  await guard(req);
  const filters=parseProductFilters(req.nextUrl.searchParams);
  const {products}=await listProducts(filters,true);
  const requestedOrder=req.nextUrl.searchParams.get("creation");
  const creation=requestedOrder==="asc"||requestedOrder==="desc"?requestedOrder:undefined;
  const book=await inventoryWorkbook(creation?sortProductsByCreation(products,creation):products,{...filters,creation});
  const data=await book.xlsx.writeBuffer();
  return new Response(new Uint8Array(data),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":`attachment; filename="product-register-${new Date().toISOString().slice(0,10)}.xlsx"`,"Cache-Control":"private, no-store"}});
 }catch(e){return failure(e);}
}
