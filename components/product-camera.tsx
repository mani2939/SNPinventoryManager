"use client";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Camera,X} from "lucide-react";
export function ProductCamera({onCapture,onClose}:{onCapture:(file:File)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const current=++generation.current;
  if(!dialog.current?.open)dialog.current?.showModal();
  setReady(false);setError("");
  async function start(){
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error("Camera capture needs HTTPS and a browser with camera support.");
    const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});
    if(current!==generation.current){camera.getTracks().forEach(t=>t.stop());return;}
    stream.current=camera;
    camera.getVideoTracks().forEach(track=>track.addEventListener("ended",()=>{if(current===generation.current){setReady(false);setError("The camera stopped. Retry camera to reconnect.");}}));
    if(video.current){video.current.srcObject=camera;await video.current.play();}
   }catch(e){if(current===generation.current){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;const name=(e as Error).name;setError(name==="NotAllowedError"?"Camera access was blocked. Allow camera access for this site and try again.":name==="NotFoundError"?"No camera was found on this device.":name==="NotReadableError"?"The camera is busy. Close other apps using it and try again.":(e as Error).message||"Unable to open the camera.");}}
  }
  void start();
  return()=>{generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;};
 },[attempt]);
 async function capture(){
  const camera=video.current;if(!camera?.videoWidth||!camera.videoHeight)return;
  const current=generation.current;setBusy(true);setError("");
  try{
   const canvas=document.createElement("canvas");const scale=Math.min(1,1920/Math.max(camera.videoWidth,camera.videoHeight));canvas.width=Math.round(camera.videoWidth*scale);canvas.height=Math.round(camera.videoHeight*scale);
   const context=canvas.getContext("2d");if(!context)throw new Error("Unable to capture this frame. Try again.");
   context.drawImage(camera,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Unable to capture photo. Try again.")),"image/jpeg",0.92));
   if(current!==generation.current)return;
   onCapture(new File([blob],`product-${Date.now()}.jpg`,{type:"image/jpeg"}));
  }catch(e){if(current===generation.current)setError((e as Error).message);}
  finally{if(current===generation.current)setBusy(false);}
 }
 return createPortal(<dialog ref={dialog} className="product-camera-dialog" aria-label="Capture product photo" onClose={onClose}>
  <div className="camera-heading"><h2>Capture product photo</h2><button type="button" className="icon-button" aria-label="Close camera" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
  <video ref={video} autoPlay muted playsInline aria-label="Live product camera" onLoadedData={()=>setReady(true)}/>
  {error?<p role="alert" className="error">{error}</p>:<p className="muted">{ready?"Position the product, then capture its photo.":"Opening camera…"}</p>}
  <div className="register-actions">{error?<button type="button" className="button secondary" onClick={()=>setAttempt(n=>n+1)}>Retry camera</button>:null}<button type="button" className="button primary" disabled={!ready||busy} onClick={capture}><Camera size={18}/>{busy?"Capturing…":"Capture photo"}</button></div>
 </dialog>,document.body);
}
