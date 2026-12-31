export { Button } from "../../components/ui/button";
export { Card } from "../../components/ui/card";
export { Input } from "../../components/ui/input";

import { FileUp, Search as SearchIcon } from "lucide-react";
import { type ChangeEvent, type ReactNode, useRef } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="backdrop" role="presentation">
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <header>
          <h2 id="dialog-title">{title}</h2>
          <Button aria-label="閉じる" onClick={onClose}>
            ×
          </Button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="search-field">
      <SearchIcon aria-hidden="true" />
      <Input
        aria-label="検索"
        placeholder="検索"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function FileDropZone({
  label,
  inputLabel,
  accept,
  multiple,
  onChange,
}: {
  label: string;
  inputLabel: string;
  accept: string;
  multiple?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const inputReference = useRef<HTMLInputElement>(null);
  return (
    <label className="drop">
      <FileUp aria-hidden="true" />
      <span>{label}</span>
      <input
        ref={inputReference}
        className="visually-hidden"
        type="file"
        aria-label={inputLabel}
        accept={accept}
        multiple={multiple}
        onChange={onChange}
      />
    </label>
  );
}

export function Tabs({
  items,
  value,
  onChange,
}: {
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          className={value === item.value ? "active" : ""}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
