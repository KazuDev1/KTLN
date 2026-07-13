import type { BusinessStatus } from "@/config/status";

export type EkycRiskLevel = "high" | "low" | "medium";

export type EkycReviewRow = {
  applicantName: string;
  assignedReviewer: string;
  avatar: string;
  documentType: string;
  faceMatch: number;
  id: string;
  liveness: number;
  ocrScore: number;
  phoneNumber: string;
  reviewStatus: string;
  riskLevel: EkycRiskLevel;
  riskScore: number;
  status: BusinessStatus;
  submittedAt: string;
  userId: string;
};

export const ekycReviewRows: EkycReviewRow[] = [
  {
    applicantName: "Nguyen Van A",
    assignedReviewer: "Mai Tran",
    avatar: "NA",
    documentType: "CCCD",
    faceMatch: 96,
    id: "ekyc-24091",
    liveness: 97,
    ocrScore: 91,
    phoneNumber: "+84 912 345 678",
    reviewStatus: "queue",
    riskLevel: "medium",
    riskScore: 42,
    status: "Manual Review",
    submittedAt: "2026-07-13 09:12",
    userId: "USR-24091",
  },
  {
    applicantName: "Tran Thi B",
    assignedReviewer: "Hoang Le",
    avatar: "TB",
    documentType: "CCCD",
    faceMatch: 88,
    id: "ekyc-24092",
    liveness: 93,
    ocrScore: 87,
    phoneNumber: "+84 903 112 245",
    reviewStatus: "unassigned",
    riskLevel: "high",
    riskScore: 78,
    status: "Pending",
    submittedAt: "2026-07-13 08:44",
    userId: "USR-24092",
  },
  {
    applicantName: "Le Van C",
    assignedReviewer: "Linh Pham",
    avatar: "LC",
    documentType: "Passport",
    faceMatch: 98,
    id: "ekyc-24093",
    liveness: 99,
    ocrScore: 96,
    phoneNumber: "+84 938 777 120",
    reviewStatus: "completed",
    riskLevel: "low",
    riskScore: 18,
    status: "Approved",
    submittedAt: "2026-07-13 07:35",
    userId: "USR-24093",
  },
  {
    applicantName: "Pham Minh D",
    assignedReviewer: "Mai Tran",
    avatar: "PD",
    documentType: "CCCD",
    faceMatch: 71,
    id: "ekyc-24094",
    liveness: 83,
    ocrScore: 74,
    phoneNumber: "+84 905 774 881",
    reviewStatus: "escalated",
    riskLevel: "high",
    riskScore: 86,
    status: "Rejected",
    submittedAt: "2026-07-12 17:29",
    userId: "USR-24094",
  },
  {
    applicantName: "Do Thi E",
    assignedReviewer: "Unassigned",
    avatar: "DE",
    documentType: "CCCD",
    faceMatch: 89,
    id: "ekyc-24095",
    liveness: 91,
    ocrScore: 69,
    phoneNumber: "+84 986 210 449",
    reviewStatus: "reupload",
    riskLevel: "medium",
    riskScore: 55,
    status: "Re-upload Requested",
    submittedAt: "2026-07-12 15:06",
    userId: "USR-24095",
  },
  {
    applicantName: "Bui Quang F",
    assignedReviewer: "Ngoc Vo",
    avatar: "BF",
    documentType: "Passport",
    faceMatch: 94,
    id: "ekyc-24096",
    liveness: 96,
    ocrScore: 92,
    phoneNumber: "+84 919 004 221",
    reviewStatus: "completed",
    riskLevel: "low",
    riskScore: 24,
    status: "Approved",
    submittedAt: "2026-07-13 10:18",
    userId: "USR-24096",
  },
];
