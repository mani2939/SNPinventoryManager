import {creationEpochSeconds} from "./product-creation";
import {labelQuantity} from "./label-quantity";
import ExcelJS from "exceljs";
import {printableLabelPng} from "./printable-label";
import bwipjs from "bwip-js/node";
import {labelOrderCode} from "./label-code";
import type {Product} from "./types";
import type {ProductFilters} from "./inventory-summary";
const columns:[string,string,number][]=[
 ["label","Complete printable label",58],["purchase_order_code","Purchase order",30],["purchase_order_id","Purchase order ID",38],["id","Product ID",38],["item_name","Item name",28],["description","Description",40],
 ["vendor","Vendor",24],["vendor_id","Vendor ID",38],["type","Product type",24],["product_type_id","Product type ID",38],
 ["entry_date","Purchase date",16],["sku","SKU",26],["qr","SKU & barcode (QR)",20],["barcode","Barcode (Code 128)",36],["order_code","Month–retail–order code",24],["order_number","Monthly order number",22],
 ["quantity","Quantity",12],["price_inr","Purchase price INR",22],["discount_percent","Discount %",15],["shipping_percent","Shipping %",15],
 ["exchange_rate","INR per GBP",18],["total_before_discount","Before discount INR",22],["discount_amount","Discount amount INR",22],["total_after_discount","After discount INR",22],
 ["shipping_amount","Shipping INR",20],["final_total_inr","Final total INR",22],["batch_gbp","Batch cost GBP",20],["unit_gbp","Unit cost GBP",20],["retail_gbp","Retail per piece GBP",22],
 ["retail_value","Retail value GBP",22],["photo_key","Photo storage key",42],["creation_epoch","Creation time (epoch seconds)",28],["created_at","Created at",28],["updated_at","Updated at",28]
];
export async function inventoryWorkbook(products:Product[],filters:ProductFilters) {
 if(products.filter(p=>p.sku).reduce((sum,p)=>sum+labelQuantity(p.quantity),0)>1048576)throw new Error("The labels exceed Excel's row limit. Narrow the filters.");
 if(products.length>1048575)throw new Error("The selection exceeds Excel's row limit. Narrow the filters.");
 const book=new ExcelJS.Workbook(); book.creator="Shapes and Pieces";
 const sheet=book.addWorksheet("Products",{views:[{state:"frozen",ySplit:1}]});
 sheet.columns=columns.map(([key,header,width])=>({key,header,width}));
 sheet.getRow(1).height=32;
 sheet.getRow(1).eachCell(cell=>{cell.font={bold:true,color:{argb:"FFFFFFFF"}};cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF26334B"}};cell.alignment={vertical:"middle",wrapText:true};});
 for(const p of products){
  const row=sheet.addRow({...p,creation_epoch:creationEpochSeconds(p.created_at),description:p.description?.slice(0,32767),vendor:p.vendors?.name||"",type:p.product_types?.name||"",entry_date:new Date(p.entry_date+"T12:00:00Z"),order_code:labelOrderCode(p.entry_date,p.retail_gbp,p.order_number)||"",discount_amount:p.total_before_discount-p.total_after_discount,retail_value:p.retail_gbp*p.quantity});
  row.height=p.sku?100:32;
  row.eachCell(cell=>cell.alignment={vertical:"middle",wrapText:true});
  row.getCell("entry_date").numFmt="dd/mm/yyyy";
  for(const key of ["price_inr","total_before_discount","discount_amount","total_after_discount","shipping_amount","final_total_inr"])row.getCell(key).numFmt='"INR "#,##0.00';
  for(const key of ["batch_gbp","unit_gbp","retail_gbp","retail_value"])row.getCell(key).numFmt='"£"#,##0.00';
  row.getCell("exchange_rate").numFmt="0.0000";
  row.getCell("creation_epoch").numFmt="0";
  for(const key of ["discount_percent","shipping_percent"])row.getCell(key).numFmt='0.00"%"';
  if(p.sku){
   for(const [key,bcid,w,h] of [["qr","qrcode",110,110],["barcode","code128",220,70]] as const){
    const png=await bwipjs.toBuffer({bcid,text:p.sku,scale:2,height:12,padding:4,includetext:false,backgroundcolor:"FFFFFF"});
    const image=book.addImage({buffer:png as unknown as ExcelJS.Buffer,extension:"png"});
    sheet.addImage(image,{tl:{col:sheet.getColumn(key).number-1+0.05,row:row.number-1+0.05},ext:{width:w,height:h},editAs:"oneCell"});
   }
  }
 }
 sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,sheet.rowCount),column:columns.length}};
 // Dedicated sheet avoids printing the full data table. Select 38 x 15 mm stock when printing.
 const labels=book.addWorksheet("Print labels");
 labels.columns=[{width:19.8}];
 labels.pageSetup={orientation:"portrait",paperSize:9,scale:100,horizontalCentered:true,verticalCentered:true,margins:{left:0,right:0,top:0,bottom:0,header:0,footer:0}};
 labels.headerFooter={oddHeader:"",oddFooter:""};
 labels.properties.showGridLines=false;
 labels.views=[{showGridLines:false}];
 let labelRow=0;
 for(let i=0;i<products.length;i++){
  const p=products[i]; if(!p.sku)continue;
  const png=await printableLabelPng({...p,sku:p.sku});
  const image=book.addImage({buffer:png as unknown as ExcelJS.Buffer,extension:"png"});
  const row=sheet.getRow(i+2);row.height=145;
  sheet.addImage(image,{tl:{col:0.04,row:row.number-1+0.03},ext:{width:400,height:157.9},editAs:"oneCell"});
  for(let copy=0;copy<labelQuantity(p.quantity);copy++){
  labelRow++;
  labels.getCell(labelRow,1).value="";
  labels.getRow(labelRow).height=42.52;
  labels.addImage(image,{tl:{col:0,row:labelRow-1},ext:{width:143.62,height:56.69},editAs:"oneCell"});
  labels.getRow(labelRow).addPageBreak();
  }
 }
 labels.pageSetup.printArea=`A1:A${Math.max(1,labelRow)}`;
 const info=book.addWorksheet("Filters");
 info.columns=[{width:28},{width:55}];
 for(const pair of [["Shapes and Pieces","Filtered product register"],["Exported at",new Date().toISOString()],["Vendor ID",filters.vendor||"All vendors"],["From",filters.from||"Any date"],["To",filters.to||"Any date"],["SKU",filters.sku||"All SKUs"],["Matching products",products.length],["Scope","All matching products across every page"],["QR content","Existing SKU"],["Order code","Purchase month – rounded-up retail GBP – monthly vendor order number"],["Label printing","Print labels: one per piece of stock, one per page at 100%. Select 38 × 15 mm label stock in Excel/printer settings; print all pages. Complete printable label in Products is the same image shown in the app."]])info.addRow(pair);
 info.addRow(["Purchase order ID",filters.purchase_order||"All purchase orders"]);
 info.addRow(["Creation time sort",filters.creation==="asc"?"Oldest first":filters.creation==="desc"?"Newest first":"Default inventory order"]);
 return book;
}
