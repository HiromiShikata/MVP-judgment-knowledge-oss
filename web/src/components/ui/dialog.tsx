import type { HTMLAttributes } from "react";
export function Dialog(props: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="dialog" role="dialog" {...props} />;
}
