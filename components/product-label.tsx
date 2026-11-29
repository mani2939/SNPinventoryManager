import Image from "next/image";
import { money } from "@/lib/client";
import { labelOrderCode } from "@/lib/label-code";
export type ProductLabelData = {
 id?: string; item_name: string; retail_gbp: number; sku: string | null;
 barcode_svg: string | null; entry_date?: string; order_number?: number;
};
export function ProductLabel({product,showRetail=false}:{product:ProductLabelData;showRetail?:boolean}) {
 if (!product.sku) return null;
 const orderCode=labelOrderCode(product.entry_date,product.retail_gbp,product.order_number);
 return <div className="product-label jewellery-qr-label">
  <strong className="label-company">SHAPES &amp; PIECES</strong>
  <div className="label-qr-body">
   <Image unoptimized src={`/api/qr?sku=${encodeURIComponent(product.sku)}`} width={120} height={120} alt={`QR code ${product.sku}`} />
   <div className="label-qr-details">
    <div className="label-sku">{product.sku}</div>
    {orderCode ? <div className="label-order-code">{orderCode}</div> : <div className="label-order-pending">Save product to assign order code</div>}
    <div className="label-name" title={product.item_name}>{product.item_name || "Item description"}</div>
    {showRetail ? <strong className="label-price">{money(product.retail_gbp,"GBP")}</strong> : null}
   </div>
  </div>
 </div>;
}
