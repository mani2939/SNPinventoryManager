import {LABEL_SVG_WIDTH,LABEL_SVG_HEIGHT} from "./label-size";
import bwipjs from "bwip-js/node";
import sharp from "sharp";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { labelOrderCode } from "./label-code";
export type PrintableLabel = {sku:string;item_name:string;entry_date?:string;retail_gbp:number;order_number?:number};
const LETTER_SPACING=1;
let fonts: {bold:Font} | undefined;
function labelFonts() {
  return fonts ||= {
    bold:fontkit.create(readFileSync(path.join(process.cwd(),"assets/invoice-fonts/DejaVuSans-Bold.ttf"))),
  };
}
function width(text:string,font:Font,size:number) {
  return font.layout(text).positions.reduce((sum,p)=>sum+p.xAdvance,0)*size/font.unitsPerEm+Math.max(0,text.length-1)*LETTER_SPACING;
}
// Convert glyphs to paths: librsvg/sharp never needs installed system fonts.
function outlinedText(text:string,font:Font,size:number,x:number,y:number,maxWidth:number,center=false) {
  const run=font.layout(text);
  const actualWidth=width(text,font,size);
  const fit=Math.min(1,maxWidth/Math.max(actualWidth,1));
  size*=fit;
  const scale=size/font.unitsPerEm;
  if(center)x-=actualWidth*fit/2;
  let penX=0,penY=0;
  const paths=run.glyphs.map((glyph,i)=>{
    const p=run.positions[i];
    const d=glyph.path.toSVG();
    const result=`<path transform="translate(${x+(penX+p.xOffset)*scale+i*LETTER_SPACING*fit} ${y-(penY+p.yOffset)*scale}) scale(${scale} ${-scale})" stroke="black" stroke-width="0.2" stroke-linejoin="round" vector-effect="non-scaling-stroke" d="${d}"/>`;
    penX+=p.xAdvance;penY+=p.yAdvance;
    return result;
  }).join("");
  return paths;
}
const DETAIL_FONT_SIZE=30,TEXT_MAX_WIDTH=402;
function nameLines(value:string,font:Font) {
  const lines:string[]=[];let current="";
  for(const ch of value.toUpperCase()) {
    if(current && width(current+ch,font,DETAIL_FONT_SIZE)>TEXT_MAX_WIDTH){lines.push(current.trimEnd());current="";}
    current+=ch;
  }
  if(current)lines.push(current.trim());
  if(lines.length>2){let last=lines[1];while(last && width(last+"…",font,DETAIL_FONT_SIZE)>TEXT_MAX_WIDTH)last=Array.from(last).slice(0,-1).join("");lines[1]=last+"…";}
  return lines.slice(0,2);
}
export function printableLabelSvg(p:PrintableLabel) {
  const {bold}=labelFonts();
  const lines=[p.sku,labelOrderCode(p.entry_date,p.retail_gbp,p.order_number)||"",...nameLines(p.item_name,bold)];
  // Fixed safe inset: neither short names nor long SKUs move the QR toward a cut edge.
  const qr=bwipjs.toSVG({bcid:"qrcode",text:p.sku,scale:3,padding:4,backgroundcolor:"FFFFFF"}).replace('<svg ',`<svg x="24" y="27" width="216" height="216" `);
  const textX=258;
  const rowGap=lines.length>3?36:44;
  const firstBaseline=lines.length>3?72:80;
  const title=outlinedText("SHAPES & PIECES",bold,44,textX,firstBaseline,TEXT_MAX_WIDTH);
  const details=lines.map((line,i)=>outlinedText(line,bold,DETAIL_FONT_SIZE,textX,firstBaseline+46+i*rowGap,TEXT_MAX_WIDTH)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL_SVG_WIDTH}" height="${LABEL_SVG_HEIGHT}" viewBox="0 0 ${LABEL_SVG_WIDTH} ${LABEL_SVG_HEIGHT}"><rect width="${LABEL_SVG_WIDTH}" height="${LABEL_SVG_HEIGHT}" fill="white"/><g fill="black">${title}${qr}${details}</g></svg>`;
}
export async function printableLabelPng(p:PrintableLabel) {
  return sharp(Buffer.from(printableLabelSvg(p)),{density:288}).flatten({background:"white"}).png().toBuffer();
}

// All geometry remains vector in PDFs; no device-specific pixel grid or threshold.
export function printableLabelVectorPaths(p:PrintableLabel) {
 const svg=printableLabelSvg(p);
 const glyphs=Array.from(svg.matchAll(/<path transform="translate\(([^ ]+) ([^)]+)\) scale\(([^ ]+) ([^)]+)\)"[^>]* d="([^"]*)"/g),m=>({x:Number(m[1]),y:Number(m[2]),scale:Number(m[3]),d:m[5]}));
 const qr=svg.match(/<svg x="24"[^>]*viewBox="0 0 (\d+) (\d+)"[^>]*>([\s\S]*?)<\/svg>/);
 if(!qr||!glyphs.length)throw new Error("Invalid vector label geometry");
 return {glyphs,qr:{size:Number(qr[1]),paths:Array.from(qr[3].matchAll(/<path d="([^"]*)"/g),m=>m[1])}};
}
