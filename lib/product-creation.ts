export function creationEpochSeconds(value:string|undefined){
 const timestamp=Date.parse(value||"");
 return Number.isFinite(timestamp)?Math.floor(timestamp/1000):null;
}
export function sortProductsByCreation<T extends {id:string;created_at?:string}>(products:T[],direction:"asc"|"desc"){
 return [...products].sort((a,b)=>{
  const aTime=Date.parse(a.created_at||"")||0,bTime=Date.parse(b.created_at||"")||0;
  const comparison=aTime-bTime||a.id.localeCompare(b.id);
  return direction==="asc"?comparison:-comparison;
 });
}
