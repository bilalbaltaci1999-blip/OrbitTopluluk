const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024;
const AVATAR_MAX_CHARS = 60_000;
const BANNER_MAX_CHARS = 180_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('read_failed'));
    };
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}

function renderCompressedJpeg(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  quality: number,
  cropToFill: boolean,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('canvas_unavailable');
  }

  // Paint white base so transparent PNG/WebP images convert cleanly to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  if (cropToFill) {
    const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const dstRatio = targetWidth / Math.max(1, targetHeight);
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (srcRatio > dstRatio) {
      sw = Math.round(img.naturalHeight * dstRatio);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else if (srcRatio < dstRatio) {
      sh = Math.round(img.naturalWidth / dstRatio);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
  } else {
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  }

  return canvas.toDataURL('image/jpeg', quality);
}

async function validateAndLoadImage(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Lütfen galeriden geçerli bir görsel dosyası seçin.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Seçilen görsel çok büyük (en fazla 15 MB olabilir).');
  }
  let dataUrl: string;
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch {
    throw new Error('Görsel okunamadı. Lütfen başka bir fotoğraf seçin.');
  }
  try {
    return await loadImage(dataUrl);
  } catch {
    throw new Error('Bu görsel biçimi açılamadı. Lütfen JPG, PNG veya WebP seçin.');
  }
}

export async function compressProfileAvatar(file: File): Promise<string> {
  const img = await validateAndLoadImage(file);
  const attempts: Array<[number, number]> = [
    [256, 0.8],
    [256, 0.65],
    [224, 0.56],
    [192, 0.5],
  ];

  for (const [size, quality] of attempts) {
    const result = renderCompressedJpeg(img, size, size, quality, true);
    if (result.length <= AVATAR_MAX_CHARS) {
      return result;
    }
  }
  throw new Error('Profil fotoğrafı sıkıştırılamadı. Lütfen daha sade bir görsel seçin.');
}

export async function compressProfileBanner(file: File): Promise<string> {
  const img = await validateAndLoadImage(file);
  const attempts: Array<[number, number, number]> = [
    [960, 480, 0.78],
    [840, 420, 0.66],
    [720, 360, 0.56],
    [640, 320, 0.48],
  ];

  for (const [width, height, quality] of attempts) {
    const result = renderCompressedJpeg(img, width, height, quality, true);
    if (result.length <= BANNER_MAX_CHARS) {
      return result;
    }
  }
  throw new Error('Arka plan görseli sıkıştırılamadı. Lütfen daha küçük bir görsel seçin.');
}
