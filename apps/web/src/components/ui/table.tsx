import { cn } from "@propninja/ui/lib/utils";

type TableProps = React.HTMLAttributes<HTMLTableElement> & {
  /** Skip the inner scroll wrapper so a parent can own the only scrollport. */
  embedded?: boolean;
};

export function Table({ className, embedded = false, ...props }: TableProps) {
  const table = (
    <table
      className={cn(
        "neubrutal-table border-collapse caption-bottom text-sm",
        embedded ? "leads-grid w-max min-w-full" : "w-full",
        className,
      )}
      {...props}
    />
  );

  if (embedded) return table;

  return (
    <div className="relative w-full overflow-auto rounded-xl border border-slate-200/80 shadow-sm dark:border-white/10">
      {table}
    </div>
  );
}

export function TableHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn(className)} {...props} />;
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn(className)} {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn("transition-colors data-[state=selected]:bg-slate-100", className)}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        "border border-black bg-[#204060] px-4 py-3 text-left align-middle font-heading text-xs font-bold uppercase tracking-wider text-white",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        "border border-black px-4 py-3 align-middle text-foreground dark:text-slate-50",
        className,
      )}
      {...props}
    />
  );
}
