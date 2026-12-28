import Image from "next/image";
import { cardColors, defaultCardColor, logoBackground } from "./domain/card-appearance";
import type { PaymentMethod } from "./types";

const typeNames = { credit: "Crédito", debit: "Débito", meal: "Alimentação", pix: "Pix", cash: "Dinheiro" };

export function CardFace({ method }: { method: PaymentMethod }) {
  const isCard = ["credit", "debit", "meal"].includes(method.type);
  return <div className="payment-tile-face custom-card-face" style={cardColors(method.color || method.logoColor || defaultCardColor(method.id))}>
    <div className="payment-tile-top"><span>{typeNames[method.type]}</span>{method.logoDataUrl ? <span className="payment-company-logo" style={{ background: logoBackground(method.logoColor) }}><Image src={method.logoDataUrl} alt={`Logo de ${method.name}`} width={72} height={40} unoptimized/></span> : <span className="payment-tile-monogram" aria-hidden="true">{method.name.slice(0, 1).toLocaleUpperCase("pt-BR")}</span>}</div>
    <h3>{method.name}</h3><div className="payment-tile-number">{isCard ? method.lastFour ? `••••  ${method.lastFour}` : "Final não informado" : "Conta de pagamento"}</div>
  </div>;
}
