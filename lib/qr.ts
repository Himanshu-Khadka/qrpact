import QRCode from "qrcode";
import { darkEnough } from "./shared";

export type Format = "PNG" | "SVG" | "PDF";
export function draw(text: string, color: string, logo: string) {
  return geometry(text, color, logo).svg;
}
function geometry(text: string, color: string, logo: string) {
  if (
    !/^#[a-f0-9]{6}$/i.test(color) ||
    (logo && !/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(logo))
  )
    throw Error("Invalid design.");
  // Long contact cards without a logo use fewer, larger dots so they scan easily.
  const { modules: m } = QRCode.create(text, {
    errorCorrectionLevel: logo || text.length < 120 ? "H" : "M",
  });
  const n = m.size,
    size = n + 8;
  const finder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x < 7 && y >= n - 7) || (y < 7 && x >= n - 7);
  const on = (x: number, y: number) =>
    x >= 0 && x < n && y >= 0 && y < n && m.get(y, x);
  let path = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!on(x, y) || finder(x, y)) continue;
      const l = on(x - 1, y),
        r = on(x + 1, y),
        t = on(x, y - 1),
        b = on(x, y + 1);
      path +=
        "M" +
        (x + 0.5) +
        " " +
        y +
        (!t && !r ? "h.2q.3 0 .3 .3" : "h.5v.3") +
        (!b && !r ? "v.4q0 .3 -.3 .3" : "v.7h-.3") +
        (!b && !l ? "h-.4q-.3 0 -.3 -.3" : "h-.7v-.3") +
        (!l && !t ? "v-.4q0 -.3 .3 -.3" : "v-.7h.3") +
        "Z";
    }
  const eyes = [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ]
    .map(
      ([x, y]) =>
        `<g transform="translate(${x} ${y})"><rect width="7" height="7" rx="1.45"/><rect x="1" y="1" width="5" height="5" rx=".65" fill="white"/><rect x="2" y="2" width="3" height="3" rx=".55"/></g>`,
    )
    .join("");
  const s = n * 0.215,
    p = (n - s) / 2;
  const mark = logo
    ? `<rect x="${p}" y="${p}" width="${s}" height="${s}" rx="1" fill="white"/><image x="${p + 0.55}" y="${p + 0.55}" width="${s - 1.1}" height="${s - 1.1}" href="${logo}"/>`
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="white"/><g transform="translate(4 4)" fill="${color}"><path d="${path}"/>${eyes}${mark}</g></svg>`;
  return { svg, n, size, path, s, p };
}
export function save(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function readLogo(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5000000
  )
    throw Error("Use a PNG, JPG or WebP up to 5 MB.");
  const image = await createImageBitmap(file);
  const c = document.createElement("canvas");
  const size = 144;
  c.width = c.height = size;
  const k = size / Math.max(image.width, image.height);
  c.getContext("2d")!.drawImage(
    image,
    (size - image.width * k) / 2,
    (size - image.height * k) / 2,
    image.width * k,
    image.height * k,
  );
  image.close();
  const src = c.toDataURL();
  if (src.length > 94000) throw Error("Try a smaller logo.");
  return src;
}
export async function download(
  text: string,
  color: string,
  logo: string,
  format: Format,
  label = new URL(text).hostname,
) {
  if (!darkEnough(color))
    throw Error("Choose a darker color for reliable scanning.");
  const { svg, n, size, path, s, p } = geometry(text, color, logo);
  const filename = "qrpact-" + label;
  if (format === "SVG")
    return save(new Blob([svg], { type: "image/svg+xml" }), filename + ".svg");
  if (format === "PDF") {
    const { PDFDocument, rgb } = await import("pdf-lib");
    const pdf = await PDFDocument.create(),
      page = pdf.addPage([360, 360]);
    const part = (i: number) => parseInt(color.slice(i, i + 2), 16) / 255;
    const ink = rgb(part(1), part(3), part(5)),
      white = rgb(1, 1, 1);
    const scale = 360 / size;
    function paint(d: string, x = 0, y = 0, fill = ink) {
      page.drawSvgPath(d, {
        x: (x + 4) * scale,
        y: 360 - (y + 4) * scale,
        scale,
        color: fill,
      });
    }
    function square(x: number, y: number, w: number, r: number, fill = ink) {
      paint(
        `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${w - r} Q ${w} ${w} ${w - r} ${w} H ${r} Q 0 ${w} 0 ${w - r} V ${r} Q 0 0 ${r} 0 Z`,
        x,
        y,
        fill,
      );
    }
    // Split dense matrices so the PDF library never spreads an oversized operator array.
    for (const part of path.match(/(?:M[^M]+){1,500}/g) ?? []) paint(part);
    for (const [x, y] of [
      [0, 0],
      [n - 7, 0],
      [0, n - 7],
    ]) {
      square(x, y, 7, 1.45);
      square(x + 1, y + 1, 5, 0.65, white);
      square(x + 2, y + 2, 3, 0.55);
    }
    if (logo) {
      square(p, p, s, 1, white);
      const pos = (4 + p + 0.55) * scale;
      page.drawImage(await pdf.embedPng(logo), {
        x: pos,
        y: pos,
        width: (s - 1.1) * scale,
        height: (s - 1.1) * scale,
      });
    }
    return save(
      new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }),
      filename + ".pdf",
    );
  }
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 2048;
  c.getContext("2d")!.drawImage(img, 0, 0);
  const png = await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error("PNG failed.")))),
  );
  save(png, filename + ".png");
}
