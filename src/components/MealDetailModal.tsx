import { useEffect, useMemo, useState } from 'react';
import { Heart, Minus, Plus, X } from 'lucide-react';
import { formatNaira } from '../lib/format';
import type { CartModifierSelection, MenuItem } from '../types';
import { MediaImage } from './MediaImage';

interface MealDetailModalProps {
  item: MenuItem | null;
  isFavourite: boolean;
  onClose: () => void;
  onToggleFavourite: (id: string) => void;
  onAddToCart: (
    item: MenuItem,
    modifiers: CartModifierSelection[],
    quantity: number,
    instructions: string
  ) => void;
}

export function MealDetailModal({
  item,
  isFavourite,
  onClose,
  onToggleFavourite,
  onAddToCart,
}: MealDetailModalProps) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    // Pre-select the first option of each required single-choice group for effortless ordering
    const defaults: Record<string, string[]> = {};
    for (const group of item.modifierGroups) {
      if (group.required && !group.multiple && group.options.length > 0) {
        defaults[group.id] = [group.options[0].id];
      } else {
        defaults[group.id] = [];
      }
    }
    setSelected(defaults);
    setQuantity(1);
    setInstructions('');
    setValidationError(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [item, onClose]);

  const flatSelections = useMemo<CartModifierSelection[]>(() => {
    if (!item) return [];
    const list: CartModifierSelection[] = [];
    for (const group of item.modifierGroups) {
      const picked = selected[group.id] ?? [];
      for (const optionId of picked) {
        const opt = group.options.find((o) => o.id === optionId);
        if (opt) {
          list.push({
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            label: opt.label,
            priceDeltaKobo: opt.priceDeltaKobo,
          });
        }
      }
    }
    return list;
  }, [item, selected]);

  const lineUnitTotal = useMemo(() => {
    if (!item) return 0;
    const modSum = flatSelections.reduce((sum, m) => sum + m.priceDeltaKobo, 0);
    return item.priceKobo + modSum;
  }, [item, flatSelections]);

  if (!item) return null;

  const handleToggleOption = (
    groupId: string,
    optionId: string,
    multiple: boolean
  ) => {
    setValidationError(null);
    setSelected((prev) => {
      const current = prev[groupId] ?? [];
      if (!multiple) {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      return { ...prev, [groupId]: [...current, optionId] };
    });
  };

  const handleSubmit = () => {
    for (const group of item.modifierGroups) {
      if (group.required && (selected[group.id]?.length ?? 0) === 0) {
        setValidationError(`Please choose an option for ${group.name}.`);
        return;
      }
    }
    onAddToCart(item, flatSelections, quantity, instructions);
    onClose();
  };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="meal-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up sm:animate-modal-in flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#DDD2C2] bg-[#F8F3EC] text-[#171412] shadow-2xl sm:rounded-xl"
      >
        {/* Mobile drag affordance */}
        <div className="flex justify-center bg-[#171412] pt-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-[#D6C9B8]/40" />
        </div>

        {/* Image Header */}
        <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden bg-[#211D1A] sm:aspect-[21/9]">
          <MediaImage
            src={item.imageUrl}
            alt={item.name}
            fallbackLabel={item.imageFallbackLabel}
            className="h-full w-full"
            tone="dark"
          />
          <div className="absolute right-3 top-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleFavourite(item.id)}
              aria-label={
                isFavourite ? 'Remove from favourites' : 'Save to favourites'
              }
              aria-pressed={isFavourite}
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-[#171412]/80 text-[#F8F3EC] transition-colors hover:bg-[#171412]"
            >
              <Heart
                className={`h-4 w-4 ${
                  isFavourite ? 'fill-[#C2521F] text-[#C2521F]' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meal details"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-[#171412]/80 text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5147]">
            <span>{item.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{item.prepTimeMin} min prep</span>
            <span aria-hidden="true">·</span>
            <span>Spice: {item.spiceLevel}</span>
            {item.dietaryNote && (
              <>
                <span aria-hidden="true">·</span>
                <span>{item.dietaryNote}</span>
              </>
            )}
            {item.isSample && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#9A5B13]">
                  Sample Meal &amp; Price
                </span>
              </>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="meal-modal-title"
              className="font-display text-3xl font-semibold leading-tight text-[#171412]"
            >
              {item.name}
            </h2>
            <span className="tabular-nums text-lg font-semibold text-[#171412]">
              {formatNaira(item.priceKobo)}
            </span>
          </div>

          <p className="mt-2.5 text-sm leading-relaxed text-[#5C5147]">
            {item.fullDescription}
          </p>

          {/* Modifier Groups */}
          {item.modifierGroups.length > 0 && (
            <div className="mt-6 space-y-6">
              {item.modifierGroups.map((group) => {
                const picked = selected[group.id] ?? [];
                return (
                  <fieldset
                    key={group.id}
                    className="border-t border-[#DDD2C2] pt-4"
                  >
                    <legend className="flex w-full items-baseline justify-between text-sm font-semibold text-[#171412]">
                      <span>{group.name}</span>
                      <span className="text-xs font-normal text-[#5C5147]">
                        {group.required ? 'Required' : 'Optional'}
                        {group.multiple ? ' · Select any' : ' · Choose one'}
                      </span>
                    </legend>
                    <div className="mt-3 space-y-2">
                      {group.options.map((opt) => {
                        const checked = picked.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-sm transition-colors ${
                              checked
                                ? 'border-[#C2521F] bg-[#EFE7DA]'
                                : 'border-[#DDD2C2] bg-[#FBF8F3] hover:border-[#C49A45]'
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              <input
                                type={group.multiple ? 'checkbox' : 'radio'}
                                name={group.id}
                                checked={checked}
                                onChange={() =>
                                  handleToggleOption(
                                    group.id,
                                    opt.id,
                                    group.multiple
                                  )
                                }
                                className="h-4 w-4 accent-[#C2521F]"
                              />
                              <span>{opt.label}</span>
                            </span>
                            <span className="tabular-nums text-xs text-[#5C5147]">
                              {opt.priceDeltaKobo > 0
                                ? `+${formatNaira(opt.priceDeltaKobo)}`
                                : 'Included'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </div>
          )}

          {/* Special instructions */}
          <div className="mt-6 border-t border-[#DDD2C2] pt-4">
            <label
              htmlFor="meal-instructions"
              className="block text-sm font-semibold text-[#171412]"
            >
              Special instructions
            </label>
            <p className="mt-0.5 text-xs text-[#5C5147]">
              Allergies, pepper preferences, or cutlery notes.
            </p>
            <textarea
              id="meal-instructions"
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Less oil, sauce on the side"
              className="mt-2 w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 py-2.5 text-sm text-[#171412] placeholder:text-[#5C5147]/60 focus:border-[#C2521F] focus:outline-none"
            />
          </div>

          {validationError && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
            >
              {validationError}
            </p>
          )}
        </div>

        {/* Sticky Footer Bar */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[#DDD2C2] bg-[#FBF8F3] px-5 py-4 sm:px-7">
          <div className="inline-flex items-center rounded-md border border-[#DDD2C2] bg-[#F8F3EC]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center text-[#171412] transition-colors hover:bg-[#EFE7DA]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="tabular-nums min-w-[2.25rem] text-center text-sm font-semibold">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center text-[#171412] transition-colors hover:bg-[#EFE7DA]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!item.isAvailable}
            className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-md bg-[#C2521F] px-5 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>Add to Cart</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {formatNaira(lineUnitTotal * quantity)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
