import Decimal from "decimal.js";
export function labelOrderCode(date: string | undefined, retail: number, order: number | undefined) {
 if (!date || !order) return null;
 return [date.slice(5,7),new Decimal(retail).ceil().toFixed(0).padStart(2,"0"),String(order).padStart(2,"0")].join("-");
}
