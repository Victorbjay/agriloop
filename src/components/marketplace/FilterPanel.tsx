"use client";

import { WASTE_TYPES, WASTE_CONDITIONS } from '@/lib/constants';
import type { WasteType } from '@/types';

interface FilterPanelProps {
  selectedTypes: WasteType[];
  onTypeChange: (types: WasteType[]) => void;
  selectedConditions: string[];
  onConditionChange: (conditions: string[]) => void;
  /** null means no price limit. */
  maxPrice: number | null;
  onPriceChange: (price: number | null) => void;
}

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

function CheckList({ legend, options, selected, onChange }: {
  legend: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-2 space-y-1">
        {options.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={selected.includes(option.value)}
              onChange={() => onChange(toggle(selected, option.value))}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const sentenceCase = (label: string) => label.charAt(0) + label.slice(1).toLowerCase();

const TYPE_OPTIONS = WASTE_TYPES.map((type) => ({
  value: type.value,
  label: type.value === 'other' ? 'Other' : sentenceCase(type.label),
}));

export default function FilterPanel({
  selectedTypes,
  onTypeChange,
  selectedConditions,
  onConditionChange,
  maxPrice,
  onPriceChange,
}: FilterPanelProps) {
  return (
    <div className="space-y-6">
      <label className="block text-sm font-semibold">
        Highest price per kg (₦)
        <input
          type="number"
          inputMode="decimal"
          min={0}
          className="field mt-1 font-normal"
          placeholder="Any price"
          value={maxPrice ?? ''}
          onChange={(e) => onPriceChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      </label>
      <CheckList legend="Material" options={TYPE_OPTIONS} selected={selectedTypes} onChange={onTypeChange} />
      <CheckList legend="Condition" options={WASTE_CONDITIONS} selected={selectedConditions} onChange={onConditionChange} />
    </div>
  );
}
