import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {printableLabelSvg,printableLabelPng} from '../lib/printable-label';
const sample={sku:'PDR-BGZOK-390',item_name:'TEST 2',entry_date:'2026-11-03',retail_gbp:48,order_number:1};
test('label text is outlined with bundled fonts, without system font dependencies',async()=>{
 const svg=printableLabelSvg(sample);
 assert.doesNotMatch(svg,/<text\b|font-family|<style\b/);
 assert.match(svg,/<path transform="translate/);
 assert.ok((svg.match(/<path transform=/g)||[]).length>30);
 const png=await printableLabelPng(sample);
 const metadata=await sharp(png).metadata();assert.equal(metadata.width,1200);assert.equal(metadata.height,540);
 // Ensure the company title and each text row have actual rendered dark pixels.
 for(const top of [20,170,260,340]){
   const {data}=await sharp(png).extract({left:top===20?250:490,top,width:600,height:70}).removeAlpha().raw().toBuffer({resolveWithObject:true});
   assert.ok(data.some(v=>v<100),`Missing label text around y=${top}`);
 }
});
test('long names and XML-like characters remain paths and fit the label',()=>{
 const svg=printableLabelSvg({...sample,item_name:'<script> & a very long jewellery product description with extra text'});
 assert.doesNotMatch(svg,/<script|<text\b|NaN|Infinity/);
});
