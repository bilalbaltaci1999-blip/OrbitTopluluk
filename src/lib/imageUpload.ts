const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

interface CompressOptions {
  maxDimension: number;
  maxChars: number;
  initialQuality?: number;
  minQuality?: number;
  squareCrop?: boolean;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel okunamadı.'));
    img.src = src;
  });
}

export function isDataImageUrl(value: string): boolean {
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

function renderCompressedImage(
  img: HTMLImageElement,
  options: CompressOptions,
): string {
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Fotoğraf boyutları okunamadı.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Fotoğraf işlenemedi.');
  }

  const initialQuality = options.initialQuality ?? 0.82;
  const minQuality = options.minQuality ?? 0.42;

  let currentMaxDim = options.maxDimension;
  for (let scaleAttempt = 0; scaleAttempt < 5; scaleAttempt++) {
    let sx = 0;
    let sy = 0;
    let sw = srcWidth;
    let sh = srcHeight;
    let dw = srcWidth;
    let dh = srcHeight;

    if (options.squareCrop) {
      const side = Math.min(srcWidth, srcHeight);
      sx = (srcWidth - side) / 2;
      sy = (srcHeight - side) / 2;
      sw = side;
      sh = side;
      const target = Math.min(side, currentMaxDim);
      dw = target;
      dh = target;
    } else {
      const scale = Math.min(1, currentMaxDim / Math.max(srcWidth, srcHeight));
      dw = Math.max(1, Math.round(srcWidth * scale));
      dh = Math.max(1, Math.round(srcHeight * scale));
    }

    canvas.width = dw;
    canvas.height = dh;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

    for (let q = initialQuality; q >= minQuality; q -= 0.1) {
      const dataUrl = canvas.toDataURL('image/jpeg', Math.max(minQuality, q));
      if (dataUrl.length <= options.maxChars) {
        return dataUrl;
      }
    }

    currentMaxDim = Math.max(128, Math.round(currentMaxDim * 0.78));
  }

  throw new Error('Fotoğraf boyutu küçültülemedi. Lütfen daha küçük bir fotoğraf seçin.');
}

export async function compressImageToDataUrl(
  file: File,
  options: CompressOptions,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Lütfen galeriden geçerli bir fotoğraf dosyası seçin.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Fotoğraf boyutu çok büyük (en fazla 15 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return renderCompressedImage(img, options);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function recompressDataImageUrl(
  dataUrl: string,
  options: CompressOptions,
): Promise<string> {
  if (!isDataImageUrl(dataUrl)) {
    throw new Error('Geçersiz görsel verisi.');
  }
  const img = await loadImageElement(dataUrl);
  return renderCompressedImage(img, options);
}

export function compressAvatarFile(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxDimension: 256,
    maxChars: 48000,
    initialQuality: 0.82,
    minQuality: 0.45,
    squareCrop: true,
  });
}

export function compressStoryImageFile(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxDimension: 720,
    maxChars: 220000,
    initialQuality: 0.78,
    minQuality: 0.4,
    squareCrop: false,
  });
}

export function compressChatImageFile(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxDimension: 640,
    maxChars: 180000,
    initialQuality: 0.75,
    minQuality: 0.4,
    squareCrop: false,
  });
}

export function recompressChatDataImageUrl(dataUrl: string): Promise<string> {
  return recompressDataImageUrl(dataUrl, {
    maxDimension: 640,
    maxChars: 175000,
    initialQuality: 0.72,
    minQuality: 0.38,
    squareCrop: false,
  });
}

export function compressProfileBannerFile(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxDimension: 1200,
    maxChars: 220000,
    initialQuality: 0.78,
    minQuality: 0.4,
    squareCrop: false,
  });
}

