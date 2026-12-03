import {LABEL_SVG_WIDTH,LABEL_SVG_HEIGHT} from "./label-size";
import bwipjs from "bwip-js/node";
import sharp from "sharp";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { labelOrderCode } from "./label-code";
export type PrintableLabel = {sku:string;item_name:string;entry_date?:string;retail_gbp:number;order_number?:number};
let fonts: {bold:Font} | undefined;
function labelFonts() {
  return fonts ||= {
    bold:fontkit.create(readFileSync(path.join(process.cwd(),"assets/invoice-fonts/DejaVuSans-Bold.ttf"))),
  };
}
function width(text:string,font:Font,size:number) {
  return font.layout(text).positions.reduce((sum,p)=>sum+p.xAdvance,0)*size/font.unitsPerEm;
}
// Convert glyphs to paths: librsvg/sharp never needs installed system fonts.
function outlinedText(text:string,font:Font,size:number,x:number,y:number,maxWidth:number,center=false) {
  const run=font.layout(text);
  const actualWidth=width(text,font,size);
  size*=Math.min(1,maxWidth/Math.max(actualWidth,1));
  const scale=size/font.unitsPerEm;
  if(center)x-=width(text,font,size)/2;
  let penX=0,penY=0;
  const paths=run.glyphs.map((glyph,i)=>{
    const p=run.positions[i];
    const d=glyph.path.toSVG();
    const result=`<path transform="translate(${x+(penX+p.xOffset)*scale} ${y-(penY+p.yOffset)*scale}) scale(${scale} ${-scale})" d="${d}"/>`;
    penX+=p.xAdvance;penY+=p.yAdvance;
    return result;
  }).join("");
  return paths;
}
const DETAIL_FONT_SIZE=34,TEXT_MAX_WIDTH=430;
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
  const textWidth=Math.min(TEXT_MAX_WIDTH,Math.max(...lines.map(line=>width(line,bold,DETAIL_FONT_SIZE))));
  const left=(LABEL_SVG_WIDTH-(200+18+textWidth))/2;
  const qr=bwipjs.toSVG({bcid:"qrcode",text:p.sku,scale:3,padding:4,backgroundcolor:"FFFFFF"}).replace('<svg ',`<svg x="${left}" y="54" width="200" height="200" `);
  const title=outlinedText("SHAPES & PIECES",bold,34,LABEL_SVG_WIDTH/2,41,660,true);
  const baseline=154-(lines.length-1)*22+(bold.ascent+bold.descent)*DETAIL_FONT_SIZE/bold.unitsPerEm/2;
  const details=lines.map((line,i)=>outlinedText(line,bold,DETAIL_FONT_SIZE,left+218,baseline+i*44,TEXT_MAX_WIDTH)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL_SVG_WIDTH}" height="${LABEL_SVG_HEIGHT}" viewBox="0 0 ${LABEL_SVG_WIDTH} ${LABEL_SVG_HEIGHT}"><rect width="${LABEL_SVG_WIDTH}" height="${LABEL_SVG_HEIGHT}" fill="white"/><g fill="black">${title}${qr}${details}</g></svg>`;
}
export async function printableLabelPng(p:PrintableLabel) {
  return sharp(Buffer.from(printableLabelSvg(p)),{density:144}).png().toBuffer();
}
