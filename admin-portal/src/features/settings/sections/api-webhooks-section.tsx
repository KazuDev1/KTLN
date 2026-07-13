"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { appToast } from "@/lib/toast";

export function ApiWebhooksSection() {
  const t = useTranslations("settings");
  const [apiKey, setApiKey] = useState("pk_live_51Ny8bCFjPz91aKsH2K83Jld9aK1Pz");
  const [showApiKey, setShowApiKey] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("https://api.yourdomain.com/webhooks/incoming");
  const [webhookSecret, setWebhookSecret] = useState("whsec_aBcdEfGhIjKlMnOpQrStUvWxYz");
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    appToast.success({
      title: t("apiWebhooks.copied"),
      description: label,
    });
  };

  const handleRegenerateApiKey = () => {
    const newKey = "pk_live_" + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    setApiKey(newKey);
    appToast.success({
      title: "API Key Regenerated",
      description: "Please update your client applications.",
    });
  };

  const handleRegenerateWebhookSecret = () => {
    const newSecret = "whsec_" + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    setWebhookSecret(newSecret);
    appToast.success({
      title: "Webhook Secret Regenerated",
      description: "Please verify signatures with the new secret.",
    });
  };

  return (
    <div className="space-y-6">
      <SectionCard title={t("apiWebhooks.apiKeys")} description={t("apiWebhooks.description")}>
        <div className="space-y-4 max-w-2xl">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Live Publishable API Key
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  value={showApiKey ? apiKey : apiKey.replace(/./g, "•").slice(0, 36)}
                  readOnly
                  className="font-mono text-xs pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button size="icon" variant="outline" onClick={() => handleCopy(apiKey, "Publishable API Key")}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button variant="outline" className="gap-2" onClick={handleRegenerateApiKey}>
                <RefreshCw className="h-4 w-4" />
                {t("apiWebhooks.regenerate")}
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Webhook Settings" description="Configure destination webhook endpoints for core system events.">
        <div className="space-y-4 max-w-2xl">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="webhookUrl">
              {t("apiWebhooks.webhookEndpoint")}
            </label>
            <div className="flex gap-2">
              <Input
                id="webhookUrl"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="font-mono text-xs"
              />
              <Button size="sm" onClick={() => appToast.success({ title: "Webhook Endpoint Saved", description: webhookUrl })}>
                Save URL
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("apiWebhooks.webhookSecret")}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  value={showWebhookSecret ? webhookSecret : webhookSecret.replace(/./g, "•").slice(0, 36)}
                  readOnly
                  className="font-mono text-xs pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                  className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  {showWebhookSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button size="icon" variant="outline" onClick={() => handleCopy(webhookSecret, "Webhook Secret")}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button variant="outline" className="gap-2" onClick={handleRegenerateWebhookSecret}>
                <RefreshCw className="h-4 w-4" />
                {t("apiWebhooks.regenerate")}
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
