// Build-time round trip against the project's connected private store. Never touches product rows.
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {photoBackend,savePrivatePhoto,verifyPrivatePhoto,removePrivatePhoto} from '../lib/product-photo-storage';
async function main(){
 if(!process.env.VERCEL){console.log('Photo storage verification skipped for offline local build.');return;}
 if(photoBackend(process.env)!=='blob'){console.log('Existing PeaSoup upload configuration retained.');return;}
 const key=`products/${randomUUID()}.webp`;
 try{
  const bytes=await sharp({create:{width:1,height:1,channels:3,background:'white'}}).webp().toBuffer();
  await savePrivatePhoto(key,bytes);await verifyPrivatePhoto(key);
  console.log('Private photo storage upload/read verification passed.');
 }finally{await removePrivatePhoto(key);}
}
main().catch(()=>{console.error('Photo storage verification failed. Check the connected private Blob store and project permissions. Deployment stopped.');process.exitCode=1;});
