"use client";

import { useEffect, useRef, useState } from "react";
import type { PaymentMethod } from "./types";
import { CardFace } from "./card-face";
import { defaultCardColor, prepareCardLogo } from "./domain/card-appearance";

export function CardAppearanceEditor({ method, submitLabel }: { method: PaymentMethod | null; submitLabel: string }) {
  const [color, setColor] = useState(method?.color || "");
  const [logoColor, setLogoColor] = useState(method?.logoColor || "");
  const [logoDataUrl, setLogoDataUrl] = useState(method?.logoDataUrl || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; }, []);
  const effectiveColor = color || logoColor || defaultCardColor(method?.id || "new-card");

  async function upload(file?: File) {
    if (!file) return;
    const currentRequest = ++request.current;
    setBusy(true);
    setError("");
    try {
      const logo = await prepareCardLogo(file);
      if (currentRequest !== request.current) return;
      setLogoDataUrl(logo.logoDataUrl);
      setLogoColor(logo.logoColor);
    } catch (error) {
      if (currentRequest === request.current) setError(error instanceof Error ? error.message : "Não foi possível ler a imagem. Tente outra logo.");
    } finally {
      if (currentRequest === request.current) setBusy(false);
    }
  }

  return <>
    <fieldset className="card-appearance-editor"><legend>Aparência do cartão</legend>
      <CardFace method={{ id: method?.id || "new-card", name: method?.name || "Seu cartão", type: method?.type || "credit", lastFour: method?.lastFour, color, logoColor, logoDataUrl }}/>
      <label>Logo da empresa<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }}/></label>
      <small className="form-hint">PNG, JPG ou WebP, até 5 MB. A cor da logo é aplicada automaticamente se você não escolher uma cor manual.</small>
      {logoDataUrl && <button type="button" className="text-button" onClick={() => { request.current += 1; setBusy(false); setLogoDataUrl(""); setLogoColor(""); setError(""); }}>Remover logo</button>}
      <div className="card-color-control"><label>Cor do cartão<input type="color" value={effectiveColor} onChange={(event) => setColor(event.target.value)}/></label><div><span>{color ? "Cor escolhida por você" : logoColor ? "Cor automática da logo" : "Cor padrão"}</span><button type="button" className="text-button" disabled={busy} onClick={() => setColor("")}>{logoDataUrl ? "Usar cor da logo" : "Restaurar cor padrão"}</button></div></div>
      <input type="hidden" name="cardColor" value={color}/><input type="hidden" name="logoColor" value={logoColor}/><input type="hidden" name="logoDataUrl" value={logoDataUrl}/><input type="hidden" name="logoProcessing" value={busy ? "true" : "false"}/>
      <span role="status" className="form-hint">{busy ? "Preparando logo e identificando a cor…" : ""}</span>
      {error && <p role="alert" className="card-logo-error">{error}</p>}
    </fieldset>
    <button className="primary-button" type="submit" disabled={busy}>{busy ? "Preparando logo…" : submitLabel}</button>
  </>;
}
