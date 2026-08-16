import type { ReactNode } from "react";

export function PageHeader({
  actions,
  actionsClassName,
  className,
  contentClassName,
  description,
  eyebrow,
  title,
}: {
  actions?: ReactNode;
  actionsClassName?: string;
  className?: string;
  contentClassName?: string;
  description?: string;
  eyebrow?: string;
  title: string;
}) {
  return (
    <header className={`flex flex-col gap-3 border-b border-border-subtle pb-4 md:flex-row md:items-end md:justify-between ${className ?? ""}`}>
      <div className={`space-y-1 ${contentClassName ?? ""}`}>
        {eyebrow ? (
          <p className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className={`flex flex-wrap gap-2 ${actionsClassName ?? ""}`}>{actions}</div> : null}
    </header>
  );
}
