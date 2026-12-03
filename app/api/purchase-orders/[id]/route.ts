import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {guard,failure} from "@/lib/http";
import {purchaseOrderRateSchema} from "@/lib/validation";
import {setPurchaseOrderRate} from "@/lib/repository";
export const maxDuration=300;
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{await guard(req);const id=z.string().uuid().parse((await params).id);const input=purchaseOrderRateSchema.parse(await req.json());return NextResponse.json(await setPurchaseOrderRate(id,input.exchange_rate,input.updated_at));}catch(e){return failure(e);}
}
