import type { HTMLAttributes } from "react";
export function Badge(props: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      data-slot="badge"
      className={`badge ${props.className ?? ""}`}
      {...props}
    />
  );
}
