// Token logos as wallets accept them.
//
// A wallet reads a token's logo from the registry image URL and only accepts a
// square PNG or JPEG, at most 512px. A WebP, an SVG or an oversized photo is
// dropped without a word and the asset shows a blank icon for good — so every
// logo is squared and re-encoded here before it is uploaded.
const LOGO_SIZE = 512;
const WALLET_SAFE = /^image\/(png|jpeg)$/;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unreadable image'));
    };
    img.src = url;
  });
}

// Centre-crops to a square and re-encodes to PNG (keeping transparency).
// An image already in that shape is returned untouched; anything that cannot be
// read is passed through so a launch never stops over its logo.
export async function squareLogoFile(file, size = LOGO_SIZE) {
  if (!file) return file;
  try {
    const img = await loadImage(file);
    const square = img.width === img.height;
    if (WALLET_SAFE.test(file.type) && square && img.width <= size) return file;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const side = Math.min(img.width, img.height);
    ctx.drawImage(
      img,
      (img.width - side) / 2,
      (img.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size
    );
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return file;
    const name = `${(file.name || 'logo').replace(/\.[^.]+$/, '')}.png`;
    return new File([blob], name, { type: 'image/png' });
  } catch {
    return file;
  }
}