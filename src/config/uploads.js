export const UPLOAD_LIMITS = Object.freeze({ maxBytes: 5 * 1024 * 1024, maxConcurrent: 4 });
export const UPLOAD_TYPES = Object.freeze({
  'image/png': Object.freeze(['.png']),
  'image/jpeg': Object.freeze(['.jpg', '.jpeg']),
  'application/pdf': Object.freeze(['.pdf'])
});
