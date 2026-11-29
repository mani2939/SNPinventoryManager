import { redirect } from "next/navigation";
export default function InvoicesPaused({ children }: { children: React.ReactNode }) {
  redirect("/inventory");
}
