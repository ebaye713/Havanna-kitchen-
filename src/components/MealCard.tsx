import { Heart, Plus } from 'lucide-react';
import { formatNaira } from '../lib/format';
import type { MenuItem } from '../types';
import { MediaImage } from './MediaImage';

interface MealCardProps {
  item: MenuItem;
  isFavourite: boolean;
  onSelect: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onToggleFavourite: (id: string) => void;
}

export function MealCard({
  item,
  isFavourite,
  onSelect,
  onQuickAdd,
  onToggleFavourite,
}: MealCardProps) {
  return (
    <article className="card-elevate group flex h-full flex-col overflow-hidden rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] hover:border-[#C49A45]/70">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#211D1A]">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="block h-full w-full text-left"
          aria-label={`View details for ${item.name}`}
        >
          <MediaImage
            src={item.imageUrl}
            alt={`${item.name} — sample presentation`}
            fallbackLabel={item.imageFallbackLabel}
            className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
            tone="dark"
          />
        </button>

        <button
          type="button"
          onClick={() => onToggleFavourite(item.id)}
          aria-label={
            isFavourite
              ? `Remove ${item.name} from favourites`
              : `Save ${item.name} to favourites`
          }
          aria-pressed={isFavourite}
          className="absolute right-2.5 top-2.5 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-[#171412]/75 text-[#F8F3EC] backdrop-blur-xs transition-colors hover:bg-[#171412]"
        >
          <Heart
            className={`h-4 w-4 ${
              isFavourite ? 'fill-[#C2521F] text-[#C2521F]' : 'text-[#F8F3EC]'
            }`}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C5147]">
          <span>{item.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span>{item.prepTimeMin} min</span>
          {item.isSample && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#9A5B13]">Sample</span>
            </>
          )}
        </div>

        <h3 className="mt-1.5 font-display text-2xl font-semibold leading-tight text-[#171412]">
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="text-left transition-colors hover:text-[#C2521F]"
          >
            {item.name}
          </button>
        </h3>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#5C5147]">
          {item.shortDescription}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#EAE0D2] pt-4">
          <div className="tabular-nums text-base font-semibold text-[#171412]">
            {formatNaira(item.priceKobo)}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelect(item)}
              className="min-h-[38px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-[#5C5147] transition-colors hover:bg-[#EFE7DA] hover:text-[#171412]"
            >
              Details
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd(item)}
              disabled={!item.isAvailable}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#171412] px-3.5 text-xs font-semibold text-[#F8F3EC] transition-colors hover:bg-[#C2521F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {item.isAvailable ? 'Add' : 'Sold out'}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
