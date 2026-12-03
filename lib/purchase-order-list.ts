import {z} from "zod";
import {purchaseOrderSchema} from "./validation";
export const PURCHASE_ORDER_PAGE_SIZE=20;
const schema=z.object({vendor:z.string().uuid().optional(),from:purchaseOrderSchema.shape.order_date.optional(),to:purchaseOrderSchema.shape.order_date.optional(),page:z.coerce.number().int().min(1).max(100000)}).refine(f=>!f.from||!f.to||f.from<=f.to,{message:"The start date must be before the end date."});
export type PurchaseOrderFilters=z.infer<typeof schema>;
export function parsePurchaseOrderFilters(p:URLSearchParams){return schema.parse({vendor:p.get("vendor")||undefined,from:p.get("from")||undefined,to:p.get("to")||undefined,page:p.get("page")||1});}
export function purchaseOrderWhere(f:PurchaseOrderFilters){
 const params:string[]=[],conditions:string[]=["po.deleted_at is null"];
 for(const [field,op,value] of [["vendor_id","=",f.vendor],["order_date",">=",f.from],["order_date","<=",f.to]])if(value){params.push(value);conditions.push(`po.${field} ${op} $${params.length}`);}
 return {params,clause:conditions.length?"where "+conditions.join(" and "):""};
}
export function purchaseOrderListSql(clause:string,paramCount:number){return `select po.*,(select count(*)::int from products p where p.purchase_order_id=po.id) as product_count from purchase_orders po ${clause} order by po.order_date desc,po.created_at desc,po.id desc limit ${PURCHASE_ORDER_PAGE_SIZE} offset $${paramCount+1}`;}
