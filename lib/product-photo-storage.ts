import {put,get,head,del} from "@vercel/blob";
export const maxPhotoSize=2*1024*1024;
export const validPhotoKey=(key:string)=>/^products\/[0-9a-f-]{36}\.webp$/.test(key);
export function isWebpPhoto(bytes:Uint8Array){const b=Buffer.from(bytes);return b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP";}
export function photoBackend(env:Record<string,string|undefined>,demo=false){
 if(demo)return "demo";
 if(["PEASOUP_ENDPOINT","PEASOUP_REGION","PEASOUP_BUCKET","PEASOUP_ACCESS_KEY_ID","PEASOUP_SECRET_ACCESS_KEY"].every(key=>env[key]?.trim()))return "peasoup";
 if(env.BLOB_STORE_ID?.trim()||env.BLOB_READ_WRITE_TOKEN?.trim())return "blob";
 throw Error("Photo storage is not configured. Connect a private Vercel Blob store or configure PeaSoup storage.");
}
export type PhotoBlobClient={
 put: (key:string,bytes:Uint8Array)=>Promise<unknown>;
 head:(key:string)=>Promise<{size:number;contentType:string}>;
 get:(key:string)=>Promise<{statusCode:number;stream:ReadableStream<Uint8Array>|null}|null>;
 del:(key:string)=>Promise<unknown>;
};
const client:PhotoBlobClient={
 put:(key,bytes)=>put(key,Buffer.from(bytes),{access:"private",addRandomSuffix:false,allowOverwrite:false,contentType:"image/webp"}),
 head:key=>head(key),get:key=>get(key,{access:"private",useCache:false}),del:key=>del(key),
};
function checkKey(key:string){if(!validPhotoKey(key))throw Error("Invalid photo key.");}
export async function savePrivatePhoto(key:string,bytes:Uint8Array,store=client){
 checkKey(key);if(!bytes.length||bytes.length>maxPhotoSize||!isWebpPhoto(bytes))throw Error("Upload a valid WebP photo under 2 MB.");
 await store.put(key,bytes);
}
export async function verifyPrivatePhoto(key:string,store=client){
 checkKey(key);const metadata=await store.head(key);
 if(!metadata.size||metadata.size>maxPhotoSize||metadata.contentType!=="image/webp")throw Error("Photo upload is invalid. Upload again.");
 const file=await store.get(key);if(!file?.stream||file.statusCode!==200)throw Error("Photo upload is incomplete. Upload again.");
 const reader=file.stream.getReader();const prefix=new Uint8Array(12);let used=0;
 try{while(used<12){const {done,value}=await reader.read();if(done)break;const n=Math.min(12-used,value.length);prefix.set(value.subarray(0,n),used);used+=n;}}
 finally{await reader.cancel();}
 if(used<12||!isWebpPhoto(prefix))throw Error("Photo is not a valid WebP image.");
}
export async function privatePhotoResponse(key:string,store=client){
 checkKey(key);const file=await store.get(key);
 if(!file?.stream||file.statusCode!==200)return new Response(null,{status:404});
 return new Response(file.stream,{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
export async function removePrivatePhoto(key:string,store=client){checkKey(key);await store.del(key);}
