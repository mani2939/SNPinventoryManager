import { NextRequest } from "next/server";
import bwipjs from "bwip-js/node";
import { guard, failure } from "@/lib/http";
import { skuSchema } from "@/lib/validation";
export async function GET(req: NextRequest) {
  try {
    await guard(req);
    const text = skuSchema.parse(req.nextUrl.searchParams.get("sku"));
    const svg = bwipjs.toSVG({ bcid: "qrcode", text, scale: 3, padding: 4, backgroundcolor: "FFFFFF" });
    return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  } catch (e) { return failure(e); }
}
