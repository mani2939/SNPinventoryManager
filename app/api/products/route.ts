import {parseProductFilters} from "@/lib/product-filters";
import { NextRequest, NextResponse } from "next/server";
import { guard, failure } from "@/lib/http";
import { listProducts, saveProduct } from "@/lib/repository";
import { productSchema } from "@/lib/validation";
import { verifyPhoto } from "@/lib/storage";
export async function GET(req: NextRequest) {
  try {
    await guard(req);
    const f = parseProductFilters(req.nextUrl.searchParams);
    return NextResponse.json(await listProducts(f));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    await guard(req);
    const v = productSchema.parse(await req.json());
    if (v.photo_key) await verifyPhoto(v.photo_key);
    return NextResponse.json(await saveProduct(v), { status: 201 });
  } catch (e) {
    return failure(e);
  }
}
