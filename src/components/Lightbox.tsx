import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { GalleryItem } from '../types';
import { MediaImage } from './MediaImage';

interface LightboxProps {
  item: GalleryItem | null;
  onClose: () => void;
}

export function Lightbox({ item, onClose }: LightboxProps) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-modal-in relative w-full max-w-4xl overflow-hidden rounded-lg border border-[#362F29] bg-[#171412]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image preview"
          className="absolute right-3 top-3 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[#171412]/80 text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="aspect-[16/10] w-full bg-[#211D1A]">
          <MediaImage
            src={item.imageUrl}
            alt={item.title}
            fallbackLabel={item.fallbackTag}
            className="h-full w-full"
            tone="dark"
          />
        </div>

        <div className="p-5 text-[#F8F3EC]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#D9B86C]">
            <span>{item.fallbackTag}</span>
            {item.isSample && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sample Image</span>
              </>
            )}
          </div>
          <h3 className="mt-1 font-display text-2xl font-semibold">
            {item.title}
          </h3>
          <p className="mt-1.5 text-sm text-[#D6C9B8]/85">{item.caption}</p>
        </div>
      </div>
    </div>
  );
}
