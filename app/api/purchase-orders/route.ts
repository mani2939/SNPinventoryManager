import {NextRequest,NextResponse} from "next/server";
import {guard,failure} from "@/lib/http";
import {listPurchaseOrders,createPurchaseOrder} from "@/lib/repository";
import {purchaseOrderSchema} from "@/lib/validation";
export async function GET(req:NextRequest){try{await guard(req);return NextResponse.json({orders:await listPurchaseOrders()});}catch(e){return failure(e);}}
export async function POST(req:NextRequest){try{await guard(req);return NextResponse.json(await createPurchaseOrder(purchaseOrderSchema.parse(await req.json())),{status:201});}catch(e){return failure(e);}}
