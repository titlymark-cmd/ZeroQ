"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

type SchoolOption = { id: string; name: string; county?: string | null };

type Props = {
  schools: SchoolOption[];
  name: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

export function SearchableSchoolSelect({
  schools, name, value, defaultValue = "", onValueChange,
  placeholder = "Type to search schools…", disabled = false, required = false,
  className = "",
}: Props) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selectedValue = value ?? internalValue;
  const selected = schools.find((school) => school.id === selectedValue);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return schools;
    return schools.filter((school) =>
      `${school.name} ${school.county ?? ""}`.toLocaleLowerCase().includes(term)
    );
  }, [schools, query]);

  function choose(id: string) {
    if (value === undefined) setInternalValue(id);
    onValueChange?.(id);
    setQuery("");
    setOpen(false);
  }

  return (
    <div className={`relative w-full ${className}`}>
      <input type="hidden" name={name} value={selectedValue}/>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
        <input
          type="search"
          required={required}
          value={open ? query : (selected ? `${selected.name}${selected.county ? ` · ${selected.county}` : ""}` : query)}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          aria-label="Search and choose a school"
          aria-expanded={open}
          onFocus={() => { setOpen(true); setQuery(""); }}
          onBlur={() => { setOpen(false); setQuery(""); }}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") { setOpen(false); setQuery(""); }
            if (event.key === "Enter" && open && filtered[0]) { event.preventDefault(); choose(filtered[0].id); }
          }}
          className="w-full rounded-lg border border-white/10 bg-[#101b16] py-3 pl-10 pr-10 text-sm text-white outline-none transition focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/10 disabled:opacity-50"
        />
        {selectedValue && <button type="button" aria-label="Clear school selection" onClick={() => choose("")} className="absolute right-9 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"><X size={15}/></button>}
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/40"/>
      </div>
      {open && !disabled && <div className="absolute z-50 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-white/10 bg-[#101b16] p-1 shadow-2xl shadow-black/50">
        <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[.14em] text-white/35">{filtered.length} {filtered.length === 1 ? "school" : "schools"} found</p>
        {filtered.length ? filtered.map((school) => <button key={school.id} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(school.id)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left text-sm text-white/85 transition hover:bg-emerald-300/10 hover:text-white">
          <span className="min-w-0"><span className="block truncate font-medium">{school.name}</span>{school.county && <span className="mt-0.5 block text-xs text-white/40">{school.county} County</span>}</span>
          {selectedValue === school.id && <Check size={16} className="shrink-0 text-emerald-300"/>}
        </button>) : <p className="px-3 py-5 text-center text-sm text-white/45">No schools found. Try another name or county.</p>}
      </div>}
      {open && <button type="button" aria-label="Close school search" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)}/>}
    </div>
  );
}
