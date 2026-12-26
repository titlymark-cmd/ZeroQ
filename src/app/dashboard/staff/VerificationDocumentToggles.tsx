"use client";

import { useMemo, useState } from "react";

const DOCUMENT_OPTIONS = [
  "Birth Certificate",
  "KJSEA Assessment Report",
  "Passport Photo",
  "Guardian Consent Form",
  "Transfer Letter",
];

export default function VerificationDocumentToggles({ initialValues }: { initialValues: string[] }) {
  const initial = useMemo(() => initialValues?.length ? initialValues : ["Birth Certificate", "KJSEA Assessment Report"], [initialValues]);
  const [selected, setSelected] = useState<string[]>(initial);
  const options = [...new Set([...DOCUMENT_OPTIONS, ...initial])];
  const toggle = (value: string) => setSelected(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  return <div className="rules-chip-grid">
    <input type="hidden" name="requiredDocuments" value={selected.join("\n")}/>
    {options.map(value => <label key={value} className={selected.includes(value) ? "is-on" : ""}>
      <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)}/>
      <span>{value}</span>
    </label>)}
  </div>;
}
