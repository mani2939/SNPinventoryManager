import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {photoBackend,savePrivatePhoto,verifyPrivatePhoto,privatePhotoResponse,removePrivatePhoto,maxPhotoSize,type PhotoBlobClient} from '../lib/product-photo-storage';
const key=()=>`products/${randomUUID()}.webp`;
function fixture(bytes:Uint8Array){
 const files=new Map<string,Uint8Array>();const calls:string[]=[];
 const store:PhotoBlobClient={
  async put(k,b){calls.push('put');files.set(k,b);},
  async head(k){const b=files.get(k);return{size:b?.length||0,contentType:'image/webp'};},
  async get(k){const b=files.get(k);return b?{statusCode:200,stream:new ReadableStream({start(c){c.enqueue(b.subarray(0,5));c.enqueue(b.subarray(5));c.close();}})}:null;},
  async del(k){files.delete(k);},
 };return{store,files,calls,bytes};
}
test('connected Blob storage works without PeaSoup secrets and existing PeaSoup setups stay supported',()=>{
 assert.equal(photoBackend({BLOB_STORE_ID:'store_test'}),'blob');assert.equal(photoBackend({BLOB_READ_WRITE_TOKEN:'fixture'}),'blob');
 assert.equal(photoBackend({PEASOUP_ENDPOINT:'partial',BLOB_STORE_ID:'store_test'}),'blob');
 assert.equal(photoBackend(Object.fromEntries(['ENDPOINT','REGION','BUCKET','ACCESS_KEY_ID','SECRET_ACCESS_KEY'].map(k=>['PEASOUP_'+k,'fixture']))),'peasoup');
 assert.equal(photoBackend({},true),'demo');assert.throws(()=>photoBackend({}),/not configured/);
});
test('private photos upload, validate split WebP headers, stream through the app and delete',async()=>{
 const bytes=await sharp({create:{width:8,height:8,channels:3,background:'#772233'}}).webp().toBuffer(),f=fixture(bytes),k=key();
 await savePrivatePhoto(k,bytes,f.store);await verifyPrivatePhoto(k,f.store);
 const response=await privatePhotoResponse(k,f.store);assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/webp');assert.match(response.headers.get('Cache-Control')!,/private.*no-store/);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
 await removePrivatePhoto(k,f.store);assert.equal((await privatePhotoResponse(k,f.store)).status,404);assert.equal(f.files.size,0);
});
test('invalid/oversized photos and invalid paths never reach storage, and failed validation blocks attaching an object',async()=>{
 const f=fixture(new Uint8Array()),k=key();
 for(const bytes of [new Uint8Array(),new Uint8Array([1,2,3]),new Uint8Array(maxPhotoSize+1)])await assert.rejects(savePrivatePhoto(k,bytes,f.store),/valid WebP/);
 await assert.rejects(savePrivatePhoto('../private.webp',new Uint8Array(12),f.store),/Invalid photo key/);assert.equal(f.calls.length,0);
 await assert.rejects(verifyPrivatePhoto(k,f.store),/invalid/);
 for(const metadata of [{size:99,contentType:'image/jpeg'},{size:maxPhotoSize+1,contentType:'image/webp'}])await assert.rejects(verifyPrivatePhoto(k,{...f.store,head:async()=>metadata}),/invalid/);
 await assert.rejects(verifyPrivatePhoto(k,{...f.store,head:async()=>({size:12,contentType:'image/webp'})}),/incomplete/);
 f.files.set(k,new Uint8Array(12));await assert.rejects(verifyPrivatePhoto(k,f.store),/not a valid WebP/);
 const failing={...f.store,put:async()=>{throw Error('Provider unavailable');}};const bytes=await sharp({create:{width:1,height:1,channels:3,background:'white'}}).webp().toBuffer();await assert.rejects(savePrivatePhoto(k,bytes,failing),/Provider unavailable/);
});
