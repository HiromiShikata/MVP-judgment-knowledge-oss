import type { InputHTMLAttributes } from "react";
export function Checkbox(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input data-slot="checkbox" type="checkbox" {...props} />;
}
