'use strict';

const path = require('path');

const blockchainRoot = path.resolve(__dirname, '..', '..');
const peerRoot = path.join(blockchainRoot, 'network', 'organizations', 'peerOrganizations', 'platform.p2p.local');

module.exports = {
  channelName: process.env.CHANNEL_NAME || 'p2pchannel',
  chaincodeName: process.env.CHAINCODE_NAME || 'p2p-loan',
  loanId: process.env.LOAN_ID || 'LOAN-2026-000001',
  deadlineMs: Number(process.env.GATEWAY_DEADLINE_MS || 15000),
  peerEndpoint: process.env.PEER_ENDPOINT || 'localhost:7051',
  peerHostAlias: 'peer0.platform.p2p.local',
  mspId: 'PlatformOrgMSP',
  tlsCertPath: path.join(peerRoot, 'peers', 'peer0.platform.p2p.local', 'tls', 'ca.crt'),
  certificateDirectory: path.join(peerRoot, 'users', 'User1@platform.p2p.local', 'msp', 'signcerts'),
  keyDirectory: path.join(peerRoot, 'users', 'User1@platform.p2p.local', 'msp', 'keystore'),
};
