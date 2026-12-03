export function labelQuantity(quantity:number|undefined){
 // Unsaved previews have no stock quantity yet.
 const count=quantity??1;
 if(!Number.isInteger(count)||count<1||count>100000)throw new Error("Invalid product quantity for barcode labels.");
 return count;
}
