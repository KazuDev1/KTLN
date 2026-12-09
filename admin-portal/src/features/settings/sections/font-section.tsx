"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const fonts = [
  ["system", ""],
  ["roboto", "Roboto"],
  ["inter", "Inter"],
  ["noto-sans", "Noto Sans"],
  ["be-vietnam-pro", "Be Vietnam Pro"],
  ["lora", "Lora"],
  ["playfair-display", "Playfair Display"],
  ["merriweather", "Merriweather"],
  ["nunito", "Nunito"],
  ["barlow-condensed", "Barlow Condensed"],
  ["josefin-sans", "Josefin Sans"],
] as const;

export function FontSection() {
  const t = useTranslations("settings");
  const [font, setFont] = useState(() =>
    (typeof document !== "undefined" && document.documentElement.dataset.adminFont) || "inter",
  );

  function selectFont(id: (typeof fonts)[number][0]) {
    setFont(id);
    document.documentElement.setAttribute("data-admin-font", id);
    try {
      localStorage.setItem("pera-admin-font", id);
    } catch {
      // The current page can still apply the selection.
    }
  }

  return (
    <fieldset className="min-w-0 rounded-xl border border-border bg-card p-5">
      <legend className="sr-only">{t("navigation.font")}</legend>
      <h2 className="mb-4 text-lg font-semibold">{t("navigation.font")}</h2>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {fonts.map(([id, label]) => (
          <label
            key={id}
            className={cn(
              "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 hover:bg-accent focus-within:ring-2 focus-within:ring-ring",
              font === id ? "border-primary bg-primary/5" : "border-border",
            )}
          >
            <span style={{ fontFamily: id === "system" ? "system-ui" : `"pera-${id}", system-ui` }}>
              {label || t("font.system")}
            </span>
            <input
              type="radio"
              name="admin-font"
              value={id}
              checked={font === id}
              onChange={() => selectFont(id)}
              className="size-4 shrink-0 accent-primary"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
