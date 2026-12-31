import type { HTMLAttributes } from "react";
export function Alert(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={`alert ${props.className ?? ""}`}
      {...props}
    />
  );
}
