import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://inventory.test'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.HTMLElement=dom.window.HTMLElement;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.React=React;
const {createRoot}=await import('react-dom/client');
const {PurchaseOrderRate}=await import('../components/purchase-order-rate.tsx');
async function mount(field="exchange_rate"){
 const node=document.createElement('div');document.body.appendChild(node);const root=createRoot(node);
 let order={id:'test-order',code:'Vendor-00001',exchange_rate:122,shipping_percent:0,updated_at:'2026-12-03T10:00:00.000Z'};
 function render(){root.render(React.createElement(PurchaseOrderRate,{order,field,onSaved:updated=>{order=updated;render();}}));}
 await act(async()=>render());
 return {node,get order(){return order;},async cleanup(){await act(async()=>root.unmount());node.remove();}};
}
async function click(node,label){await act(async()=>node.querySelector(`[aria-label="${label}"]`).click());}
async function change(node,value){await act(async()=>{const input=node.querySelector('input');Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});}
test('inline rate editing cancels without saving and saves the new rate and version in the cell',async()=>{
 let calls=[];globalThis.fetch=async(url,opts)=>{calls.push({url,...opts});return {ok:true,status:200,json:async()=>({id:'test-order',code:'Vendor-00001',exchange_rate:125,updated_at:'2026-12-03T11:00:00.000Z',products_updated:12})};};
 const view=await mount();try{
 assert.equal(view.node.querySelector('form'),null);assert.match(view.node.textContent,/£1 = ₹122/);
 await click(view.node,'Edit exchange rate for Vendor-00001');await change(view.node,'125');
 await click(view.node,'Cancel exchange rate edit');assert.equal(calls.length,0);assert.match(view.node.textContent,/₹122/);
 await click(view.node,'Edit exchange rate for Vendor-00001');assert.equal(view.node.querySelector('input').value,'122');await change(view.node,'125');
 await act(async()=>view.node.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
 assert.equal(calls.length,1);assert.equal(calls[0].method,'PATCH');assert.deepEqual(JSON.parse(calls[0].body),{exchange_rate:125,updated_at:'2026-12-03T10:00:00.000Z'});
 assert.equal(view.order.exchange_rate,125);assert.equal(view.node.querySelector('input'),null);assert.match(view.node.textContent,/₹125/);assert.match(view.node.querySelector('[role="status"]').textContent,/12 products updated/);
 await click(view.node,'Edit exchange rate for Vendor-00001');await act(async()=>view.node.querySelector('input').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(view.node.querySelector('form'),null);
 }finally{await view.cleanup();}
});
test('failed saves retain the inline draft and prevent duplicate submissions while pending',async()=>{
 let resolve,calls=0;globalThis.fetch=async()=>{calls++;return new Promise(r=>resolve=r);};const view=await mount();try{
 await click(view.node,'Edit exchange rate for Vendor-00001');await change(view.node,'130');
 await act(async()=>view.node.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
 assert.ok(view.node.querySelector('input').disabled);assert.ok([...view.node.querySelectorAll('button')].every(b=>b.disabled));assert.match(view.node.textContent,/Updating all products/);
 await act(async()=>resolve({ok:false,status:409,json:async()=>({error:'This purchase order changed. Refresh and retry.'})}));
 assert.equal(calls,1);assert.equal(view.order.exchange_rate,122);assert.equal(view.node.querySelector('input').value,'130');assert.match(view.node.querySelector('[role="alert"]').textContent,/Refresh and retry/);assert.equal(view.node.querySelector('input').disabled,false);
 }finally{await view.cleanup();}
});

test('shipping edits send only the shipping change, including zero, and preserve the exchange rate',async()=>{
 let body;globalThis.fetch=async(url,opts)=>{body=JSON.parse(opts.body);return {ok:true,status:200,json:async()=>({id:'test-order',code:'Vendor-00001',exchange_rate:122,shipping_percent:0,updated_at:'2026-12-03T12:00:00.000Z',products_updated:10})};};
 const view=await mount('shipping_percent');try{
 await click(view.node,'Edit shipping percentage for Vendor-00001');assert.equal(view.node.querySelector('input').min,'0');await change(view.node,'0');
 await act(async()=>view.node.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
 assert.deepEqual(body,{shipping_percent:0,updated_at:'2026-12-03T10:00:00.000Z'});assert.equal(view.order.exchange_rate,122);assert.match(view.node.textContent,/0%/);assert.match(view.node.textContent,/10 products updated/);
 }finally{await view.cleanup();}
});
