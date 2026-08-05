FROM hyperledger/fabric-nodeenv:2.5
WORKDIR /usr/src/app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY index.js ./
COPY lib ./lib
CMD ["sh", "-c", "/usr/src/app/node_modules/.bin/fabric-chaincode-node server --chaincode-address=0.0.0.0:9999 --chaincode-id=${CHAINCODE_ID}"]
