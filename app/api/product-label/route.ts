import {NextRequest} from "next/server";
import {z} from "zod";
import {guard,failure} from "@/lib/http";
import {skuSchema} from "@/lib/validation";
import {printableLabelPng} from "@/lib/printable-label";
export const runtime="nodejs";
export async function GET(req:NextRequest) {
 try {
  await guard(req);
  const q=req.nextUrl.searchParams;
  const input=z.object({sku:skuSchema,item_name:z.string().max(200),entry_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),retail_gbp:z.coerce.number().finite().min(0).max(1000000000),order_number:z.coerce.number().int().min(1).max(2147483647).optional()}).parse({sku:q.get("sku"),item_name:q.get("name")||"Item description",entry_date:q.get("date")||undefined,retail_gbp:q.get("retail")||0,order_number:q.get("order")||undefined});
  const png=await printableLabelPng(input);
  return new Response(new Uint8Array(png),{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
 } catch(e){return failure(e);}
}
