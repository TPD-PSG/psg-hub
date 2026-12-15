"use client";

// Pick a venue by typing (15 Dec 2026, Toby: the long drop-downs made venues hard to find): the shared
// type-ahead box with Venues' name and town. Type part of the name or the town in any order.
import SearchSelect from "@/components/SearchSelect";

export type PickVenue = { id: number; name: string; city?: string | null };

export default function VenuePicker<T extends PickVenue>({ venues, value, onPick, placeholder = "Type a venue or town", ...rest }: {
  venues: T[]; value: string | number | null | undefined; onPick: (v: T | null) => void; placeholder?: string; disabled?: boolean;
  className?: string; style?: React.CSSProperties; listStyle?: React.CSSProperties; id?: string; ariaLabel?: string; noneLabel?: string; onAdd?: (typed: string) => void; addLabel?: string;
}) {
  return <SearchSelect {...rest} placeholder={placeholder} value={value == null ? "" : String(value)}
    options={venues.map(v => ({ value: String(v.id), label: v.name, hint: v.city ?? null }))}
    onChange={id => onPick(venues.find(v => String(v.id) === id) ?? null)} />;
}
