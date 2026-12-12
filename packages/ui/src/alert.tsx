import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import * as React from "react";
import { cn } from "./lib/cn";

type AlertVariant = "info" | "success" | "warning" | "error";

const variantStyles: Record<AlertVariant, { wrapper: string; icon: React.ReactNode }> = {
  info: { wrapper: "border-primary/30 bg-primary/10 text-foreground", icon: <Info className="size-4 text-primary" /> },
  success: {
    wrapper: "border-success/30 bg-success/10 text-foreground",
    icon: <CheckCircle2 className="size-4 text-success" />,
  },
  warning: {
    wrapper: "border-warning/30 bg-warning/10 text-foreground",
    icon: <AlertTriangle className="size-4 text-warning" />,
  },
  error: {
    wrapper: "border-destructive/30 bg-destructive/10 text-foreground",
    icon: <XCircle className="size-4 text-destructive" />,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
}: {
  variant?: AlertVariant;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const style = variantStyles[variant];
  return (
    <div role="alert" className={cn("flex gap-3 rounded-md border p-3 text-sm", style.wrapper, className)}>
      <span className="mt-0.5 shrink-0">{style.icon}</span>
      <div className="space-y-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className="text-muted-foreground">{children}</div> : null}
      </div>
    </div>
  );
}
