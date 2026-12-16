// Cloudinary image hosting.
//
// Set these in frontend/.env (then restart `npm run dev`):
//   VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
//   VITE_CLOUDINARY_ICON_FOLDER=solesyndicate/icons     (optional, this is the default)
//
// While VITE_CLOUDINARY_CLOUD_NAME is empty, every image falls back to the copy that
// ships inside the app (src/assets), so nothing breaks before Cloudinary is set up.

const cloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
// Leave VITE_CLOUDINARY_ICON_FOLDER empty (VITE_CLOUDINARY_ICON_FOLDER=) if your
// Cloudinary URLs have no folder in them (see the note in the setup steps).
const iconFolder = (import.meta.env.VITE_CLOUDINARY_ICON_FOLDER ?? 'solesyndicate/icons')
  .trim()
  .replace(/^\/+|\/+$/g, '');

export const isCloudinaryConfigured = Boolean(cloudName);

// https://res.cloudinary.com/<cloud>/image/upload/[transformations/]<public id>
export function cloudinaryImage(publicId, fallbackUrl, transformations = '') {
  if (!cloudName || !publicId) return fallbackUrl;
  const t = transformations ? `${transformations.replace(/^\/+|\/+$/g, '')}/` : '';
  return `https://res.cloudinary.com/${cloudName}/image/upload/${t}${publicId}`;
}

// Icons live in the Cloudinary folder above, one file per icon: check.png, remove.png, ...
export function cloudinaryIcon(fileName, fallbackUrl) {
  return cloudinaryImage(iconFolder ? `${iconFolder}/${fileName}` : fileName, fallbackUrl);
}

// ---------------------------------------------------------------------------
// Product (listing) photos
//
// Photos are sent straight from the browser to Cloudinary with an UNSIGNED upload
// preset (no secret key in the app). Create it once in Cloudinary:
//   Settings > Upload > Upload presets > Add upload preset
//     Signing mode: Unsigned, Asset folder: solesyndicate/products
// then set in frontend/.env:
//   VITE_CLOUDINARY_UPLOAD_PRESET=your_preset_name
// ---------------------------------------------------------------------------
const uploadPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
// Optional: only needed if you do NOT set the folder inside the preset.
const productFolder = (import.meta.env.VITE_CLOUDINARY_PRODUCT_FOLDER || '')
  .trim()
  .replace(/^\/+|\/+$/g, '');

export const isCloudinaryUploadReady = Boolean(cloudName && uploadPreset);

// Largest picture we send as-is. Bigger phone photos are sent as the smaller copy the
// app already made, so the upload stays under Cloudinary's free-plan size limit.
export const CLOUDINARY_MAX_UPLOAD_BYTES = 9 * 1024 * 1024;

// Stored link = the picture with fast-delivery settings built in: the best format for
// each browser (f_auto), automatic quality (q_auto) and at most 1200px wide.
function withDeliverySettings(secureUrl) {
  return String(secureUrl).replace('/image/upload/', '/image/upload/f_auto,q_auto,w_1200,c_limit/');
}

// `source` is a File/Blob, or a data: URL string. Returns the https link to the picture.
export async function uploadProductImageToCloudinary(source) {
  if (!isCloudinaryUploadReady) throw new Error('Cloudinary is not set up.');

  const body = new FormData();
  body.append('file', source);
  body.append('upload_preset', uploadPreset);
  if (productFolder) body.append('folder', productFolder);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.secure_url) {
    throw new Error(json?.error?.message || `Cloudinary upload failed (${res.status}).`);
  }
  return withDeliverySettings(json.secure_url);
}