/** Reads the QR code in a photo or screenshot. The picture stays in the browser. */
export async function readQR(file: Blob) {
  const { default: jsQR } = await import("jsqr");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("This picture can’t be opened. Use a PNG or JPG.");
  });
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const longest = Math.max(image.width, image.height);
  // A code can be tiny in a large photo, or blurry until the photo is shrunk.
  for (const size of [900, 1800, 450]) {
    const scale = Math.min(1, size / longest);
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = ctx.getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const found = jsQR(data, width, height);
    if (found?.data) return found.data;
  }
  throw Error(
    "No QR code found in this picture. Crop it close to the code and try again.",
  );
}
/** The printed link inside a QR picture, or an error that says what it holds. */
export async function readPrintedLink(file: Blob) {
  const text = await readQR(file);
  if (/^https?:\/\/[^/]+\/r\/[a-f0-9]{12}\/?$/.test(text)) return text;
  throw Error(
    `This code isn’t a changeable QRpact code. It holds “${text.slice(0, 200)}”. We don’t store codes like this, so there is no account to show.`,
  );
}
