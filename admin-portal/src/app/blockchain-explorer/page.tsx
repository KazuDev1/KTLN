import type { Metadata } from "next";
import { BlockchainExplorer } from "@/features/blockchain-explorer/blockchain-explorer";

export const metadata: Metadata = {
  title: "Blockchain Explorer | PERA",
  description: "Tra cứu bằng chứng hồ sơ vay trên Hyperledger Fabric của PERA.",
};

export default function Page() {
  return <BlockchainExplorer />;
}
