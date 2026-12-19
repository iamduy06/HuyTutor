export const BLOCKED_VIDEO_EXTENSIONS = new Set<string>([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.flv',
  '.wmv',
  '.m4v',
  '.3gp',
  '.ogv',
  '.mpeg',
  '.mpg',
  '.ts',
]);

function hasBlockedVideoExtension(candidatePath: string): boolean {
  const dotIdx = candidatePath.lastIndexOf('.');
  if (dotIdx === -1) return false;

  const rawExt = candidatePath.slice(dotIdx);
  const normalizedExt = `.${rawExt.slice(1).replace(/[^a-z0-9.]/g, '')}`;
  return (
    BLOCKED_VIDEO_EXTENSIONS.has(rawExt) ||
    BLOCKED_VIDEO_EXTENSIONS.has(normalizedExt)
  );
}

export function isVideoFile(file: File | { name?: string; type?: string }): boolean {
  const mime = (file?.type || '').trim().toLowerCase();
  if (mime.startsWith('video/')) {
    return true;
  }

  const rawName = file?.name || '';
  if (rawName.includes('\u0000')) {
    return true;
  }

  const lowerName = rawName.trim().toLowerCase();
  const cleanPath = lowerName.split(/[?#;]/)[0];
  if (hasBlockedVideoExtension(cleanPath)) {
    return true;
  }

  const trimmedTrailing = cleanPath.replace(/[^a-z0-9]+$/g, '');
  if (trimmedTrailing && trimmedTrailing !== cleanPath && hasBlockedVideoExtension(trimmedTrailing)) {
    return true;
  }

  return false;
}

export function assertNotVideoFileClient(file: File): void {
  if (isVideoFile(file)) {
    const label = file.name || file.type || 'video';
    throw new Error(
      `Không cho phép tải tệp video (${label}) lên Cloudflare R2. Vui lòng nhúng liên kết YouTube.`
    );
  }
}
