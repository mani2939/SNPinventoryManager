import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {guard,failure} from "@/lib/http";
import {purchaseOrderTermsSchema,purchaseOrderDeleteSchema} from "@/lib/validation";
import {setPurchaseOrderTerms,deletePurchaseOrder} from "@/lib/repository";
export const maxDuration=300;
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{await guard(req);const id=z.string().uuid().parse((await params).id);const input=purchaseOrderTermsSchema.parse(await req.json());return NextResponse.json(await setPurchaseOrderTerms(id,input,input.updated_at));}catch(e){return failure(e);}
}

export async function DELETE(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{await guard(req);const id=z.string().uuid().parse((await params).id),input=purchaseOrderDeleteSchema.parse(await req.json());return NextResponse.json(await deletePurchaseOrder(id,input.updated_at,input.product_count));}catch(e){return failure(e);}
}
