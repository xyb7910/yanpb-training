import { cn } from "./lib/cn";

export function Progress({
  value,
  tone = "primary",
  label,
  className,
}: {
  value: number;
  tone?: "primary" | "success" | "warning" | "destructive";
  label?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const toneClass = {
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
  }[tone];

  return (
    <div className={cn("space-y-1", className)}>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full rounded-full transition-all", toneClass)} style={{ width: `${clamped}%` }} />
      </div>
      {label ? <p className="text-xs text-muted-foreground">{label}</p> : null}
    </div>
  );
}
