import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock3,
  FileText,
  ShieldAlert,
  XCircle,
} from "lucide-react";

export type BusinessStatus =
  | "Approved"
  | "Blocked"
  | "Cancelled"
  | "Completed"
  | "Draft"
  | "Failed"
  | "Manual Review"
  | "Overdue"
  | "Pending"
  | "Rejected"
  | "Re-upload Requested"
  | "Success"
  | "Suspicious"
  | "Under Review";

export const statusConfig: Record<
  BusinessStatus,
  {
    className: string;
    icon: typeof Clock3;
    label: BusinessStatus;
  }
> = {
  Approved: {
    className: "border-success/30 bg-success/10 text-success",
    icon: CheckCircle2,
    label: "Approved",
  },
  Blocked: {
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: Ban,
    label: "Blocked",
  },
  Cancelled: {
    className: "border-muted bg-muted text-muted-foreground",
    icon: XCircle,
    label: "Cancelled",
  },
  Completed: {
    className: "border-success/30 bg-success/10 text-success",
    icon: CheckCircle2,
    label: "Completed",
  },
  Draft: {
    className: "border-border bg-card text-muted-foreground",
    icon: FileText,
    label: "Draft",
  },
  Failed: {
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: XCircle,
    label: "Failed",
  },
  "Manual Review": {
    className: "border-warning/30 bg-warning/10 text-warning",
    icon: ShieldAlert,
    label: "Manual Review",
  },
  Overdue: {
    className: "border-warning/30 bg-warning/10 text-warning",
    icon: AlertTriangle,
    label: "Overdue",
  },
  Pending: {
    className: "border-info/30 bg-info/10 text-info",
    icon: Clock3,
    label: "Pending",
  },
  Rejected: {
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: XCircle,
    label: "Rejected",
  },
  "Re-upload Requested": {
    className: "border-info/30 bg-info/10 text-info",
    icon: FileText,
    label: "Re-upload Requested",
  },
  Suspicious: {
    className: "border-warning/30 bg-warning/10 text-warning",
    icon: ShieldAlert,
    label: "Suspicious",
  },
  Success: {
    className: "border-success/30 bg-success/10 text-success",
    icon: CheckCircle2,
    label: "Success",
  },
  "Under Review": {
    className: "border-info/30 bg-info/10 text-info",
    icon: ShieldAlert,
    label: "Under Review",
  },
};
