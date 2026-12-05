import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import {MultiFormatReader,RGBLuminanceSource,BinaryBitmap,HybridBinarizer,BarcodeFormat,DecodeHintType} from '@zxing/library';
import {printableLabelSvg,printableLabelPng} from '../lib/printable-label';
const sample={sku:'JAR-NZAG-971',item_name:'Bracelet',entry_date:'2026-12-05',retail_gbp:28,order_number:7};
test('labels use bundled upright DejaVu Sans Bold outlines with no installed-font dependency',async()=>{
 const font=fontkit.create(readFileSync('assets/invoice-fonts/DejaVuSans-Bold.ttf'));
 assert.equal(font.familyName,'DejaVu Sans');assert.equal(font.subfamilyName,'Bold');assert.equal(font.italicAngle,0);
 const svg=printableLabelSvg(sample);assert.doesNotMatch(svg,/<text\b|font-family|<style\b/);assert.match(svg,/<path transform="translate/);
 const png=await printableLabelPng(sample);const metadata=await sharp(png).metadata();assert.equal(metadata.width,2736);assert.equal(metadata.height,1080);
 const {data}=await sharp(png).greyscale().raw().toBuffer({resolveWithObject:true});assert.ok(data.some(v=>v===0));assert.ok(data.some(v=>v>0&&v<255),'Smooth edges retain antialiasing instead of a low-resolution threshold');
 // The brand is larger than the three detail rows and remains beside the QR.
 const band=async(top:number,height:number)=>{const {data,info}=await sharp(png).resize(304,120).extract({left:112,top,width:188,height}).greyscale().raw().toBuffer({resolveWithObject:true});let min=info.height,max=-1;for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[y*info.width+x]<100){min=Math.min(min,y);max=Math.max(max,y);}return max-min+1;};
 assert.ok(await band(15,26)>await band(44,12));
});
test('QR stays left-centred and all artwork has safe print margins for short and long names',async()=>{
 for(const item_name of ['Bracelet','A long necklace description with many details','<script> & jewellery with extra long description '.repeat(4)]){
  const svg=printableLabelSvg({...sample,item_name});assert.doesNotMatch(svg,/<script|<text\b|NaN|Infinity/);assert.match(svg,/<svg x="24" y="27" width="216" height="216"/);
  const {data,info}=await sharp(await printableLabelPng({...sample,item_name})).greyscale().raw().toBuffer({resolveWithObject:true});let minX=info.width,maxX=0,minY=info.height,maxY=0;
  for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[y*info.width+x]<100){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  assert.ok(minX>=8&&maxX<info.width-8&&minY>=8&&maxY<info.height-8,`${item_name}: artwork clipped`);
 }
});
test('QR decodes from the high-resolution label without resizing',async()=>{
 const png=await printableLabelPng(sample);
 const {data,info}=await sharp(png).greyscale().raw().toBuffer({resolveWithObject:true});
 const reader=new MultiFormatReader();const hints=new Map();hints.set(DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.QR_CODE]);reader.setHints(hints);
 const decoded=reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(new Uint8ClampedArray(data),info.width,info.height))),hints);assert.equal(decoded.getText(),sample.sku);
});
