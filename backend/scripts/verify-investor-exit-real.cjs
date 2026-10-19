// Dedicated localhost verification. No reset, deletion, token or OTP logging.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const e = require('dotenv').parse(fs.readFileSync('.env'));
const { generateTotp } = require('../dist/src/common/utils/totp.js');
const { EkycProfileSchema } = require('../dist/src/modules/ekyc/schemas/ekyc-profile.schema.js');
const base = 'http://127.0.0.1:3000/api/v1';
const reportPath = path.resolve('../investor-exit-real-verify.json');
const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath)) : {};
const persist = () => fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
async function api(p, token, body) {
  const r = await fetch(base+p, {method:body ? 'POST':'GET', headers:{'content-type':'application/json', ...(token ? {authorization:'Bearer '+token}:{})}, ...(body ? {body:JSON.stringify(body)}:{}), signal:AbortSignal.timeout(30000)});
  const j = await r.json();
  if (!r.ok) throw new Error(p+' HTTP '+r.status+' '+JSON.stringify(j));
  return j.data ?? j;
}
async function provider(p, body) {
  const r = await fetch(e.FINERACT_BASE_URL+p,{method:body?'POST':'GET',headers:{'content-type':'application/json', Authorization:'Basic '+Buffer.from(e.FINERACT_USERNAME+':'+e.FINERACT_PASSWORD).toString('base64'),'Fineract-Platform-TenantId':e.FINERACT_TENANT_ID},...(body ? {body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  const j=await r.json();if(!r.ok)throw new Error('Fineract '+p+' '+r.status+' '+JSON.stringify(j));return j;
}
async function login(user, password) {return (await api('/auth/login',null,{phoneNumber:user.phoneNumber,password})).accessToken;}
async function security(token) {return api('/auth/smart-otp/activate',token,{});}
const credentials = (s) => ({transactionPin:'123456',smartOtp:generateTotp(s.secret,s)});
async function balance(id) {const a=await provider('/savingsaccounts/'+id); return Number(a.summary.availableBalance ?? a.summary.accountBalance);}
async function persistenceChecks(source) {
  const load=p=>require('../dist/src/'+p+'.js');
  const name=e.MONGODB_DB_NAME+'_exit_verify_'+Date.now();
  const c=await mongoose.createConnection(e.MONGODB_URI,{dbName:name,autoIndex:false,serverSelectionTimeoutMS:5000}).asPromise();
  const model=(n,p,s)=>c.model(n,load(p)[s]);
  const investments=model('Investment','modules/investment/schemas/investment.schema','InvestmentSchema');
  const requests=model('InvestorExitRequest','modules/investment/schemas/investor-exit-request.schema','InvestorExitRequestSchema');
  const transfers=model('InvestmentTransfer','modules/investment/schemas/investment-transfer.schema','InvestmentTransferSchema');
  const loans=model('Loan','modules/loan/schemas/loan.schema','LoanSchema');
  const users=model('User','modules/users/schemas/user.schema','UserSchema');
  const payments=model('Payment','modules/payment/schemas/payment.schema','PaymentSchema');
  const movements=model('FinancialMovement','modules/financial-movement/schemas/financial-movement.schema','FinancialMovementSchema');
  const configs=model('AutoInvestConfig','modules/auto-invest/schemas/auto-invest-config.schema','AutoInvestConfigSchema');
  try {
    for(const m of Object.values(c.models))await m.createIndexes();
    const loanTemplate=await source.collection('loans').findOne({purpose:'DEMO-NORMAL'});
    const investmentTemplate=await source.collection('investments').findOne({id:'investment_demo_loan_26ypswqrwk3z1s0b51jf5qwhbh'});
    const buyerTemplate=await source.collection('users').findOne({email:'exit.verify.20261003@p2p.local'});
    const money=n=>mongoose.Types.Decimal128.fromString(String(n));
    const consent=()=>({acceptedAt:new Date(),termsVersion:'INVESTOR_TRANSFER_MVP_V1',termsHash:'verify',securityMethod:'TRANSACTION_PIN_AND_SMART_OTP',verificationReference:'local-fixture',accruedInterestWaiverAccepted:true});
    const results={database:name,evidence:'REAL_MONGO_PROVIDER_ADAPTER'};
    for(const scenario of ['historical','overdue','lost-response','two-buyers','cancel-race','multi-compensation']) {
      const id='verify_'+scenario, A=id+'_A', B=id+'_B', C=id+'_C';
      const loan={...loanTemplate,id,_id:new mongoose.Types.ObjectId(),borrowerId:id+'_borrower',referenceCode:id,fineractLoanId:id,status:'ACTIVE',repaymentStatus:'CURRENT',overdueType:null,overdueDays:0,defaultedAt:null,outstandingPrincipal:money(22000000),amount:money(40000000),fundedAmount:money(40000000),financialOperationKey:null,financialOperationStartedAt:null};
      const inv={...investmentTemplate,_id:new mongoose.Types.ObjectId(),id:A,referenceCode:A,loanId:id,investorId:A,borrowerId:loan.borrowerId,sourceSavingsAccountId:A,status:'ACTIVE',amount:money(40000000),principalReturned:money(18000000),transferredPrincipal:money(0),refundedAmount:money(0),interestReceived:money(0),totalReceived:money(18000000),openExitRequestId:null,transferOriginId:null,fundingIdempotencyKey:A};
      if(scenario==='multi-compensation') {
        loan.amount=money(10000000);loan.fundedAmount=money(10000000);loan.outstandingPrincipal=money(10000000);
        inv.amount=money(6000000);inv.principalReturned=money(0);inv.totalReceived=money(0);
      }
      await loans.collection.insertOne(loan);await investments.collection.insertOne(inv);
      if(scenario==='multi-compensation')await investments.collection.insertOne({...inv,_id:new mongoose.Types.ObjectId(),id:C,referenceCode:C,investorId:C,sourceSavingsAccountId:C,amount:money(4000000),fundingIdempotencyKey:C});
      for(const uid of [B,C])await users.collection.insertOne({...buyerTemplate,_id:new mongoose.Types.ObjectId(),id:uid,keycloakUserId:uid,email:uid+'@fixture.local',phoneNumber:uid,ekycStatus:'APPROVED',status:'ACTIVE'});
      const balances={[A]:0,[B]:30000000,[C]:30000000,custody:0};const evidence=[];
      let failPayout=scenario==='overdue',loseDebit=scenario==='lost-response';
      const fineract={getSettlementSavingsAccountId:()=> 'custody',getSavingsAccount:async account=>({id:account,clientId:account,currencyCode:'VND',active:true,availableBalance:balances[account]}),findSavingsTransfer:async input=>evidence.find(x=>x.externalReference===input.externalReference)??null,transferSavingsFunds:async input=>{
        if(input.toSavingsAccountId===A&&failPayout){failPayout=false;throw new Error('controlled payout interruption');}
        assert(balances[input.fromSavingsAccountId]>=input.amount);balances[input.fromSavingsAccountId]-=input.amount;balances[input.toSavingsAccountId]+=input.amount;
        const tx={...input,transactionId:'fixture-'+evidence.length};evidence.push(tx);
        if(input.fromSavingsAccountId===B&&loseDebit){loseDebit=false;throw new Error('controlled lost debit response');}return tx;
      }};
      const banking={getDefaultBankAccount:async account=>({id:account,status:'ACTIVE'}),listAccounts:async account=>({accounts:[{id:account,status:'ACTIVE'}]})};
      const financial=new (load('modules/financial-movement/financial-movement.service').FinancialMovementService)(movements,fineract);
      const exits=new (load('modules/investment/investor-exit.service').InvestorExitService)(investments,requests,transfers,loans,users,payments,movements,banking,fineract,financial,configs);
      const allocator=new (load('modules/payment/investor-repayment-allocation.service').InvestorRepaymentAllocationService)(payments,investments,loans,banking,fineract,financial,new (load('infrastructure/database/transaction/transaction-manager.service').TransactionManagerService)(c),configs);
      if(scenario==='historical') {
        balances.custody=500000;
        const p=await payments.create({userId:loan.borrowerId,loanId:id,type:'REPAYMENT',status:'COMPLETED',amount:money(500000),principalAmount:money(0),interestAmount:money(500000),allocationStatus:'FAILED',fineractRepaymentTransactionId:id,idempotencyKey:id,clientIdempotencyKey:id});
        await assert.rejects(exits.preview(A,A),x=>x.code==='INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT');
        await allocator.allocateForRepayment(p);
        assert.equal((await payments.findOne({id:p.id})).allocationStatus,'COMPLETED');
        assert.equal(balances[A],500000);await exits.preview(A,A);
        results[scenario]={status:'PASS',sellerHistoricalPayout:balances[A],snapshot:(await payments.findOne({id:p.id})).settlementAllocations};continue;
      }
      const request=await exits.createRequest(A,A,consent());
      if(scenario==='multi-compensation') {
        await exits.accept(B,request.id,consent());const sellerBefore=balances[A];
        balances.custody=10300000;
        const p=await payments.create({userId:loan.borrowerId,loanId:id,type:'REPAYMENT',status:'COMPLETED',amount:money(10300000),principalAmount:money(10000000),interestAmount:money(0),feeAmount:money(0),penaltyAmount:money(0),earlySettlementFeeAmount:money(300000),repaymentMode:'FULL_PAYOFF',payoffQuoteId:id,payoffSnapshot:{earlySettlementFee:300000,investorEarlySettlementPool:300000,platformEarlySettlementShare:0},allocationStatus:'PENDING',fineractRepaymentTransactionId:id,idempotencyKey:id,clientIdempotencyKey:id});
        await allocator.allocateForRepayment(p);await allocator.allocateForRepayment(await payments.findOne({id:p.id}));
        const returns=await payments.find({loanId:id,type:'INVESTOR_RETURN'}).lean();
        assert.equal(Number(returns.find(x=>x.userId===B).earlySettlementFeeAmount.toString()),180000);assert.equal(Number(returns.find(x=>x.userId===C).earlySettlementFeeAmount.toString()),120000);assert.equal(balances[A],sellerBefore);assert.equal(balances.custody,0);assert.equal(returns.length,2);
        results[scenario]={status:'PASS',buyerShare:0.6,otherInvestorShare:0.4,fee:300000,buyerCompensation:180000,otherCompensation:120000,sellerCompensation:0,custody:0};
      } else if(scenario==='two-buyers') {
        const race=await Promise.allSettled([exits.accept(B,request.id,consent()),exits.accept(C,request.id,consent())]);
        assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
        assert.equal(await investments.countDocuments({transferOriginId:request.id}),1);
        assert.equal(evidence.length,2);results[scenario]={status:'PASS',winnerCount:1,providerMovements:2,loser:race.find(x=>x.status==='rejected').reason.code};
      } else if(scenario==='cancel-race') {
        const race=await Promise.allSettled([exits.cancelRequest(A,request.id),exits.accept(B,request.id,consent())]);
        const final=await requests.findOne({id:request.id});
        assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
        assert(['COMPLETED','CANCELLED'].includes(final.status));
        if(final.status==='CANCELLED')assert.equal(evidence.length,0);
        results[scenario]={status:'PASS',finalStatus:final.status,providerMovements:evidence.length};
      } else {
        await assert.rejects(exits.accept(B,request.id,consent()));
        // Dedicated fixture only: simulate restart after the persisted lease expires.
        await loans.updateOne({id},{$set:{status:'OVERDUE',repaymentStatus:'OVERDUE',overdueDays:1,repaymentOperationAt:new Date(Date.now()-600000)}});
        await exits.accept(B,request.id,consent());
        await exits.accept(B,request.id,consent());
        assert.equal(balances[B],8000000);assert.equal(balances[A],22000000);assert.equal(balances.custody,0);assert.equal(evidence.length,2);
        results[scenario]={status:'PASS',buyerDebitCount:1,sellerPayoutCount:1,custody:0,loanStatus:'OVERDUE'};
      }
    }
    report.persistence=results;persist();console.log('Persistence',JSON.stringify(results));
  } finally {await c.close();}
}
function realAllocator(c) {
  Object.assign(process.env,e);
  const load=p=>require('../dist/src/'+p+'.js');
  const model=(name,p,schema)=>c.models[name]??c.model(name,load(p)[schema]);
  const config=new (require('@nestjs/config').ConfigService)({integrations:{fineractProvider:'fineract',fineractAuthMode:'basic',fineractSettlementSavingsAccountId:e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID,fineractPlatformRevenueSavingsAccountId:e.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID}});
  const users=model('User','modules/users/schemas/user.schema','UserSchema');
  const mappings=model('FineractClientMapping','modules/fineract/schemas/fineract-client.schema','FineractClientMappingSchema');
  const savings=model('FineractSavingsAccountMapping','modules/banking/schemas/fineract-savings-account-mapping.schema','FineractSavingsAccountMappingSchema');
  const fineract=new (load('modules/fineract/fineract.service').FineractService)(new (load('integrations/http-adapters.service').FineractHttpClient)(config),mappings,users,config);
  const banking=new (load('modules/banking/banking.service').BankingService)(fineract,savings,config,users);
  const payments=model('Payment','modules/payment/schemas/payment.schema','PaymentSchema');
  const investments=model('Investment','modules/investment/schemas/investment.schema','InvestmentSchema');
  const loans=model('Loan','modules/loan/schemas/loan.schema','LoanSchema');
  const movements=model('FinancialMovement','modules/financial-movement/schemas/financial-movement.schema','FinancialMovementSchema');
  const configs=model('AutoInvestConfig','modules/auto-invest/schemas/auto-invest-config.schema','AutoInvestConfigSchema');
  const financial=new (load('modules/financial-movement/financial-movement.service').FinancialMovementService)(movements,fineract);
  return new (load('modules/payment/investor-repayment-allocation.service').InvestorRepaymentAllocationService)(payments,investments,loans,banking,fineract,financial,new (load('infrastructure/database/transaction/transaction-manager.service').TransactionManagerService)(c),configs);
}
async function finalGap(c,seller,buyer,st,bt) {
  const db=c.db, n=x=>Number(x?.toString()??0), money=x=>mongoose.Types.Decimal128.fromString(String(x));
  const g=report.finalGap??={fixtures:{},apiChecks:[]};persist();
  const borrower=await db.collection('users').findOne({id:'usr_01m1v61gvt6bgy54a50n3hx7z4'});
  const rt=await login(borrower,e.SEED_BORROWER_PASSWORD||'TestClient123@');
  const ba=await db.collection('savings_accounts').findOne({userId:buyer.id,isDefault:true});
  const sa=await db.collection('savings_accounts').findOne({userId:seller.id,isDefault:true});
  const custody=e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID;
  const template=await db.collection('loans').findOne({purpose:'DEMO-NORMAL'});
  const it=await db.collection('investments').findOne({id:'investment_demo_loan_26ypswqrwk3z1s0b51jf5qwhbh'});
  const sample=await provider('/loans/'+template.fineractLoanId);
  const product=await provider('/loanproducts/'+sample.loanProductId);
  const date='2026-10-04';
  const usedSteps=new Map();
  async function fresh(token) {
    const s=await security(token),period=(s.period??30)*1000;
    let step=Math.floor(Date.now()/period);
    if(usedSteps.has(token)&&step<=usedSteps.get(token)) {
      const wait=(usedSteps.get(token)+1)*period-Date.now()+150;
      console.log('Waiting for next Smart OTP time step');await new Promise(resolve=>setTimeout(resolve,wait));step=Math.floor(Date.now()/period);
    }
    usedSteps.set(token,step);return {...credentials(s),acceptTerms:true};
  }
  const ids=require('../dist/src/common/utils/id-generator.js');
  async function fixture(label,amount) {
    if(g.fixtures[label])return g.fixtures[label];
    const id=ids.generateCanonicalId('loan'), investmentId=ids.generateCanonicalId('inv');
    g.fixtures[label]={id,investmentId,amount,stage:'CREATING'};persist();
    const create=await provider('/loans',{clientId:sample.clientId,productId:sample.loanProductId,principal:amount,loanType:'individual',loanTermFrequency:12,loanTermFrequencyType:2,numberOfRepayments:12,repaymentEvery:1,repaymentFrequencyType:2,interestRatePerPeriod:product.interestRatePerPeriod,interestRateFrequencyType:product.interestRateFrequencyType.id,amortizationType:product.amortizationType.id,interestType:product.interestType.id,interestCalculationPeriodType:product.interestCalculationPeriodType.id,transactionProcessingStrategyCode:product.transactionProcessingStrategyCode,expectedDisbursementDate:date,submittedOnDate:date,externalId:'exit-final-gap-'+id,dateFormat:'yyyy-MM-dd',locale:'en'});
    const coreId=String(create.loanId??create.resourceId);g.fixtures[label].coreId=coreId;persist();
    await provider('/loans/'+coreId+'?command=approve',{approvedOnDate:date,dateFormat:'yyyy-MM-dd',locale:'en',approvedLoanAmount:amount});
    await provider('/loans/'+coreId+'?command=disburse',{actualDisbursementDate:date,dateFormat:'yyyy-MM-dd',locale:'en',transactionAmount:amount,externalId:'exit-final-gap-disburse-'+id});
    const policy=require('../dist/src/modules/loan/early-settlement.policy.js').DEFAULT_EARLY_SETTLEMENT_POLICY;
    const loan={...template,_id:new mongoose.Types.ObjectId(),id,referenceCode:'GAP-'+label+'-'+id,purpose:'EXIT-FINAL-GAP-'+label,demoCase:'EXIT-FINAL-GAP',fineractLoanId:coreId,status:'ACTIVE',repaymentStatus:'CURRENT',overdueType:null,overdueDays:0,defaultedAt:null,amount:money(amount),fundedAmount:money(amount),outstandingPrincipal:money(amount),actualDisbursementDate:new Date(date),expectedDisbursementDate:new Date(date),earlySettlementPolicySnapshot:{...policy,snapshotAt:new Date(date).toISOString()},repaymentOperationKey:null,repaymentOperationAt:null,createdAt:new Date(),updatedAt:new Date()};
    delete loan.applicationFingerprint;delete loan.defaultDebtSnapshot;
    await db.collection('loans').insertOne(loan);
    const inv={...it,_id:new mongoose.Types.ObjectId(),id:investmentId,referenceCode:'GAP-'+investmentId,loanId:id,borrowerId:borrower.id,investorId:seller.id,status:'ACTIVE',amount:money(amount),principalReturned:money(0),interestReceived:money(0),totalReceived:money(0),transferredPrincipal:money(0),refundedAmount:money(0),openExitRequestId:null,transferOriginId:null,transferFromInvestmentId:null,ownershipEffectiveAt:null,fundingIdempotencyKey:'EXIT_FINAL_FIXTURE:'+investmentId,createdAt:new Date(),updatedAt:new Date()};
    await db.collection('investments').insertOne(inv);
    g.fixtures[label].stage='READY';g.fixtures[label].primaryEvidence='LOCAL_MONGO_FIXTURE_WITH_REAL_FINERACT_LOAN';persist();return g.fixtures[label];
  }
  async function listing(f) {
    if(f.exitId)return f.exitId;
    const r=await api('/investor/investments/'+f.investmentId+'/exit-requests',st,{...await fresh(st),acceptAccruedInterestWaiver:true});
    f.exitId=r.id??r.exitRequestId;assert(f.exitId);persist();return f.exitId;
  }
  async function accept(f,token=bt) {return api('/investor/investment-exits/'+f.exitId+'/accept',token,{...credentials(await security(token)),acceptTerms:true});}
  async function rejected(label,p,token,body,allowed) {
    if(g.apiChecks.some(x=>x.scenario===label&&x.status==='PASS'))return;
    const r=await fetch(base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+token},...(body?{body:JSON.stringify(body)}:{})});const j=await r.json();
    assert(!r.ok,label+' unexpectedly accepted');const code=j.error?.code??j.code??j.errorCode;
    if(allowed)assert(allowed.includes(code)||allowed.includes(r.status),label+' wrong rejection '+JSON.stringify(j));
    g.apiChecks.push({scenario:label,httpStatus:r.status,code,response:j,status:'PASS'});persist();console.log('Reject',label,r.status,code);
  }
  if(!g.concurrency) {
    const a=await fixture('A',22000000),b=await fixture('B',22000000);await listing(a);await listing(b);
    const current=await balance(ba.fineractSavingsAccountId);assert(current<=30000000);
    if(current<30000000)await provider('/savingsaccounts/'+ba.fineractSavingsAccountId+'/transactions?command=deposit',{dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1,transactionDate:date,transactionAmount:30000000-current});
    const before={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};
    const capacityBefore=await api('/borrower/loans/eligibility',rt);
    const loanBefore=await Promise.all([a,b].map(f=>provider('/loans/'+f.coreId+'?associations=repaymentSchedule,transactions')));
    const s=await security(bt),period=(s.period??30)*1000;
    const totp=require('../dist/src/common/utils/totp.js');
    const first=api('/investor/investment-exits/'+a.exitId+'/accept',bt,{...credentials(s),acceptTerms:true});
    await new Promise(resolve=>setTimeout(resolve,100));
    const second=api('/investor/investment-exits/'+b.exitId+'/accept',bt,{transactionPin:'123456',smartOtp:totp.generateTotpAt(s.secret,Date.now()+period,s),acceptTerms:true});
    usedSteps.set(bt,Math.floor(Date.now()/period)+1);
    const results=await Promise.allSettled([first,second]);
    const after={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};
    const transfers=await db.collection('investment_transfers').find({exitRequestId:{$in:[a.exitId,b.exitId]}}).toArray();
    const movements=await db.collection('financial_movements').find({idempotencyKey:{$regex:'^INVESTMENT_TRANSFER:('+a.exitId+'|'+b.exitId+'):'}}).toArray();
    g.concurrency={before,after,results:results.map(r=>({status:r.status,error:r.reason?.message})),transfers:transfers.map(t=>({id:t.id,exitId:t.exitRequestId,status:t.status,failureCode:t.failureCode})),movements:movements.map(m=>({id:m.id,key:m.idempotencyKey,status:m.status,providerId:m.providerTransactionId,errorCode:m.errorCode})),evidence:'ACTUAL_API_MONGO_FINERACT'};persist();
    g.capacity={before:capacityBefore,after:await api('/borrower/loans/eligibility',rt)};persist();assert.deepEqual(g.capacity.after,g.capacity.before);g.capacity.status='PASS';
    for(let i=0;i<2;i++){const now=await provider('/loans/'+[a,b][i].coreId+'?associations=repaymentSchedule,transactions');assert.deepEqual(now.summary,loanBefore[i].summary);assert.deepEqual(now.transactions,loanBefore[i].transactions);assert.deepEqual(now.repaymentSchedule,loanBefore[i].repaymentSchedule);}
    assert.equal(after.buyer,8000000);assert.equal(after.seller-before.seller,22000000);assert.equal(after.custody,before.custody);assert.equal(transfers.filter(t=>t.status==='COMPLETED').length,1);
    const loser=[a,b].find(f=>!transfers.some(t=>t.exitRequestId===f.exitId&&t.status==='COMPLETED'));assert.equal(await db.collection('investments').countDocuments({transferOriginId:loser.exitId}),0);assert.equal((await db.collection('investments').findOne({id:loser.investmentId})).status,'ACTIVE');
    g.concurrency.status='PASS';g.concurrency.loanFinancialDelta=0;persist();console.log('Concurrent purchases',JSON.stringify(g.concurrency));
  }
  const a=g.fixtures.A,b=g.fixtures.B;
  const winner=[a,b].find(f=>g.concurrency.transfers.some(t=>t.exitId===f.exitId&&t.status==='COMPLETED'));
  if(g.compensation && !g.compensation.status) {
    const allocator=realAllocator(c);
    const p=await c.models.Payment.findOne({loanId:winner.id,type:'REPAYMENT',repaymentMode:'FULL_PAYOFF',status:'COMPLETED'});
    assert(p);assert.equal(n(p.earlySettlementFeeAmount),1100000);
    const proto=require('../dist/src/modules/loan/loan.service.js').LoanService.prototype;
    const recovery=Object.assign(Object.create(proto),{payments:c.models.Payment,fineract:allocator.fineract});
    await recovery.recoverRepaymentBreakdown(p,winner.coreId);
    const reloaded=await c.models.Payment.findOne({id:p.id});await allocator.allocateForRepayment(reloaded);
    const payouts=await db.collection('payments').find({loanId:winner.id,type:'INVESTOR_RETURN'}).toArray();
    assert.equal(payouts.filter(p=>p.userId===buyer.id).reduce((s,p)=>s+n(p.earlySettlementFeeAmount),0),1100000);assert(payouts.every(p=>p.status==='COMPLETED'&&p.userId===buyer.id));
    g.compensation.payouts=payouts.map(p=>({id:p.id,investorId:p.userId,status:p.status,principal:n(p.principalAmount),interest:n(p.interestAmount),compensation:n(p.earlySettlementFeeAmount)}));
    g.compensation.after={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};
    assert.equal(g.compensation.after.seller,g.compensation.before.seller);assert.equal(g.compensation.after.custody,g.compensation.before.custody);g.compensation.status='PASS';g.compensation.recoveryEvidence='REAL_SERVICE_MONGO_FINERACT';persist();console.log('Compensation recovery PASS');
  }
  if(!g.compensation) {
    const q=await api('/borrower/loans/'+winner.id+'/payoff-quote',rt);
    const before={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};
    g.compensation={loanId:winner.id,policySource:q.policySource,rate:q.earlySettlementRate,fee:q.earlySettlementFee,before,quote:Object.fromEntries(Object.entries(q).filter(([k,v])=>k!=='quoteToken'&&(typeof v==='number'||typeof v==='string')))};persist();
    assert.equal(q.earlySettlementFee,1100000);
    await api('/borrower/loans/'+winner.id+'/payoff',rt,{quoteToken:q.quoteToken,idempotencyKey:'EXIT_FINAL_GAP_PAYOFF:'+winner.id,...credentials(await security(rt))});
    const payouts=await db.collection('payments').find({loanId:winner.id,type:'INVESTOR_RETURN'}).toArray();
    g.compensation.payouts=payouts.map(p=>({id:p.id,investorId:p.userId,status:p.status,principal:n(p.principalAmount),interest:n(p.interestAmount),compensation:n(p.earlySettlementFeeAmount)}));
    g.compensation.after={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};persist();
    assert.equal(payouts.filter(p=>p.userId===buyer.id).reduce((s,p)=>s+n(p.earlySettlementFeeAmount),0),1100000);assert(payouts.every(p=>p.status==='COMPLETED'&&p.userId===buyer.id));assert.equal(g.compensation.after.seller,before.seller);assert.equal(g.compensation.after.custody,before.custody);g.compensation.status='PASS';persist();console.log('Compensation',JSON.stringify(g.compensation));
  }
  if(!g.failedPurchaseResolved) {
    const loser=[a,b].find(f=>f.id!==winner.id);
    // Withdrawal is a separate local test-account funding operation, not a transfer refund.
    const current=await balance(ba.fineractSavingsAccountId);
    if(current>=22000000){const withdrawal=await provider('/savingsaccounts/'+ba.fineractSavingsAccountId+'/transactions?command=withdrawal',{dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1,transactionDate:date,transactionAmount:current-8000000});g.testAccountWithdrawal={amount:current-8000000,providerId:withdrawal.resourceId,before:current,after:await balance(ba.fineractSavingsAccountId)};persist();}
    const s=await fresh(bt);await rejected('Insufficient balance recovery','/investor/investment-exits/'+loser.exitId+'/accept',bt,s,['INSUFFICIENT_FUNDS','INSUFFICIENT_BALANCE']);
    const t=await db.collection('investment_transfers').findOne({exitRequestId:loser.exitId});assert.equal(t.status,'FAILED');assert.equal(await db.collection('investments').countDocuments({transferOriginId:loser.exitId}),0);g.failedPurchaseResolved={status:'PASS',transferStatus:t.status};persist();
  }
  if(!g.apiChecks.some(x=>x.scenario==='Insufficient balance'&&x.status==='PASS')) {
    const loser=[a,b].find(f=>f.id!==winner.id);
    const created=await api('/investor/investments/'+loser.investmentId+'/exit-requests',st,{...await fresh(st),acceptAccruedInterestWaiver:true});const id=created.id??created.exitRequestId;
    const before={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody)};
    await rejected('Insufficient balance','/investor/investment-exits/'+id+'/accept',bt,await fresh(bt),['INSUFFICIENT_BALANCE','INSUFFICIENT_FUNDS']);
    assert.equal(await balance(ba.fineractSavingsAccountId),before.buyer);assert.equal(await balance(sa.fineractSavingsAccountId),before.seller);assert.equal(await balance(custody),before.custody);assert.equal(await db.collection('investments').countDocuments({transferOriginId:id}),0);
    await api('/investor/investment-exits/'+id+'/cancel',st,{});g.normalInsufficient={status:'PASS',noDebit:true,noPayout:true,noCustodyDelta:true,noOwnershipChange:true};persist();
  }
  if(g.apiStatus==='PASS')return;
  const f=await fixture('ERRORS',10000000);await listing(f);
  const before=await balance(ba.fineractSavingsAccountId);
  const auth=fresh;
  await rejected('Seller=Buyer','/investor/investment-exits/'+f.exitId+'/accept',st,await auth(st),['INVESTMENT_TRANSFER_NOT_ELIGIBLE']);
  await rejected('IDOR','/investor/investment-exits/'+f.exitId+'/cancel',bt,{},['INVESTMENT_EXIT_NOT_FOUND']);
  await rejected('Staff authorization','/staff/investment-exits/'+f.exitId+'/reconcile',bt,{reason:'Dedicated local final verification'},[403]);
  await rejected('Duplicate active exit','/investor/investments/'+f.investmentId+'/exit-requests',st,{...await fresh(st),acceptAccruedInterestWaiver:true},['INVESTMENT_EXIT_ALREADY_ACTIVE',409]);
  for(const status of ['DEFAULTED','REPAID']) {
    if(g.apiChecks.some(x=>x.scenario===(status==='REPAID'?'CLOSED':'DEFAULTED')&&x.status==='PASS'))continue;
    await db.collection('loans').updateOne({id:f.id,purpose:'EXIT-FINAL-GAP-ERRORS'},{$set:{status}});
    await rejected(status==='REPAID'?'CLOSED':'DEFAULTED','/investor/investment-exits/'+f.exitId+'/accept',bt,await auth(bt),[409]);
    await rejected(status+' new exit','/investor/investments/'+f.investmentId+'/exit-preview',st,null,[409]);
    await db.collection('loans').updateOne({id:f.id,purpose:'EXIT-FINAL-GAP-ERRORS'},{$set:{status:'ACTIVE'}});
    // Failed listings are relisted through the same normal creation API.
    const r=await db.collection('investor_exit_requests').findOne({id:f.exitId});if(r.status!=='LISTED'){delete f.exitId;persist();await listing(f);}
  }
  await db.collection('loans').updateOne({id:f.id,purpose:'EXIT-FINAL-GAP-ERRORS'},{$set:{borrowerId:buyer.id}});
  await rejected('Buyer=Borrower','/investor/investment-exits/'+f.exitId+'/accept',bt,await auth(bt),['INVESTMENT_TRANSFER_NOT_ELIGIBLE']);
  await db.collection('loans').updateOne({id:f.id,purpose:'EXIT-FINAL-GAP-ERRORS'},{$set:{borrowerId:borrower.id}});
  if(!g.apiChecks.some(x=>x.scenario==='Expired listing'&&x.status==='PASS')) {
    await db.collection('investor_exit_requests').updateOne({id:f.exitId,loanId:f.id},{$set:{expiresAt:new Date(Date.now()-1000)}});
    await rejected('Expired listing','/investor/investment-exits/'+f.exitId+'/accept',bt,await auth(bt),['INVESTMENT_EXIT_NOT_FOUND']);delete f.exitId;persist();
  }
  // Create stale listing, then repay via actual borrower API.
  await listing(f);await api('/payments/repayments',rt,{loanId:f.id,installmentNumber:1,idempotencyKey:'EXIT_FINAL_GAP_STALE:'+f.id,...credentials(await security(rt))});
  await rejected('Stale listing','/investor/investment-exits/'+f.exitId+'/accept',bt,await auth(bt),['EXIT_QUOTE_STALE']);
  g.stalePreview=await api('/investor/investments/'+f.investmentId+'/exit-preview',st);
  assert.equal(await balance(ba.fineractSavingsAccountId),before);g.apiStatus='PASS';persist();
}
async function run() {
  assert.match(e.MONGODB_URI,/^mongodb:\/\/(127\.0\.0\.1|localhost):/);
  assert.match(e.FINERACT_BASE_URL,/^http:\/\/(127\.0\.0\.1|localhost):8082\//);
  assert.notEqual(e.NODE_ENV,'production');
  const c=await mongoose.createConnection(e.MONGODB_URI,{dbName:e.MONGODB_DB_NAME,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:5000}).asPromise();
  try {
    const db=c.db, users=db.collection('users');
    const seller=await users.findOne({id:'usr_01m1v61h0q8sc64zz3h69e145q',roles:'INVESTOR'});
    const buyer=await users.findOne({email:'exit.verify.20261003@p2p.local',roles:'INVESTOR'});
    assert(seller,'Existing demo seller not found');
    assert(buyer,'Register the dedicated verification buyer first');
    const sellerToken=await login(seller,e.SEED_INVESTOR_PASSWORD||'TestClient123@');
    let buyerToken=await login(buyer,'ExitVerify20261003@');
    const mode=process.argv[2];
    if(mode==='final-audit') {
      const g=report.finalGap;assert(g);
      const duplicates=async(name,field,match={})=>db.collection(name).aggregate([{$match:match},{$group:{_id:'$'+field,count:{$sum:1}}},{$match:{count:{$gt:1}}}]).toArray();
      g.dataHealth={duplicates:{activeExit:await duplicates('investor_exit_requests','investmentId',{status:{$in:['REQUESTED','LISTED','MATCHED','PAYMENT_PENDING','TRANSFER_PENDING']}}),buyerPosition:await duplicates('investments','transferOriginId',{transferOriginId:{$type:'string'}}),transferExit:await duplicates('investment_transfers','exitRequestId'),transferKey:await duplicates('investment_transfers','idempotencyKey'),movementKey:await duplicates('financial_movements','idempotencyKey')},pendingExits:await db.collection('investor_exit_requests').find({status:{$in:['MATCHED','PAYMENT_PENDING','TRANSFER_PENDING']}}).project({id:1,status:1,loanId:1,_id:0}).toArray()};
      const n=x=>Number(x?.toString()??0),ownership=p=>n(p.amount)-n(p.principalReturned)-n(p.transferredPrincipal)-n(p.refundedAmount);
      const all=await db.collection('investments').find({status:{$in:['ACTIVE','CONFIRMED']}}).toArray();g.dataHealth.negativeOwnership=all.filter(p=>ownership(p)<0).map(p=>p.id);
      let offset=0;const rows=[];while(true){const page=await provider('/accounttransfers?limit=200&offset='+offset);const chunk=page.pageItems??[];rows.push(...chunk);if(chunk.length<200)break;offset+=chunk.length;}
      const completed=await db.collection('investment_transfers').find({status:'COMPLETED'}).toArray();g.providerAudit=[];g.ownershipAudit=[];
      for(const t of completed){
        for(const suffix of ['PAYMENT','PAYOUT']){const key='INVESTMENT_TRANSFER:'+t.exitRequestId+':'+t.buyerInvestorId+':'+suffix;const movement=await db.collection('financial_movements').findOne({idempotencyKey:key});
          // transfer snapshots use toInvestorId for the authenticated buyer.
          const actual=movement??await db.collection('financial_movements').findOne({idempotencyKey:'INVESTMENT_TRANSFER:'+t.exitRequestId+':'+t.toInvestorId+':'+suffix});assert(actual);
          const found=rows.filter(r=>r.transferDescription===(actual.providerExternalReference??actual.idempotencyKey));assert.equal(found.length,1);assert.equal(Number(found[0].transferAmount),n(t.transferPrice));g.providerAudit.push({transferId:t.id,key:actual.idempotencyKey,providerId:found[0].id,amount:found[0].transferAmount,count:1});}
        const loan=await db.collection('loans').findOne({id:t.loanId});const positions=await db.collection('investments').find({loanId:t.loanId}).toArray();const sum=positions.filter(p=>['ACTIVE','CONFIRMED'].includes(p.status)).reduce((a,p)=>a+ownership(p),0);const s=positions.find(p=>p.id===t.sellerInvestmentId||p.id===t.sourceInvestmentId||p.id===t.investmentId);assert(s);assert.equal(ownership(s),0);assert.equal(sum,n(loan.outstandingPrincipal));g.ownershipAudit.push({loanId:loan.id,loanOutstanding:n(loan.outstandingPrincipal),currentOwnership:sum,difference:0,fundedAmount:n(loan.fundedAmount)});
      }
      g.dataHealth.secondaryPrimaryKeyViolations=(await db.collection('investments').find({transferOriginId:{$type:'string'},fundingIdempotencyKey:{$type:'string'}}).project({id:1,_id:0}).toArray());
      g.custodyFinal=await balance(e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID);assert.equal(g.custodyFinal,98653333);
      const allocator=realAllocator(c);const buyerAccount=await db.collection('savings_accounts').findOne({userId:buyer.id,isDefault:true});
      const staffProto=require('../dist/src/modules/staff/staff-customer-directory.service.js').StaffCustomerDirectoryService.prototype;
      const staff=Object.assign(Object.create(staffProto),{users:c.models.User,investments:c.models.Investment});
      const staffSummary=await staff.investorSummary();
      const primaryFilter=require('../dist/src/modules/investment/investment-source.js').PRIMARY_COMMITTED_FILTER;
      const primary=await db.collection('investments').find(primaryFilter).toArray();const primaryTotal=primary.reduce((s,p)=>s+n(p.amount),0);
      assert.equal(staffSummary.totalInvestedAmount,primaryTotal);
      const buyerSummary=await api('/investor/investments/summary',buyerToken);assert.equal(buyerSummary.primaryFundingContributed,0);assert.equal(buyerSummary.secondaryAcquisitionCost,42000000);
      g.fundingAudit={status:'PASS',staffEvidence:'REAL_MONGO_ACTUAL_STAFF_AGGREGATION_SERVICE',staffTotalInvested:staffSummary.totalInvestedAmount,expectedPrimaryCommittedTotal:primaryTotal,buyerPrimaryFunding:buyerSummary.primaryFundingContributed,buyerSecondaryAcquisition:buyerSummary.secondaryAcquisitionCost,loanFundedAmounts:g.ownershipAudit.map(x=>({loanId:x.loanId,fundedAmount:x.fundedAmount}))};
      const payoutRows=await db.collection('payments').find({loanId:g.fixtures.A.id,type:'INVESTOR_RETURN'}).toArray();g.compensation.providerPayouts=[];
      for(const p of payoutRows){const m=await db.collection('financial_movements').findOne({id:p.financialMovementId});const found=rows.filter(r=>r.transferDescription===(m.providerExternalReference??m.idempotencyKey));assert.equal(found.length,1);assert.equal(Number(found[0].transferAmount),n(p.amount));g.compensation.providerPayouts.push({paymentId:p.id,providerId:found[0].id,count:1,amount:found[0].transferAmount});}
      const account=await allocator.fineract.getSavingsAccount(buyerAccount.fineractSavingsAccountId);const settlement=await allocator.fineract.getSavingsAccount(e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID);
      assert(account.availableBalance<22000000);
      await assert.rejects(allocator.fineract.transferSavingsFunds({amount:22000000,externalReference:'EXIT_FINAL_GAP_PROVIDER_AUTHORITY',fromSavingsAccountId:account.id,toSavingsAccountId:settlement.id,fromClientId:account.clientId,toClientId:settlement.clientId,transactionDate:'2026-10-04'}),x=>x.code==='INSUFFICIENT_FUNDS');
      assert.equal(await balance(account.id),account.availableBalance);g.providerBalanceAuthority={status:'PASS',evidence:'ACTUAL_FINERACT_WITH_REAL_HTTP_ADAPTER',balance:account.availableBalance,attemptedDebit:22000000,result:'INSUFFICIENT_FUNDS',negativeBalance:false};
      assert(Object.values(g.dataHealth.duplicates).every(x=>x.length===0));assert.equal(g.dataHealth.pendingExits.length,0);assert.equal(g.dataHealth.negativeOwnership.length,0);g.auditStatus='PASS';persist();console.log('Final audit',JSON.stringify({dataHealth:g.dataHealth,providerAudit:g.providerAudit,ownershipAudit:g.ownershipAudit,custody:g.custodyFinal}));
    } else if(mode==='final-gap') {
      await finalGap(c, seller, buyer, sellerToken, buyerToken);
    } else if(mode==='prepare') {
      // Seed only the dedicated new buyer, following the project's dev eKYC fixture.
      const ekyc=c.model('ExitVerifyEkycProfile',EkycProfileSchema);
      await ekyc.updateOne({userId:buyer.id},{$set:{provider:'development',status:'APPROVED',approvedAt:new Date(),consentAcceptedAt:new Date(),fullName:buyer.fullName},$setOnInsert:{userId:buyer.id}},{upsert:true});
      await users.updateOne({id:buyer.id,email:'exit.verify.20261003@p2p.local'},{$set:{ekycStatus:'APPROVED'}});
      const readiness=await api('/auth/security/status',buyerToken);
      if(!readiness.transactionPinConfigured)await api('/auth/transaction-pin',buyerToken,{currentPassword:'ExitVerify20261003@',pin:'123456',confirmPin:'123456'});
      buyerToken=await login(buyer,'ExitVerify20261003@');
      await security(buyerToken);
      buyerToken=await login(buyer,'ExitVerify20261003@');
      await api('/banking/accounts/link',buyerToken,{bankCode:'HDB_SIM'});
      const a=await db.collection('savings_accounts').findOne({userId:buyer.id,isDefault:true});
      const before=await balance(a.fineractSavingsAccountId);
      if(before<30000000)await provider('/savingsaccounts/'+a.fineractSavingsAccountId+'/transactions?command=deposit',{dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1,transactionDate:new Date().toISOString().slice(0,10),transactionAmount:30000000-before});
      report.testData={sellerId:seller.id,buyerId:buyer.id,buyerAccountId:a.fineractSavingsAccountId,buyerBalance:await balance(a.fineractSavingsAccountId),buyerEkyc:'LOCAL_DEVELOPMENT_SEED'};
    } else if(mode==='transfer') {
      const label=process.argv[3]||'DEMO-NORMAL';
      assert(['DEMO-NORMAL','DEMO-EARLY-PAYOFF-3D'].includes(label));
      const loan=await db.collection('loans').findOne({purpose:label});
      const inv=await db.collection('investments').findOne({loanId:loan.id,investorId:seller.id});
      assert(['ACTIVE','TRANSFERRED'].includes(inv.status));assert.equal(loan.status,'ACTIVE');
      const sa=await db.collection('savings_accounts').findOne({userId:seller.id,isDefault:true});
      const ba=await db.collection('savings_accounts').findOne({userId:buyer.id,isDefault:true});
      const custody=e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID;
      const before=report.baselines?.[label] ?? {buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody),providerLoan:await provider('/loans/'+loan.fineractLoanId+'?associations=repaymentSchedule,transactions'),investment:inv,loan};
      report.baselines ??= {};
      report.baselines[label] ??= before;
      persist();
      console.log('Baseline',JSON.stringify({loanId:loan.id,investmentId:inv.id,sellerId:seller.id,buyerId:buyer.id,buyer:before.buyer,seller:before.seller,custody:before.custody,principal:before.providerLoan.summary.principalOutstanding,fundedAmount:Number(loan.fundedAmount.toString())}));
      let request=await db.collection('investor_exit_requests').findOne({investmentId:inv.id,sellerInvestorId:seller.id,status:{$in:['LISTED','MATCHED','PAYMENT_PENDING','TRANSFER_PENDING','COMPLETED']}});
      const preview=request ? {transferPrice:Number(request.transferPrice.toString())} : await api('/investor/investments/'+inv.id+'/exit-preview',sellerToken);
      if(!request){const ss=await security(sellerToken);request=await api('/investor/investments/'+inv.id+'/exit-requests',sellerToken,{...credentials(ss),acceptTerms:true,acceptAccruedInterestWaiver:true});}
      assert.equal(request.sellerAcceptance?.accruedInterestWaiverAccepted ?? (await db.collection('investor_exit_requests').findOne({id:request.id})).sellerAcceptance.accruedInterestWaiverAccepted,true);
      if(request.status!=='COMPLETED') {
        if(request.status==='LISTED') {
          const listing=(await api('/investor/investment-exits/listings',buyerToken)).find(x=>x.exitRequestId===request.id);
          assert(listing);assert.equal(listing.transferPrice,preview.transferPrice);
          assert(!/citizen|phone|email|address|bank|savings/i.test(JSON.stringify(listing)));
          console.log('Listing',JSON.stringify(listing));
        }
        const bs=await security(buyerToken);
        await api('/investor/investment-exits/'+request.id+'/accept',buyerToken,{...credentials(bs),acceptTerms:true});
      }
      const transfer=await db.collection('investment_transfers').findOne({exitRequestId:request.id});
      const sellerAfter=await db.collection('investments').findOne({id:inv.id});
      const buyerAfter=await db.collection('investments').findOne({transferOriginId:request.id});
      const after={buyer:await balance(ba.fineractSavingsAccountId),seller:await balance(sa.fineractSavingsAccountId),custody:await balance(custody),providerLoan:await provider('/loans/'+loan.fineractLoanId+'?associations=repaymentSchedule,transactions'),loan:await db.collection('loans').findOne({id:loan.id})};
      const movements=await db.collection('financial_movements').find({id:{$in:[transfer.paymentMovementId,transfer.payoutMovementId]}}).toArray();
      report.transfers ??= {};
      report.transfers[label]={loanId:loan.id,investmentId:inv.id,exitId:request.id,transferId:transfer.id,status:transfer.status,price:preview.transferPrice,before:{buyer:before.buyer,seller:before.seller,custody:before.custody},after:{buyer:after.buyer,seller:after.seller,custody:after.custody},sellerStatus:sellerAfter.status,buyerStatus:buyerAfter?.status,buyerInvestmentId:buyerAfter?.id,movements:movements.map(x=>({id:x.id,key:x.idempotencyKey,status:x.status,amount:Number(x.amount.toString()),providerId:x.fineractTransactionId||x.providerTransactionId})),effectiveAt:transfer.effectiveAt,agreement:transfer.agreementSnapshot,agreementHash:transfer.agreementHash};persist();
      assert.equal(transfer.status,'COMPLETED');assert.equal(before.buyer-after.buyer,preview.transferPrice);assert.equal(after.seller-before.seller,preview.transferPrice);assert.equal(after.custody,before.custody);
      assert.deepEqual(after.providerLoan.repaymentSchedule,before.providerLoan.repaymentSchedule);
      assert.deepEqual(after.providerLoan.summary,before.providerLoan.summary);
      assert.deepEqual(after.providerLoan.transactions,before.providerLoan.transactions);
      assert.equal(after.loan.fundedAmount.toString(),before.loan.fundedAmount.$numberDecimal ?? before.loan.fundedAmount.toString());
      assert.equal(sellerAfter.status,'TRANSFERRED');assert.equal(buyerAfter.status,'ACTIVE');
      assert.equal(transfer.effectiveAt.toISOString(),transfer.agreementSnapshot.effectiveAt);
      assert.equal(buyerAfter.ownershipEffectiveAt.toISOString(),transfer.effectiveAt.toISOString());
      assert.equal(sellerAfter.ownershipEffectiveAt.toISOString(),transfer.effectiveAt.toISOString());
      assert.equal(movements.length,2);assert(movements.every(x=>x.status==='COMPLETED'));
      report.transfers[label].invariants='PASS';
    } else if(mode==='repayment' || mode==='payoff' || mode==='reconcile-payoff') {
      const outputMode=mode==='reconcile-payoff'?'payoff':mode;
      const label=mode==='repayment'?'DEMO-NORMAL':'DEMO-EARLY-PAYOFF-3D';
      const loan=await db.collection('loans').findOne({purpose:label});
      const borrower=await users.findOne({id:loan.borrowerId});
      const token=await login(borrower,e.SEED_BORROWER_PASSWORD||'TestClient123@');
      const otp=await security(token);
      const sellerAccount=await db.collection('savings_accounts').findOne({userId:seller.id,isDefault:true});
      const buyerAccount=await db.collection('savings_accounts').findOne({userId:buyer.id,isDefault:true});
      const before=report[outputMode]?.before ?? {seller:await balance(sellerAccount.fineractSavingsAccountId),buyer:await balance(buyerAccount.fineractSavingsAccountId),custody:await balance(e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID)};
      const key='EXIT_VERIFY_20261003_'+mode;
      if(mode==='repayment') {
        const existing=await db.collection('payments').findOne({clientIdempotencyKey:key});
        const schedule=await api('/borrower/loans/'+loan.id+'/repayment-schedule',token);
        console.log('Next installment',JSON.stringify(schedule.nextInstallment));
        await api('/payments/repayments',token,{loanId:loan.id,installmentNumber:existing?.installmentNumber ?? schedule.nextInstallment?.installmentNumber ?? 1,idempotencyKey:key,...credentials(otp)});
      } else if(mode==='reconcile-payoff') {
        const allocator=realAllocator(c);
        const p=await c.models.Payment.findOne({loanId:loan.id,repaymentMode:'FULL_PAYOFF',status:'COMPLETED'});
        assert(p);assert.equal(p.payoffSnapshot.borrowerId,borrower.id);
        await allocator.allocateForRepayment(p);
      } else {
        const quote=await api('/borrower/loans/'+loan.id+'/payoff-quote',token);
        report.payoffQuote={};for(const k of ['outstandingPrincipal','dueInterest','overdueInterest','accruedInterest','earlySettlementFee','investorCompensation','totalPayoffAmount'])if(quote[k]!==undefined)report.payoffQuote[k]=quote[k];persist();
        console.log('Payoff quote',JSON.stringify(report.payoffQuote));
        await api('/borrower/loans/'+loan.id+'/payoff',token,{quoteToken:quote.quoteToken,idempotencyKey:key,...credentials(otp)});
      }
      const after={seller:await balance(sellerAccount.fineractSavingsAccountId),buyer:await balance(buyerAccount.fineractSavingsAccountId),custody:await balance(e.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID)};
      const payments=await db.collection('payments').find({loanId:loan.id,type:'INVESTOR_RETURN'}).toArray();
      report[outputMode]={before,after,loanId:loan.id,payouts:payments.map(p=>({id:p.id,investorId:p.userId,investmentId:p.investmentId,status:p.status,amount:Number(p.amount.toString()),principal:Number(p.principalAmount.toString()),interest:Number(p.interestAmount.toString()),compensation:Number(p.earlySettlementFeeAmount.toString())}))};persist();
      assert.equal(after.seller-before.seller,0);assert(after.buyer>before.buyer);assert.equal(after.custody,before.custody);
      assert(payments.every(p=>p.userId===buyer.id && p.status==='COMPLETED'));
      report[outputMode].invariants='PASS';console.log(mode,JSON.stringify(report[outputMode]));
    } else if(mode==='audit') {
      let offset=0;const providerTransfers=[];
      while(true){const page=await provider('/accounttransfers?limit=200&offset='+offset);const rows=page.pageItems??[];providerTransfers.push(...rows);if(rows.length<200)break;offset+=rows.length;}
      report.providerReferences=[];report.ownership={};
      for(const [label,t] of Object.entries(report.transfers)) {
        for(const movement of t.movements){const rows=providerTransfers.filter(x=>x.transferDescription===movement.key);assert.equal(rows.length,1);assert.equal(rows[0].transferAmount,t.price);report.providerReferences.push({key:movement.key,count:rows.length,id:rows[0].id,date:rows[0].transferDate,amount:rows[0].transferAmount,from:rows[0].fromAccount.id,to:rows[0].toAccount.id});}
        const loan=await db.collection('loans').findOne({id:t.loanId});
        const positions=await db.collection('investments').find({loanId:t.loanId}).toArray();
        const n=v=>Number(v?.toString()??0);
        const current=positions.filter(p=>['ACTIVE','CONFIRMED'].includes(p.status)).reduce((sum,p)=>sum+n(p.amount)-n(p.principalReturned)-n(p.refundedAmount)-n(p.transferredPrincipal),0);
        assert.equal(current,n(loan.outstandingPrincipal));
        const s=positions.find(p=>p.id===t.investmentId),b=positions.find(p=>p.transferOriginId===t.exitId);
        assert.equal(n(s.amount)-n(s.principalReturned)-n(s.refundedAmount)-n(s.transferredPrincipal),0);
        assert.equal(b.autoInvestConfigId,null);
        report.ownership[label]={sellerStatus:s.status,sellerOutstanding:0,buyerStatus:b.status,buyerAmount:n(b.amount),buyerPrincipalReturned:n(b.principalReturned),buyerOutstanding:current,loanOutstanding:n(loan.outstandingPrincipal),difference:0,buyerAutoInvestConfigId:b.autoInvestConfigId};
      }
      for(const mode of ['repayment','payoff']) {
        const p=await db.collection('payments').findOne({loanId:report[mode].loanId,type:'REPAYMENT',status:'COMPLETED'});
        const r=await provider('/loans/'+(await db.collection('loans').findOne({id:p.loanId})).fineractLoanId+'/transactions');
        const rows=r.content??r.pageItems??r.transactions??r;
        assert.equal(rows.filter(x=>x.externalId===p.externalReference).length,1);
        report[mode].providerRepaymentCount=1;report[mode].allocationStatus=p.allocationStatus;
        assert.equal(p.allocationStatus,'COMPLETED');
        const payout=await db.collection('payments').findOne({borrowerRepaymentId:p.id,type:'INVESTOR_RETURN'});
        const movement=await db.collection('financial_movements').findOne({id:payout.financialMovementId});
        const savingsRows=providerTransfers.filter(x=>x.transferDescription===movement.providerExternalReference);
        assert.equal(savingsRows.length,1);
        report[mode].providerPayout={id:savingsRows[0].id,key:movement.providerExternalReference,amount:savingsRows[0].transferAmount,count:1};
        report[mode].payouts=await Promise.all(report[mode].payouts.map(async row=>{
          const persisted=await db.collection('payments').findOne({id:row.id});
          return {...row,principal:Number(persisted.principalAmount.toString()),interest:Number(persisted.interestAmount.toString()),compensation:Number(persisted.earlySettlementFeeAmount.toString())};
        }));
      }
      console.log('Provider references',JSON.stringify(report.providerReferences));
      console.log('Ownership',JSON.stringify(report.ownership));
      // Keep only necessary financial evidence in the report, excluding client PII.
      for(const baseline of Object.values(report.baselines)) {
        const core=baseline.providerLoan;
        baseline.providerLoan={id:core.id,summary:core.summary,repaymentSchedule:core.repaymentSchedule,transactions:core.transactions,annualInterestRate:core.annualInterestRate,timeline:core.timeline};
        const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));
        baseline.loan=pick(baseline.loan,['id','referenceCode','borrowerId','status','amount','outstandingPrincipal','fundedAmount','annualInterestRate','termMonths','actualDisbursementDate','expectedDisbursementDate','fineractLoanId']);
        baseline.investment=pick(baseline.investment,['id','investorId','loanId','status','amount','principalReturned','interestReceived','refundedAmount','transferredPrincipal','autoInvestConfigId','transferOriginId','sourceSavingsAccountId']);
      }
    } else if(mode==='api-errors') {
      report.apiChecks=[];
      async function reject(p,token,body,code){try{await api(p,token,body);throw new Error('Unexpected API success');}catch(x){if(!x.message.includes(code))throw x;report.apiChecks.push({path:p,expected:code,status:'PASS'});}}
      const overdue=await db.collection('loans').findOne({purpose:'DEMO-OVERDUE-PENALTY'});
      const overduePosition=await db.collection('investments').findOne({loanId:overdue.id,investorId:seller.id});
      await reject('/investor/investments/'+overduePosition.id+'/exit-preview',sellerToken,undefined,'INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_OVERDUE_LOAN');
      const manual=await db.collection('loans').findOne({purpose:'DEMO-PLATFORM-FEE',status:'ACTIVE'});
      if(manual){const inv=await db.collection('investments').findOne({loanId:manual.id,investorId:seller.id});const s=await security(sellerToken);await reject('/investor/investments/'+inv.id+'/exit-requests',sellerToken,{...credentials(s),acceptTerms:true,acceptAccruedInterestWaiver:true,requestedPrincipal:'1000000'},'PARTIAL_INVESTMENT_EXIT_NOT_SUPPORTED');}
      const complete=report.transfers['DEMO-NORMAL'];
      const count=await db.collection('financial_movements').countDocuments({idempotencyKey:{$regex:'^INVESTMENT_TRANSFER:'+complete.exitId+':'}});
      const s=await security(buyerToken);await api('/investor/investment-exits/'+complete.exitId+'/accept',buyerToken,{...credentials(s),acceptTerms:true});
      assert.equal(await db.collection('financial_movements').countDocuments({idempotencyKey:{$regex:'^INVESTMENT_TRANSFER:'+complete.exitId+':'}}),count);
      report.apiChecks.push({case:'duplicate-confirm',status:'PASS',movementCount:count});
      console.log('API checks',JSON.stringify(report.apiChecks));
    } else if(mode==='indexes') {
      const checks=[];
      async function rejectsDuplicate(collection, doc, field, setup) {
        const session=await c.startSession();session.startTransaction();
        try {
          if(setup)await setup(session);
          await db.collection(collection).insertOne(doc,{session});
          throw new Error('Unique index failed to reject '+field);
        } catch(error) {
          assert.equal(error.code,11000);assert.equal(Object.keys(error.keyPattern)[0],field);
          checks.push({collection,field,status:'PASS'});
        } finally {if(session.inTransaction())await session.abortTransaction();await session.endSession();}
      }
      const clone=doc=>({...doc,_id:new mongoose.Types.ObjectId(),id:'verify_duplicate_'+require('node:crypto').randomUUID()});
      const request=await db.collection('investor_exit_requests').findOne({status:'COMPLETED'});
      const first={...clone(request),status:'LISTED'};
      await rejectsDuplicate('investor_exit_requests',{...clone(request),status:'LISTED'},'investmentId',session=>db.collection('investor_exit_requests').insertOne(first,{session}));
      const inv=await db.collection('investments').findOne({transferOriginId:request.id});
      const duplicate=clone(inv);delete duplicate.fundingIdempotencyKey;duplicate.referenceCode=duplicate.id;
      await rejectsDuplicate('investments',duplicate,'transferOriginId');
      const transfer=await db.collection('investment_transfers').findOne({exitRequestId:request.id});
      await rejectsDuplicate('investment_transfers',{...clone(transfer),idempotencyKey:'verify_unique_'+Date.now()},'exitRequestId');
      await rejectsDuplicate('investment_transfers',{...clone(transfer),exitRequestId:'verify_unique_'+Date.now()},'idempotencyKey');
      const movement=await db.collection('financial_movements').findOne({id:transfer.paymentMovementId});
      await rejectsDuplicate('financial_movements',clone(movement),'idempotencyKey');
      report.uniqueRejectionChecks=checks;console.log('Unique rejection checks',JSON.stringify(checks));
    } else if(mode==='persistence') {
      await persistenceChecks(db);
    } else if(mode==='read') {
      report.indexes={};for(const n of ['investor_exit_requests','investment_transfers','investments','financial_movements'])report.indexes[n]=(await db.collection(n).indexes()).filter(x=>x.unique);
      report.portfolio={seller:await api('/investor/investments/summary',sellerToken),buyer:await api('/investor/investments/summary',buyerToken)};
      report.restartIndexes={activeExit:report.indexes.investor_exit_requests.some(x=>x.name==='unique_active_exit_per_investment'),buyerPosition:report.indexes.investments.some(x=>x.name==='unique_buyer_transfer_origin'),transfer:report.indexes.investment_transfers.some(x=>x.key.exitRequestId)&&report.indexes.investment_transfers.some(x=>x.key.idempotencyKey),movement:report.indexes.financial_movements.some(x=>x.key.idempotencyKey)};
      assert(Object.values(report.restartIndexes).every(Boolean));
      console.log('Indexes after backend restart',JSON.stringify(report.restartIndexes));
    } else throw new Error('Use prepare, transfer or read');
    persist();console.log(mode,'PASS');
  } finally {await c.close();}
}
run().catch(x=>{console.error(x.message);process.exitCode=1});
