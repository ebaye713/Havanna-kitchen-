import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  fallbackLabel: string;
  className?: string;
  tone?: 'dark' | 'light';
  priority?: boolean;
}

export function MediaImage({
  src,
  alt,
  fallbackLabel,
  className = '',
  tone = 'dark',
  priority = false,
}: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 px-4 text-center ${
          tone === 'dark'
            ? 'bg-[#211D1A] text-[#D6C9B8]'
            : 'bg-[#EFE7DA] text-[#5C5147]'
        } ${className}`}
      >
        <UtensilsCrossed
          className="h-6 w-6 opacity-60 text-[#C49A45]"
          aria-hidden="true"
        />
        <span className="font-display text-lg font-semibold tracking-wide">
          {fallbackLabel}
        </span>
        <span className="text-[11px] opacity-75">Photo pending upload</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
