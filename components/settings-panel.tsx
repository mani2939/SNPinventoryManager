"use client";
import { useState, useEffect } from "react";
import { Store, Tags } from "lucide-react";
import { api } from "@/lib/client";
import type { Vendor, ProductType, Settings } from "@/lib/types";
import { ConfigurationList } from "./configuration-list";
export function SettingsPanel() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [productTypes, setProductTypes] = useState<ProductType[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function load() {
    const v = await api<{ vendors: Vendor[]; productTypes: ProductType[]; settings: Settings }>(
      "/api/config",
    );
    setVendors(v.vendors);
    setProductTypes(v.productTypes);
  }
  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function action(
    kind: string,
    fn: () => Promise<unknown>,
    message: string,
  ) {
    setBusy(kind);
    setError("");
    setSuccess("");
    try {
      await fn();
      await load();
      setSuccess(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE PREFERENCES</span>
          <h1>Settings</h1>
          <p className="muted">Manage suppliers and product types. Exchange rates are set on Purchase Orders.</p>
        </div>
      </div>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      {success ? (
        <p role="status" className="success">
          {success}
        </p>
      ) : null}
      {loading ? (
        <div className="card" role="status">
          Loading settings…
        </div>
      ) : (
        <div className="settings-layout">
          <div className="settings-column">
            <section className="card">
              <div className="section-title">
                <span className="section-icon"><Tags size={19} /></span>
                <div><h2>Product types</h2><p>Classify pieces in the product details dropdown.</p></div>
              </div>
              <ConfigurationList kind="type" entries={productTypes} busy={busy} action={action} />
            </section>
          </div>
          <section className="card">
            <div className="section-title">
              <span className="section-icon">
                <Store size={19} />
              </span>
              <div>
                <h2>Vendors</h2>
                <p>Available in the product entry dropdown.</p>
              </div>
            </div>
            <ConfigurationList kind="vendor" entries={vendors} busy={busy} action={action} />
          </section>
        </div>
      )}
    </>
  );
}
