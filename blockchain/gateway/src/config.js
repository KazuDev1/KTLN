'use strict';

const path = require('path');

const blockchainRoot = path.resolve(__dirname, '..', '..');
const organization = process.env.FABRIC_GATEWAY_ORG || 'PlatformOrgMSP';
const organizations = {
  PlatformOrgMSP: {
    domain: 'platform.p2p.local',
    mspId: 'PlatformOrgMSP',
    peerEndpoint: process.env.PEER_ENDPOINT || 'localhost:7051',
    peerHostAlias: 'peer0.platform.p2p.local',
  },
  AuditorOrgMSP: {
    domain: 'auditor.p2p.local',
    mspId: 'AuditorOrgMSP',
    peerEndpoint: process.env.PEER_ENDPOINT || 'localhost:8051',
    peerHostAlias: 'peer0.auditor.p2p.local',
  },
};
const selectedOrganization = organizations[organization];
if (!selectedOrganization) {
  throw new Error('FABRIC_GATEWAY_ORG must be PlatformOrgMSP or AuditorOrgMSP');
}
const peerRoot = path.join(blockchainRoot, 'network', 'organizations', 'peerOrganizations', selectedOrganization.domain);

module.exports = {
  channelName: process.env.CHANNEL_NAME || 'p2pchannel',
  chaincodeName: process.env.CHAINCODE_NAME || 'p2p-loan',
  loanId: process.env.LOAN_ID || 'LOAN-2026-000001',
  deadlineMs: Number(process.env.GATEWAY_DEADLINE_MS || 15000),
  ...selectedOrganization,
  tlsCertPath: path.join(peerRoot, 'peers', selectedOrganization.peerHostAlias, 'tls', 'ca.crt'),
  certificateDirectory: path.join(peerRoot, 'users', `User1@${selectedOrganization.domain}`, 'msp', 'signcerts'),
  keyDirectory: path.join(peerRoot, 'users', `User1@${selectedOrganization.domain}`, 'msp', 'keystore'),
};
