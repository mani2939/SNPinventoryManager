"use client";
import {LABEL_WIDTH_MM,LABEL_HEIGHT_MM} from "@/lib/label-size";
import { useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { ProductLabel, type ProductLabelData } from "./product-label";
export function LabelPrinter({
  product,
  onClose,
}: {
  product: ProductLabelData;
  onClose?: () => void;
}) {
  const [copies, setCopies] = useState(String(product.quantity??1));
  const size = "38x15";

  const [error, setError] = useState("");
  const width=LABEL_WIDTH_MM,height=LABEL_HEIGHT_MM;
  const count = Number(copies);
  const valid = Number.isInteger(count) && count >= 1 && count <= 100000;
  if (!product.sku || !product.barcode_svg)
    return (
      <div className="notice">
        This older product needs the SKU backfill before labels can be printed.{" "}
        {product.id ? (
          <Link href={`/products/${product.id}`}>Back to product</Link>
        ) : null}
      </div>
    );
  function print() {
    if (!valid) {
      setError("Choose between 1 and 100,000 labels.");
      return;
    }
    setError("");
    window.print();
  }
  return (
    <>
      <div className="print-controls">
        <div className="page-heading">
          <div>
            <span className="eyebrow">BARCODE LABELS</span>
            <h1>Print labels</h1>
            <p className="muted">{product.item_name}</p>
          </div>
          {onClose ? (
            <button type="button" className="button secondary" onClick={onClose}>
              Close label printer
            </button>
          ) : product.id ? (
            <Link href={`/products/${product.id}`} className="button secondary">
              Back to product
            </Link>
          ) : null}
        </div>
        <section className="card label-options">
          <label>
            Number of labels
            <input
              type="number"
              min="1"
              max="100000"
              step="1"
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
            />
          </label>
          <label>
            Label size
            <select value={size} disabled>
              <option value="38x15">38 × 15 mm</option>
            </select>
          </label>
          <button
            type="button"
            className="button primary"
            onClick={print}
            disabled={!valid}
          >
            <Printer size={17} />
            Print labels
          </button>
        </section>
        <p className="field-hint">
          Choose the matching paper size in your printer settings. Print at 100%
          scale with browser headers and footers off; test one label before
          printing the batch.
        </p>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <style>{`@media print{@page{size:${width}mm ${height}mm;margin:0}.printed-label{width:${width}mm!important;height:${height}mm!important;}}`}</style>
      <div
        className="labels-sheet"
        style={
          {
            "--label-width": `${width}mm`,
            "--label-height": `${height}mm`,
            "--label-name-size": width >= 100 ? "14pt" : "11pt",
            "--label-price-size": width >= 100 ? "24pt" : "20pt",
            "--label-barcode-height": width >= 100 ? "15mm" : "11mm",
          } as React.CSSProperties
        }
      >
        {Array.from({ length: valid ? count : 1 }, (_, i) => (
          <article key={i} className="printed-label">
            <ProductLabel product={product} showRetail={false} />
          </article>
        ))}
      </div>
    </>
  );
}
