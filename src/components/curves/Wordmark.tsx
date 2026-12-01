import Image from 'next/image';
import { common } from '@/content/ar';
import { cn } from '@/lib/utils';
// Static imports: the optimizer sources become content-hashed /_next/static/media files.
import softyWordmark from '../../../public/brand/softy-wordmark.png';
import softyWordmarkWhite from '../../../public/brand/softy-wordmark-white.png';

/** The Softy wordmark (1002x279): `navy` on light surfaces, `white` on navy. No CSS filter. */
export function Wordmark({
  tone = 'navy',
  width = 160,
  priority,
  alt = common.brand,
  className,
}: {
  tone?: 'navy' | 'white';
  width?: number;
  priority?: boolean;
  alt?: string;
  className?: string;
}) {
  return (
    <Image
      src={tone === 'white' ? softyWordmarkWhite : softyWordmark}
      alt={alt}
      width={width}
      height={Math.round((width * 279) / 1002)}
      priority={priority}
      className={cn('h-auto shrink-0', className)}
    />
  );
}
