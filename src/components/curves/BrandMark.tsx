import Image from 'next/image';
import { cn } from '@/lib/utils';
// Static import: the optimizer source becomes a content-hashed /_next/static/media file (immutable caching).
import softyMark from '../../../public/brand/softy-mark.png';

/** The round Softy mark: no tilt, no edge filter. `alt=""` unless it is the only content of a link. */
export function BrandMark({
  size = 40,
  priority,
  alt = '',
  className,
}: {
  size?: number;
  priority?: boolean;
  alt?: string;
  className?: string;
}) {
  return (
    <Image
      src={softyMark}
      alt={alt}
      width={size}
      height={size}
      priority={priority}
      className={cn('shrink-0 rounded-[50%]', className)}
    />
  );
}
