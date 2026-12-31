import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";
export function Table({
  className,
  ...props
}: HTMLAttributes<HTMLTableElement>) {
  return <table data-slot="table" className={cn(className)} {...props} />;
}
export function TableHeader(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead data-slot="table-header" {...props} />;
}
export function TableBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody data-slot="table-body" {...props} />;
}
export function TableRow(props: HTMLAttributes<HTMLTableRowElement>) {
  return <tr data-slot="table-row" {...props} />;
}
export function TableHead(props: HTMLAttributes<HTMLTableCellElement>) {
  return <th data-slot="table-head" {...props} />;
}
export function TableCell(props: HTMLAttributes<HTMLTableCellElement>) {
  return <td data-slot="table-cell" {...props} />;
}
