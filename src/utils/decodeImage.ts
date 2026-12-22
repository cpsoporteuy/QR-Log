import jsQR from 'jsqr';

function loadImageFromFile(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo cargar la imagen.'));
    };
    img.src = url;
  });
}

function tryDecodeCanvas(
  img: HTMLImageElement,
  maxDimension: number | null,
): string | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width === 0 || height === 0) return null;

  if (maxDimension && Math.max(width, height) > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });

  return result ? result.data : null;
}

export async function decodeQrFromImage(file: File | Blob): Promise<string | null> {
  const img = await loadImageFromFile(file);

  const passes: Array<number | null> = [1200, 720, null];
  for (const dim of passes) {
    const decoded = tryDecodeCanvas(img, dim);
    if (decoded) return decoded;
  }
  return null;
}
