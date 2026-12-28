const palette = ["#35604c", "#604c78", "#326478", "#805c3e"];

export function defaultCardColor(id: string) {
  return palette[Array.from(id).reduce((sum, character) => sum + character.charCodeAt(0), 0) % palette.length];
}

function rgb(hex: string) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function luminance(channels: number[]) {
  const [r, g, b] = channels.map((value) => {
    const s = value / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

export function cardColors(hex: string) {
  const channels = rgb(/^#[0-9a-f]{6}$/i.test(hex) ? hex : palette[0]);
  // Move the gradient away from the foreground to preserve contrast at both ends.
  const light = luminance(channels) > .179;
  const end = channels.map((value) => Math.round(light ? value + (255 - value) * .16 : value * .82));
  const foreground = light ? "#000000" : "#ffffff";
  return { background: `linear-gradient(115deg, rgb(${channels.join(",")}), rgb(${end.join(",")}))`, color: foreground };
}

export function logoBackground(hex?: string) {
  return hex && /^#[0-9a-f]{6}$/i.test(hex) && luminance(rgb(hex)) > .45 ? "#1d2823" : "#ffffff";
}

export function dominantLogoColor(pixels: ArrayLike<number>) {
  const buckets = new Map<string, { weight: number; sum: number[] }>();
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (alpha < .5) continue;
    const channels = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(...channels), min = Math.min(...channels);
    const saturation = max === 0 ? 0 : (max - min) / max;
    // Prefer brand colors over white backgrounds without losing monochrome logos.
    const weight = alpha * (saturation > .2 && max > 45 ? 12 : max > 235 ? .08 : .3);
    const key = channels.map((value) => Math.floor(value / 32)).join(",");
    const bucket = buckets.get(key) || { weight: 0, sum: [0, 0, 0] };
    bucket.weight += weight;
    channels.forEach((value, index) => { bucket.sum[index] += value * weight; });
    buckets.set(key, bucket);
  }
  const dominant = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!dominant) return undefined;
  return `#${dominant.sum.map((value) => Math.round(value / dominant.weight).toString(16).padStart(2, "0")).join("")}`;
}

export async function prepareCardLogo(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Escolha uma imagem PNG, JPG ou WebP.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Escolha uma imagem de até 5 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível preparar a logo. Tente outra imagem.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const logoColor = dominantLogoColor(context.getImageData(0, 0, canvas.width, canvas.height).data);
    if (!logoColor) throw new Error("A imagem está transparente. Escolha uma logo visível.");
    const logoDataUrl = canvas.toDataURL("image/webp", .85);
    if (logoDataUrl.length > 16000) throw new Error("Escolha uma logo mais simples para caber no cartão.");
    return { logoDataUrl, logoColor };
  } finally {
    bitmap.close();
  }
}
