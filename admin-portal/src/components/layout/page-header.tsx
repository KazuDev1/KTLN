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
    <header className={`flex flex-col gap-3 pb-1 md:flex-row md:items-start md:justify-between ${className ?? ""}`}>
      <div className={`space-y-1 ${contentClassName ?? ""}`}>
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="break-words text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className={`flex flex-wrap items-center gap-2 ${actionsClassName ?? ""}`}>{actions}</div> : null}
    </header>
  );
}
