import {LABEL_SVG_WIDTH,LABEL_SVG_HEIGHT} from "@/lib/label-size";
import Image from "next/image";
import { money } from "@/lib/client";
import { labelOrderCode } from "@/lib/label-code";
export type ProductLabelData = {
 quantity?:number; id?: string; item_name: string; retail_gbp: number; sku: string | null;
 barcode_svg: string | null; entry_date?: string; order_number?: number;
};
export function ProductLabel({product,showRetail=false}:{product:ProductLabelData;showRetail?:boolean}) {
 if (!product.sku) return null;
 const query=new URLSearchParams({sku:product.sku,name:product.item_name||"Item description",retail:String(product.retail_gbp)});
 if(product.entry_date)query.set("date",product.entry_date);
 if(product.order_number)query.set("order",String(product.order_number));
 return <div className="product-label jewellery-qr-label">
  <Image className="complete-product-label" loading="eager" unoptimized src={`/api/product-label?${query}`} width={LABEL_SVG_WIDTH} height={LABEL_SVG_HEIGHT} alt={`SHAPES & PIECES label: ${product.sku}, ${labelOrderCode(product.entry_date,product.retail_gbp,product.order_number)||"order pending"}, ${product.item_name}`} />
  {!product.order_number ? <div className="label-order-pending">Save product to assign order code</div> : null}
  {showRetail ? <strong className="label-price">{money(product.retail_gbp,"GBP")}</strong> : null}
 </div>;
}
