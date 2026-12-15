import { BlockchainEvidenceIntegrityError } from '@modules/blockchain/blockchain.service';

export function blockchainFailureCode(error: unknown): string {
  if (error instanceof BlockchainEvidenceIntegrityError) {
    return 'BLOCKCHAIN_EVIDENCE_INTEGRITY_CONFLICT';
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return 'BLOCKCHAIN_GATEWAY_TIMEOUT';
  }
  const message = error instanceof Error ? error.message : '';
  const gatewayStatus = message.match(/^BLOCKCHAIN_GATEWAY_(\d{3})(?::|$)/);
  if (gatewayStatus) return `BLOCKCHAIN_GATEWAY_${gatewayStatus[1]}`;
  if (message === 'BLOCKCHAIN_EVIDENCE_NOT_FOUND_AFTER_COMMIT') {
    return message;
  }
  return 'BLOCKCHAIN_WRITE_FAILED';
}
