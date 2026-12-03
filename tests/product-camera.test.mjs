import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://inventory.test'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.HTMLElement=dom.window.HTMLElement;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.React=React;
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new dom.window.Event('close'));};
dom.window.HTMLMediaElement.prototype.play=async function(){};
const {createRoot}=await import('react-dom/client');
const {ProductCamera}=await import('../components/product-camera.tsx');
async function mount(getUserMedia){
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}});
 const node=document.createElement('div');document.body.appendChild(node);const root=createRoot(node);let captured,closed=0;
 await act(async()=>{root.render(React.createElement(ProductCamera,{onCapture:file=>{captured=file;root.render(null);},onClose:()=>{closed++;root.render(null);}}));});
 return{root,node,get captured(){return captured;},get closed(){return closed;},async cleanup(){await act(async()=>root.unmount());node.remove();}};
}
test('camera capture prefers rear camera, yields a JPEG and releases its stream',async()=>{
 let stopped=0,options,drawn;
 const track={stop(){stopped++;},addEventListener(){}};
 const camera=await mount(async constraints=>{options=constraints;return{getTracks:()=>[track],getVideoTracks:()=>[track]};});
 try{
 assert.equal(options.video.facingMode.ideal,'environment');assert.equal(options.audio,false);
 const video=document.querySelector('video');Object.defineProperty(video,'videoWidth',{value:4000});Object.defineProperty(video,'videoHeight',{value:3000});
 dom.window.HTMLCanvasElement.prototype.getContext=function(){return{drawImage(...args){drawn=args;}};};
 dom.window.HTMLCanvasElement.prototype.toBlob=function(callback,type){assert.equal(type,'image/jpeg');callback(new Blob(['captured image'],{type}));};
 await act(async()=>video.dispatchEvent(new dom.window.Event('loadeddata')));
 const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Capture photo'));assert.equal(button.disabled,false);
 await act(async()=>button.click());
 assert.equal(camera.captured.type,'image/jpeg');assert.match(camera.captured.name,/\.jpg$/);assert.equal(drawn[3],1920);assert.equal(drawn[4],1440);assert.ok(stopped>0);assert.equal(document.querySelector('dialog'),null);
 }finally{await camera.cleanup();}
});
test('closing while permission is pending releases a late camera stream',async()=>{
 let resolve,stopped=0;const pending=new Promise(r=>resolve=r);const camera=await mount(()=>pending);
 try{
 await act(async()=>document.querySelector('[aria-label="Close camera"]').click());assert.equal(camera.closed,1);
 await act(async()=>resolve({getTracks:()=>[{stop(){stopped++;}}]}));assert.equal(stopped,1);
 }finally{await camera.cleanup();}
});
test('denied permission shows an actionable error and cannot capture',async()=>{
 const camera=await mount(async()=>{throw new DOMException('Denied','NotAllowedError');});
 try{
 assert.match(document.querySelector('[role="alert"]').textContent,/Allow camera access/);
 assert.equal([...document.querySelectorAll('button')].find(b=>b.textContent.includes('Capture photo')).disabled,true);
 assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Retry camera'));
 }finally{await camera.cleanup();}
});
test('retry after denied permission connects and closing releases the live camera',async()=>{
 let calls=0,stopped=0;const track={stop(){stopped++;},addEventListener(){}};
 const media={getTracks:()=>[track],getVideoTracks:()=>[track]};
 const camera=await mount(async()=>{calls++;if(calls===1)throw new DOMException('Denied','NotAllowedError');return media;});
 try{
 await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Retry camera').click());
 assert.equal(calls,2);assert.equal(document.querySelector('[role="alert"]'),null);assert.equal(document.querySelector('video').srcObject,media);
 await act(async()=>document.querySelector('[aria-label="Close camera"]').click());assert.equal(camera.closed,1);assert.equal(stopped,1);
 }finally{await camera.cleanup();}
});
