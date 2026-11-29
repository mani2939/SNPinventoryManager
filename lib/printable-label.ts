import bwipjs from "bwip-js/node";
import sharp from "sharp";
import { labelOrderCode } from "./label-code";
export type PrintableLabel = {sku:string;item_name:string;entry_date?:string;retail_gbp:number;order_number?:number};
const escapeXml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function printableLabelSvg(p:PrintableLabel) {
 const qr=bwipjs.toSVG({bcid:"qrcode",text:p.sku,scale:3,padding:4,backgroundcolor:"FFFFFF"}).replace('<svg ','<svg x="18" y="54" width="200" height="200" ');
 const name=p.item_name.toUpperCase();
 const lines=name.match(/.{1,24}(?:\s|$)|.{1,24}/gu)?.map(s=>s.trim())||[""];
 const description=lines.slice(0,2).map((s,i)=>`<text x="246" y="${194+i*30}">${escapeXml(i===1&&lines.length>2?s.slice(0,23)+"…":s)}</text>`).join("");
 const code=labelOrderCode(p.entry_date,p.retail_gbp,p.order_number)||"";
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="270" viewBox="0 0 600 270"><rect width="600" height="270" fill="white"/><g fill="black" font-family="Arial, Helvetica, sans-serif"><text x="300" y="39" font-size="29" font-weight="700" text-anchor="middle">SHAPES &amp; PIECES</text>${qr}<text x="246" y="112" font-size="${p.sku.length>25?16:27}">${escapeXml(p.sku)}</text><g font-size="27"><text x="246" y="153">${escapeXml(code)}</text>${description}</g></g></svg>`;
}
export async function printableLabelPng(p:PrintableLabel) {
 return sharp(Buffer.from(printableLabelSvg(p)),{density:144}).png().toBuffer();
}
