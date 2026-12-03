import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {guard,failure} from "@/lib/http";
import {purchaseOrderNotesSchema} from "@/lib/validation";
import {setPurchaseOrderNotes} from "@/lib/repository";
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{await guard(req);const id=z.string().uuid().parse((await params).id),input=purchaseOrderNotesSchema.parse(await req.json());return NextResponse.json(await setPurchaseOrderNotes(id,input.notes,input.updated_at));}catch(e){return failure(e);}
}
