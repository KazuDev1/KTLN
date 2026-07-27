'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');
const config = require('./config');

function firstFile(directory) {
  const names = fs.readdirSync(directory).filter((name) => fs.statSync(path.join(directory, name)).isFile());
  if (names.length !== 1) throw new Error(`Expected exactly one private key in ${directory}, found ${names.length}`);
  return path.join(directory, names[0]);
}

async function getContract() {
  const tlsRootCert = fs.readFileSync(config.tlsCertPath);
  const client = new grpc.Client(config.peerEndpoint, grpc.credentials.createSsl(tlsRootCert), { 'grpc.ssl_target_name_override': config.peerHostAlias });
  const credentials = fs.readFileSync(firstFile(config.certificateDirectory));
  const privateKey = crypto.createPrivateKey(fs.readFileSync(firstFile(config.keyDirectory)));
  const gateway = connect({
    client,
    identity: { mspId: config.mspId, credentials },
    signer: signers.newPrivateKeySigner(privateKey),
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + config.deadlineMs }),
    endorseOptions: () => ({ deadline: Date.now() + config.deadlineMs }),
    submitOptions: () => ({ deadline: Date.now() + config.deadlineMs }),
    commitStatusOptions: () => ({ deadline: Date.now() + config.deadlineMs }),
  });
  return { client, gateway, contract: gateway.getNetwork(config.channelName).getContract(config.chaincodeName) };
}

async function close(connection) {
  connection.gateway.close();
  connection.client.close();
}

module.exports = { getContract, close };
