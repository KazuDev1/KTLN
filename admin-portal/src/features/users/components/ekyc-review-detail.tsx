"use client";

import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Fingerprint,
  Gauge,
  Globe,
  History,
  Laptop,
  MapPin,
  MonitorSmartphone,
  MoreHorizontal,
  RotateCw,
  ScanFace,
  ShieldCheck,
  XCircle,
  ZoomIn,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type Tone = "danger" | "info" | "muted" | "success" | "warning";
type DecisionDialog = "approve" | "reject" | "reupload" | null;

const user = {
  attempts: "3",
  avatar: "NA",
  country: "Vietnam",
  createdDate: "2026-05-14",
  device: "iPhone 15 Pro",
  documentType: "CCCD",
  email: "nguyen.an@example.com",
  id: "USR-24091",
  ipAddress: "113.161.84.22",
  lastLogin: "2026-07-12 20:41",
  name: "Nguyen Van An",
  phone: "+84 912 345 678",
  verificationTime: "2026-07-13 09:12",
};

const ocrFields = [
  ["fullName", "Nguyen Van An", 98],
  ["citizenId", "079203012345", 98],
  ["dateOfBirth", "1997-09-16", 96],
  ["gender", "Male", 94],
  ["nationality", "Vietnamese", 97],
  ["issueDate", "2022-04-19", 91],
  ["expiryDate", "2032-04-19", 89],
  ["address", "12 Nguyen Hue, District 1, Ho Chi Minh City", 82],
  ["origin", "Ben Tre", 93],
  ["residence", "Ho Chi Minh City", 76],
  ["authority", "Ministry of Public Security", 54],
] as const;

const validationItems = [
  ["documentDetected", "success"],
  ["ocrCompleted", "success"],
  ["mrzParsed", "muted"],
  ["expirationChecked", "success"],
  ["tampering", "success"],
  ["reflection", "warning"],
  ["cropping", "success"],
  ["missingCorner", "success"],
  ["blur", "warning"],
  ["fakeScreen", "success"],
] as const;

const timelineItems = [
  ["submitted", "2026-07-13 08:58", "system", "success"],
  ["ocrCompleted", "2026-07-13 09:00", "system", "success"],
  ["faceMatch", "2026-07-13 09:02", "system", "success"],
  ["livenessPassed", "2026-07-13 09:03", "system", "success"],
  ["reviewStarted", "2026-07-13 09:12", "reviewer", "info"],
  ["previousReject", "2026-07-11 18:27", "reviewer", "warning"],
  ["currentReview", "2026-07-13 09:18", "reviewer", "info"],
] as const;

const riskFlags = [
  ["tooManyAttempts", "warning"],
  ["blacklistedDevice", "muted"],
  ["duplicateFace", "danger"],
  ["duplicateCitizenId", "success"],
  ["highRiskIp", "warning"],
  ["vpn", "warning"],
  ["rootedDevice", "success"],
  ["emulator", "success"],
  ["locationMismatch", "warning"],
] as const;

function toneClass(tone: Tone) {
  return {
    danger: "border-destructive/30 bg-destructive/10 text-destructive",
    info: "border-info/30 bg-info/10 text-info",
    muted: "border-border bg-muted text-muted-foreground",
    success: "border-success/30 bg-success/10 text-success",
    warning: "border-warning/30 bg-warning/10 text-warning",
  }[tone];
}

function confidenceTone(value: number): Tone {
  if (value >= 90) {
    return "success";
  }

  if (value >= 75) {
    return "warning";
  }

  return "danger";
}

export function EkycReviewDetail() {
  const t = useTranslations("users.ekyc");
  const [documentSide, setDocumentSide] = useState<"front" | "back">("front");
  const [overlayEnabled, setOverlayEnabled] = useState(true);
  const [notes, setNotes] = useState("");
  const [dialog, setDialog] = useState<DecisionDialog>(null);
  const translatedOcrFields = useMemo(
    () =>
      ocrFields.map(([key, value, confidence]) => ({
        confidence,
        key,
        label: t(`ocr.${key}`),
        value,
      })),
    [t],
  );

  return (
    <PageContainer className="space-y-4">
      <PageHeader
        actionsClassName="gap-1.5"
        actions={
          <>
            <Button className="bg-success text-white hover:bg-success/90" onClick={() => setDialog("approve")}>
              <ShieldCheck className="h-4 w-4" />
              {t("actions.approve")}
            </Button>
            <Button onClick={() => setDialog("reject")} variant="destructive">
              <XCircle className="h-4 w-4" />
              {t("actions.reject")}
            </Button>
            <Button onClick={() => setDialog("reupload")} variant="outline">
              <Download className="h-4 w-4" />
              {t("actions.requestReupload")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label={t("actions.more")} size="icon" variant="ghost">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>
                  <History className="h-4 w-4" />
                  {t("timeline.title")}
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <FileText className="h-4 w-4" />
                  {t("actions.download")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
        className="gap-2 pb-3"
        contentClassName="space-y-0.5"
        description={t("page.description")}
        eyebrow={`${t("page.breadcrumbUsers")} / ${t("page.breadcrumbReview")}`}
        title={t("page.title")}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(320px,3fr)]">
        <main className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 p-3">
              <div className="space-y-0.5">
                <CardTitle>{t("document.title")}</CardTitle>
                <p className="text-sm text-muted-foreground">{t("document.description")}</p>
              </div>
              <div className="flex gap-1.5">
                <SegmentedButton
                  active={documentSide === "front"}
                  onClick={() => setDocumentSide("front")}
                >
                  {t("document.front")}
                </SegmentedButton>
                <SegmentedButton
                  active={documentSide === "back"}
                  onClick={() => setDocumentSide("back")}
                >
                  {t("document.back")}
                </SegmentedButton>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 p-3 pt-0">
              <div className="flex flex-wrap gap-1.5">
                <ToolbarButton icon={<ZoomIn className="h-4 w-4" />} label={t("actions.zoom")} />
                <ToolbarButton icon={<RotateCw className="h-4 w-4" />} label={t("actions.rotate")} />
                <ToolbarButton icon={<Eye className="h-4 w-4" />} label={t("actions.fullscreen")} />
                <ToolbarButton icon={<Download className="h-4 w-4" />} label={t("actions.download")} />
                <Button
                  className={cn(overlayEnabled && "bg-muted")}
                  onClick={() => setOverlayEnabled((current) => !current)}
                  size="sm"
                  variant="outline"
                >
                  <ScanFace className="h-4 w-4" />
                  {t("actions.overlay")}
                </Button>
              </div>
              <DocumentPreview
                caption={
                  documentSide === "front"
                    ? t("document.frontCaption")
                    : t("document.backCaption")
                }
                overlayLabel={
                  overlayEnabled ? t("document.overlayOn") : t("document.overlayOff")
                }
                showOverlay={overlayEnabled}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-3">
              <CardTitle>{t("ocr.title")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("ocr.description")}</p>
            </CardHeader>
            <CardContent className="p-3 pt-0">
              <div className="grid gap-2 md:grid-cols-2">
                {translatedOcrFields.map((field) => (
                  <div
                    className={cn(
                      "rounded-lg border border-border bg-muted/30 p-2.5",
                      field.confidence < 75 && "border-destructive/30 bg-destructive/5",
                      field.confidence >= 75 &&
                        field.confidence < 90 &&
                        "border-warning/30 bg-warning/5",
                    )}
                    key={field.key}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {field.label}
                        </p>
                        <p className="mt-1 truncate text-sm font-medium">{field.value}</p>
                      </div>
                      <Button aria-label={t("actions.edit")} size="icon" variant="ghost">
                        <Edit3 className="h-4 w-4" />
                      </Button>
                    </div>
                    <ConfidencePill label={t("ocr.confidence")} value={field.confidence} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <FaceVerificationCard />
            <LivenessCard />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <DocumentValidationCard />
            <RiskAnalysisCard />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ReviewNotesCard notes={notes} onNotesChange={setNotes} />
            <TimelineCard />
          </div>
        </main>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <UserSummaryCard />
          <VerificationSummaryCard />
          <FlagsCard />
        </aside>
      </div>

      <DecisionDialogs dialog={dialog} onOpenChange={setDialog} />
    </PageContainer>
  );
}

function SegmentedButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      className={cn(active && "bg-muted text-foreground")}
      onClick={onClick}
      size="sm"
      variant="outline"
    >
      {children}
    </Button>
  );
}

function ToolbarButton({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <Button size="sm" variant="outline">
      {icon}
      {label}
    </Button>
  );
}

function DocumentPreview({
  caption,
  overlayLabel,
  showOverlay,
}: {
  caption: string;
  overlayLabel: string;
  showOverlay: boolean;
}) {
  return (
    <div className="relative min-h-[280px] overflow-hidden rounded-xl border border-border bg-[radial-gradient(circle_at_50%_30%,rgba(56,189,248,0.10),transparent_35%),linear-gradient(135deg,#111827,#0f172a)]">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.08)_1px,transparent_1px)] bg-[size:28px_28px]" />
      <div className="absolute left-1/2 top-1/2 w-[72%] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-slate-200 p-4 text-slate-950 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="space-y-1.5">
            <div className="h-2 w-28 rounded-full bg-slate-400" />
            <div className="h-2 w-40 rounded-full bg-slate-300" />
          </div>
          <Fingerprint className="h-8 w-8 text-slate-500" />
        </div>
        <div className="grid grid-cols-[84px_1fr] gap-3">
          <div className="h-24 rounded-xl bg-slate-400" />
          <div className="space-y-2.5">
            <div className="h-3 w-3/4 rounded-full bg-slate-500" />
            <div className="h-3 w-5/6 rounded-full bg-slate-300" />
            <div className="h-3 w-2/3 rounded-full bg-slate-300" />
            <div className="h-3 w-4/5 rounded-full bg-slate-300" />
          </div>
        </div>
        {showOverlay ? (
          <div className="pointer-events-none absolute left-8 top-20 h-20 w-44 rounded-md border border-cyan-500/70 bg-cyan-500/10" />
        ) : null}
      </div>
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-md border border-white/10 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-300">
        <FileText className="h-3.5 w-3.5" />
        {caption}
      </div>
      <div className="absolute bottom-2.5 right-2.5 rounded-md border border-white/10 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-300">
        {overlayLabel}
      </div>
    </div>
  );
}

function ConfidencePill({ label, value }: { label: string; value: number }) {
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <Badge className={toneClass(confidenceTone(value))}>{value}%</Badge>
    </div>
  );
}

function FaceVerificationCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("face.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("face.description")}</p>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <FaceImage label={t("face.selfie")} />
          <div className="rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-center">
            <p className="text-xl font-semibold text-success">96.4%</p>
            <p className="text-[11px] text-muted-foreground">{t("face.similarity")}</p>
          </div>
          <FaceImage label={t("face.portrait")} />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-2.5">
          <span className="text-sm text-muted-foreground">{t("face.matchStatus")}</span>
          <Badge className={toneClass("success")}>{t("status.matched")}</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <QualityMetric label={t("face.blur")} value="4%" tone="success" />
          <QualityMetric label={t("face.brightness")} value="87%" tone="success" />
          <QualityMetric label={t("face.occlusion")} value="2%" tone="success" />
          <QualityMetric label={t("face.headPose")} value="8°" tone="warning" />
        </div>
      </CardContent>
    </Card>
  );
}

function FaceImage({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-2.5 text-center">
      <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-xl bg-slate-800">
        <Camera className="h-8 w-8 text-muted-foreground" />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function QualityMetric({ label, tone, value }: { label: string; tone: Tone; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-sm font-semibold", toneClass(tone).split(" ").at(-1))}>
        {value}
      </p>
    </div>
  );
}

function LivenessCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("liveness.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("liveness.description")}</p>
      </CardHeader>
      <CardContent className="space-y-2 p-3 pt-0">
        <SummaryRow label={t("liveness.result")} value={t("status.success")} tone="success" />
        <SummaryRow label={t("liveness.confidence")} value="97%" tone="success" />
        <SummaryRow label={t("liveness.antiSpoofing")} value="94%" tone="success" />
        <SummaryRow label={t("liveness.status")} value={t("status.suspicious")} tone="warning" />
      </CardContent>
    </Card>
  );
}

function SummaryRow({
  label,
  tone,
  value,
}: {
  label: string;
  tone: Tone;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-2.5 py-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <Badge className={toneClass(tone)}>{value}</Badge>
    </div>
  );
}

function DocumentValidationCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("validation.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("validation.description")}</p>
      </CardHeader>
      <CardContent className="p-3 pt-0">
        <div className="grid gap-1.5">
          {validationItems.map(([key, tone]) => (
            <ValidationItem key={key} label={t(`validation.${key}`)} tone={tone as Tone} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ValidationItem({ label, tone }: { label: string; tone: Tone }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "warning" ? AlertTriangle : XCircle;

  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-2.5 py-1.5">
      <div className="flex items-center gap-2">
        <Icon className={cn("h-4 w-4", toneClass(tone).split(" ").at(-1))} />
        <span className="text-sm">{label}</span>
      </div>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
    </div>
  );
}

function RiskAnalysisCard() {
  const t = useTranslations("users.ekyc");
  const score = 32;

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("risk.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("risk.description")}</p>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <div className="grid grid-cols-[108px_1fr] items-center gap-3">
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-success/30 bg-success/10">
            <Gauge className="absolute h-20 w-20 text-success/20" />
            <div className="text-center">
              <p className="text-2xl font-semibold text-success">{score}</p>
              <p className="text-[11px] text-muted-foreground">{t("risk.score")}</p>
            </div>
          </div>
          <div className="space-y-2">
            <SummaryRow label={t("risk.level")} value={t("status.low")} tone="success" />
            <div>
              <div className="h-2 rounded-full bg-muted">
                <div className="h-2 rounded-full bg-success" style={{ width: `${score}%` }} />
              </div>
            </div>
          </div>
        </div>
        <Separator />
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t("risk.reasons")}</p>
          {[t("risk.reasonLowOcr"), t("risk.reasonMultipleAttempts"), t("risk.reasonManualReview")].map((reason) => (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" key={reason}>
              <AlertTriangle className="h-4 w-4 text-warning" />
              {reason}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ReviewNotesCard({
  notes,
  onNotesChange,
}: {
  notes: string;
  onNotesChange: (value: string) => void;
}) {
  const t = useTranslations("users.ekyc");
  const max = 500;

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("notes.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("notes.description")}</p>
      </CardHeader>
      <CardContent className="space-y-2 p-3 pt-0">
        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-sm text-muted-foreground">
          {t("notes.previousReviewer")}: Mai Tran
        </div>
        <textarea
          className="min-h-32 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          maxLength={max}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder={t("notes.placeholder")}
          value={notes}
        />
        <p className="text-right text-xs text-muted-foreground">
          {t("notes.counter", { count: notes.length, max })}
        </p>
      </CardContent>
    </Card>
  );
}

function TimelineCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("timeline.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("timeline.description")}</p>
      </CardHeader>
      <CardContent className="p-3 pt-0">
        <div className="space-y-3">
          {timelineItems.map(([key, time, actor, tone]) => (
            <div className="relative flex gap-2.5 pl-1" key={`${key}-${time}`}>
              <div className="mt-1 flex flex-col items-center">
                <span className={cn("h-2.5 w-2.5 rounded-full", toneClass(tone as Tone).split(" ")[1])} />
                <span className="mt-1 h-full min-h-6 w-px bg-border" />
              </div>
              <div>
                <p className="text-sm font-medium">{t(`timeline.${key}`)}</p>
                <p className="text-xs text-muted-foreground">
                  {time} · {t(`timeline.${actor}`)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function UserSummaryCard() {
  const t = useTranslations("users.ekyc.sidebar");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("userSummary")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <div className="flex items-center gap-2.5">
          <Avatar>
            <AvatarFallback>{user.avatar}</AvatarFallback>
          </Avatar>
          <div>
            <p className="text-sm font-semibold">{user.name}</p>
            <p className="text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <InfoList
          rows={[
            [t("phone"), user.phone],
            [t("userId"), user.id],
            [t("createdDate"), user.createdDate],
            [t("lastLogin"), user.lastLogin],
            [t("attempts"), user.attempts],
          ]}
        />
      </CardContent>
    </Card>
  );
}

function VerificationSummaryCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("sidebar.verificationSummary")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 p-3 pt-0">
        <SummaryRow label={t("sidebar.overallScore")} value="91%" tone="success" />
        <SummaryRow label={t("sidebar.verificationStatus")} value={t("status.manualReview")} tone="warning" />
        <InfoList
          rows={[
            [t("sidebar.documentType"), user.documentType],
            [t("sidebar.verificationTime"), user.verificationTime],
            [t("sidebar.device"), user.device],
            [t("sidebar.ipAddress"), user.ipAddress],
            [t("sidebar.country"), user.country],
            [t("sidebar.os"), "iOS 18.4"],
            [t("sidebar.browser"), "Safari"],
          ]}
        />
      </CardContent>
    </Card>
  );
}

function FlagsCard() {
  const t = useTranslations("users.ekyc");

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle>{t("sidebar.flags")}</CardTitle>
      </CardHeader>
      <CardContent className="p-3 pt-0">
        <div className="flex flex-wrap gap-1.5">
          {riskFlags.map(([key, tone]) => (
            <Badge className={toneClass(tone as Tone)} key={key}>
              {t(`sidebar.${key}`)}
            </Badge>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <IconMeta icon={<MapPin className="h-4 w-4" />} value="VN-HCM" />
          <IconMeta icon={<Globe className="h-4 w-4" />} value="ASN-7552" />
          <IconMeta icon={<Laptop className="h-4 w-4" />} value="Trusted" />
          <IconMeta icon={<MonitorSmartphone className="h-4 w-4" />} value="Mobile" />
        </div>
      </CardContent>
    </Card>
  );
}

function InfoList({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="space-y-1.5">
      {rows.map(([label, value]) => (
        <div className="flex items-start justify-between gap-2 text-sm" key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="max-w-[58%] text-right font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function IconMeta({ icon, value }: { icon: React.ReactNode; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-muted/20 px-2 py-1.5">
      {icon}
      {value}
    </div>
  );
}

function DecisionDialogs({
  dialog,
  onOpenChange,
}: {
  dialog: DecisionDialog;
  onOpenChange: (dialog: DecisionDialog) => void;
}) {
  const t = useTranslations("users.ekyc");
  const tCommon = useTranslations("common");

  return (
    <>
      <Dialog open={dialog === "approve"} onOpenChange={(open) => onOpenChange(open ? "approve" : null)}>
        <DialogContent>
          <DialogTitle>{t("dialogs.approveTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dialogs.approveDescription")}
          </DialogDescription>
          <textarea
            className="mt-4 min-h-28 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder={t("dialogs.approveComment")}
          />
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button className="bg-success text-white hover:bg-success/90">
              {t("actions.confirmApprove")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reject"} onOpenChange={(open) => onOpenChange(open ? "reject" : null)}>
        <DialogContent>
          <DialogTitle>{t("dialogs.rejectTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dialogs.rejectDescription")}
          </DialogDescription>
          <div className="mt-4 grid gap-2">
            {[t("dialogs.reasonMismatch"), t("dialogs.reasonFraud"), t("dialogs.reasonPoorImage"), t("dialogs.reasonExpired")].map((reason) => (
              <label className="flex items-center gap-2 rounded-md border border-border p-2 text-sm" key={reason}>
                <input className="h-4 w-4 accent-primary" name="reject-reason" type="radio" />
                {reason}
              </label>
            ))}
          </div>
          <textarea
            className="mt-4 min-h-24 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder={t("dialogs.customNote")}
          />
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button variant="destructive">{t("actions.confirmReject")}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reupload"} onOpenChange={(open) => onOpenChange(open ? "reupload" : null)}>
        <DialogContent>
          <DialogTitle>{t("dialogs.reuploadTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dialogs.reuploadDescription")}
          </DialogDescription>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {["frontImage", "backImage", "selfie", "addressProof", "other"].map((key) => (
              <label className="flex items-center gap-2 rounded-md border border-border p-2 text-sm" key={key}>
                <input className="h-4 w-4 accent-primary" type="checkbox" />
                {t(`dialogs.${key}`)}
              </label>
            ))}
          </div>
          <textarea
            className="mt-4 min-h-24 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder={t("dialogs.comment")}
          />
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button>{t("actions.sendRequest")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
