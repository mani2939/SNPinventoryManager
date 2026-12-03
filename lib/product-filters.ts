import {z} from "zod";
import {skuSchema} from "./validation";
import {HttpError} from "./http";
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v,"Invalid date");
export function parseProductFilters(p:URLSearchParams) {
 const f=z.object({purchase_order:z.string().uuid().optional(),vendor:z.string().uuid().optional(),from:date.optional(),to:date.optional(),sku:skuSchema.optional(),page:z.coerce.number().int().min(1).max(100000)}).parse({purchase_order:p.get("purchase_order")||undefined,vendor:p.get("vendor")||undefined,from:p.get("from")||undefined,to:p.get("to")||undefined,sku:p.get("sku")||undefined,page:p.get("page")||1});
 if(f.from && f.to && f.from>f.to)throw new HttpError("The start date must be before the end date.");
 return f;
}
