import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {guard,failure} from "@/lib/http";
import {purchaseOrderDateSchema} from "@/lib/validation";
import {setPurchaseOrderDate} from "@/lib/repository";
export const maxDuration=300;
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{await guard(req);const id=z.string().uuid().parse((await params).id),input=purchaseOrderDateSchema.parse(await req.json());return NextResponse.json(await setPurchaseOrderDate(id,input.order_date,input.updated_at));}catch(e){return failure(e);}
}
