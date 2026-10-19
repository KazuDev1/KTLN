/* Local real-provider fixtures. No production policy changes. Provider APIs
 * plus a documented, ownership-checked arrears-row cleanup fallback.
 * Prerequisite: npm run build; stop the local HTTP server while seeding.
 * Contracts are genuine generated PDFs, deliberately unsigned test documents.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const load = p => require('../dist/src/' + p + '.js');
const RealDate = Date;
const anchor = process.env.OVERDUE_TEST_AS_OF || '2026-10-04';
const manifestPath = path.join(__dirname, 'overdue-test-scenarios.json');
const statePath = path.join(__dirname, '.overdue-scenario-state.json');
const titles = ['Trả đúng hạn toàn bộ','Kỳ 3 trễ 10 ngày rồi trả đủ','Kỳ 3 và kỳ 4 cùng overdue','Partial principal payment','Trả hết gốc nhưng chưa trả lãi','Không trả gốc và lãi','Không trả bất kỳ kỳ nào trong 12 tháng','Qua ngày 91','DEFAULTED rồi trả một phần gốc','Đến maturity vẫn chưa trả hết','Gia hạn được duyệt','Xin gia hạn bị từ chối','Trả đủ khoản OVERDUE','Trả khoản OVERDUE không đủ tiền','Cure toàn bộ arrears','Hai installment có tuổi khác nhau','Overdue rate vượt 150%','Late-interest vượt 10%','Không double-count interest','Notification khi chuyển overdue'];
const descriptions = ['Baseline: trả từng kỳ vào ngày đến hạn, không phát sinh phí quá hạn.','Thanh toán kỳ 1/2 đúng hạn; kỳ 3 trễ đúng 10 ngày rồi trả gốc/lãi.','Kỳ 3/4 chưa thanh toán: tính riêng theo ngày đến hạn thực tế.','Thanh toán 400.000 khi kỳ 3 quá hạn; quan sát phân bổ thực tế.','Yêu cầu trả toàn bộ gốc kỳ 3 và để lại lãi; provider có thể không hỗ trợ principal-first.','Kỳ 3 còn cả gốc và lãi; hai component phải tách biệt.','Tại ngày đến hạn kỳ 12, không có payment; từng kỳ có tuổi riêng.','Kỳ 3 DPD 100: accrual phải tiếp tục sau ngày 91.','DPD 100 rồi trả 400.000; gốc phải giảm trước và tiếp tục accrue.','Sau maturity 10 ngày, nghĩa vụ quá hạn vẫn tồn tại.','Cần flow approved repayment extension/restructure; không giả lập hồ sơ duyệt.','Cần flow rejected repayment extension; không giả lập hồ sơ từ chối.','Trả toàn bộ nghĩa vụ kỳ 3 quá hạn; kiểm tra exact allocation.','Trả 700.000 kỳ 3 quá hạn: toàn bộ tiền phải vào gốc trước.','Trả hết arrears và các charges thực tế; kỳ đã cure không accrue tiếp.','Hai kỳ gần 40/10 ngày; so sánh tổng riêng với cách gom sai.','Thử multiplier 2 trong validation độc lập, không ghi global config.','Thử late rate 0,15 trong validation độc lập, không ghi global config.','Đối chiếu interval normal interest và overdue interest trên cùng principal.','Thực hiện transition thực tế DPD 1; đọc notification do production tạo.'];
const code = i => 'OVD-TC-' + String(i).padStart(2,'0');
const CANONICAL_BORROWER={email:'borrower@p2p.local',phone:'0900000001',role:'BORROWER'};
const CANONICAL_INVESTOR={email:'investor@p2p.local',phone:'0900000002',role:'INVESTOR'};
const canonicalLocalPhone=value=>typeof value==='string'&&value.startsWith('+84')?'0'+value.slice(3):value;
const money = n => mongoose.Types.Decimal128.fromString(String(n));
const num = n => Number(n?.toString?.() ?? n ?? 0);
const iso = d => new RealDate(d).toISOString().slice(0,10);
const day = d => new RealDate(d + (typeof d === 'string' && d.length === 10 ? 'T00:00:00Z' : ''));
const addDays = (d,n) => new RealDate(day(iso(d)).getTime()+n*86400000);
function months(d,n) { const x=day(iso(d)); const date=x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth()+n); x.setUTCDate(Math.min(date,new RealDate(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate())); return x; }
const coreDate = a => new RealDate(Date.UTC(a[0],a[1]-1,a[2]));
const hash = x => crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const { encodeCrockfordBase32 } = load('common/utils/id-generator');
const { deleteOwnedFineractLoan, deleteExactLocalArrearsRow } = require('./lib/local-test-cleanup.cjs');
const stable = (prefix,label) => prefix+'_'+encodeCrockfordBase32(crypto.createHash('sha256').update('OVD-TC:'+label).digest().subarray(0,16));
let state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath)) : { namespace:'OVD-TC', runs:[], loans:[] };
const persist = () => fs.writeFileSync(statePath,JSON.stringify(state,null,2));
let app,db,models,services,lockOwned=false;
const lockPath=path.join(__dirname,'.overdue-scenario.lock');
function guard() {
  const configuredEnvironments = ['NODE_ENV', 'APP_ENV', 'APP_ENVIRONMENT']
    .map(k => [k, process.env[k]])
    .filter(([, value]) => Boolean(value));
  assert(configuredEnvironments.length > 0, 'ABORT environment must be explicitly set to development/local/test');
  for(const k of ['NODE_ENV','APP_ENV','APP_ENVIRONMENT']) if(process.env[k] && !['development','dev','local','test'].includes(process.env[k].toLowerCase())) throw new Error('ABORT unknown/shared environment '+k);
  for(const k of ['MONGODB_URI','FINERACT_BASE_URL','MINIO_ENDPOINT']) {
    if(k==='MINIO_ENDPOINT'&&!process.env[k]) continue;
    const u=new URL(process.env[k]); assert(['localhost','127.0.0.1','[::1]'].includes(u.hostname),'ABORT nonlocal '+k);
  }
  assert(!/prod|uat|shared|staging/i.test(process.env.MONGODB_DB_NAME||''),'ABORT shared DB');
  assert(process.env.MONGODB_DB_NAME==='p2p_lending','ABORT unknown database');
  assert(['development','dev','local','test'].includes(process.env.IDENTITY_PROVIDER||'development'),'ABORT identity');
  assert(process.env.FINERACT_PROVIDER==='fineract','ABORT requires real Fineract');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(anchor)&&iso(day(anchor))===anchor,'Invalid anchor');
  assert(state.namespace==='OVD-TC','Untrusted cleanup state');
}
async function provider(p,method='GET',body) {
  const r=await fetch(process.env.FINERACT_BASE_URL.replace(/\/$/,'')+p,{method,headers:{'content-type':'application/json',Authorization:'Basic '+Buffer.from(process.env.FINERACT_USERNAME+':'+process.env.FINERACT_PASSWORD).toString('base64'),'Fineract-Platform-TenantId':process.env.FINERACT_TENANT_ID||'default'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
  const text=await r.text();let j;try{j=JSON.parse(text)}catch{j={}}
  if(!r.ok) throw new Error('Fineract '+method+' '+p+' HTTP '+r.status+' '+JSON.stringify(j.errors?.map(x=>({code:x.userMessageGlobalisationCode,message:x.defaultUserMessage}))||j.defaultUserMessage||text.slice(0,200)));
  return j;
}
async function providerList(endpoint) {
  const all=[];let offset=0;
  for(;;) {
    const page=await provider(endpoint+'?limit=200&offset='+offset);
    const items=page.pageItems||[];all.push(...items);offset+=items.length;
    if(!items.length||offset>=Number(page.totalFilteredRecords||offset)||items.length<200)return all;
  }
}
async function clockAt(date,fn) {
  const fixed=day(iso(date)).getTime();
  global.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};
  try{return await fn()}finally{global.Date=RealDate}
}
async function context() {
  // Prevent application-context startup/background jobs from touching unrelated data.
  for(const [p,n] of [['loan/loan-servicing-sync.service','LoanServicingSyncService'],['loan/credit-scoring-recovery.service','CreditScoringRecoveryService'],['loan/funding-lifecycle.service','FundingLifecycleService'],['auto-invest/auto-invest-worker.service','AutoInvestWorkerService']]) load('modules/'+p)[n].prototype.onModuleInit=function(){};
  app=await require('@nestjs/core').NestFactory.createApplicationContext(load('app.module').AppModule,{logger:false});
  const {getModelToken,getConnectionToken}=require('@nestjs/mongoose');
  db=app.get(getConnectionToken()).db;models={};
  for(const n of ['User','BorrowerProfile','InvestorProfile','P2pDevelopmentCredential','EkycProfile','SmartOtpCredential','Loan','Contract','Investment','Payment','FinancialMovement','SavingsAccount']) models[n]=app.get(getModelToken(n));
  services={};
  for(const [n,p] of [['fineract','fineract/fineract.service'],['banking','banking/banking.service'],['financial','financial-movement/financial-movement.service'],['overdue','loan/overdue-servicing.service'],['loan','loan/loan.service'],['capacity','loan/borrowing-capacity.service'],['policy','system-settings/overdue-policy.service'],['allocator','payment/investor-repayment-allocation.service']]) {
    const exports=load('modules/'+p); const cls=Object.values(exports).find(x=>typeof x==='function');services[n]=app.get(cls);
  }
  services.storage=app.get(load('integrations/object-storage.service').ObjectStorageService);
}
async function transfer(key,loanId,from,to,amount,type,userId) {
  if(amount<=0)return;
  await services.financial.createPending({idempotencyKey:key,providerExternalReference:key+':'+(state.currentRun||'initial'),loanId,fromSavingsAccountId:String(from),toSavingsAccountId:String(to),amount,currency:'VND',type,toUserId:userId});
  const r=await clockAt(day(anchor),()=>services.financial.execute(key));assert(r.completed,'Movement failed '+key);return r;
}
async function cleanup() {
  const loans=await models.Loan.find({purpose:{$regex:'^OVD-TC-\\d{2}(?:\\s|$)'}}).lean();
  for(const l of loans) {
    const owner=await models.User.findOne({id:l.borrowerId}).select('email').lean();
    const scenarioCode=String(l.purpose).match(/^OVD-TC-\d{2}/)?.[0];
    assert(scenarioCode&&l.id===stable('loan',scenarioCode)&&[CANONICAL_BORROWER.email,/^ovd\.tc\d{2}\.borrower@p2p\.local$/].some(x=>typeof x==='string'?owner?.email===x:x.test(owner?.email||'')),'ABORT namespace ownership');
  }
  const providerLoans=await providerList('/loans');
  for(const core of providerLoans.filter(l=>/^OVD-TC-\d{2}$/.test(l.externalId||''))) {
    assert(Number(core.externalId.slice(-2))>=1&&Number(core.externalId.slice(-2))<=20,'Unknown provider namespace');
    if(!state.loans.some(l=>Number(l.fineractLoanId)===core.id)) state.loans.push({scenarioCode:core.externalId,loanId:stable('loan',core.externalId),fineractLoanId:core.id});
  }
  persist();
  const ids=[...new Set([...loans.map(l=>l.id),...state.loans.map(l=>l.loanId)])];
  for(const entry of state.loans) {
    assert(entry.loanId===stable('loan',entry.scenarioCode),'ABORT cleanup id');
    if(!entry.fineractLoanId)continue;
    let core;try{core=await provider('/loans/'+entry.fineractLoanId+'?associations=all')}catch(e){if(e.message.includes('HTTP 404'))continue;throw e}
    assert(core.externalId===entry.scenarioCode,'ABORT foreign provider loan');
    await deleteOwnedFineractLoan(core,{provider,fallbackDelete:loan=>deleteExactLocalArrearsRow(loan,{state,persist,reportPath:path.resolve(__dirname,'../../local-test-data-reset-result.json')})});
    entry.fineractLoanId=null;persist();
  }
  // Reverse only movements whose loan belongs to this namespace, newest first.
  const movements=await models.FinancialMovement.find({loanId:{$in:ids},status:'COMPLETED',idempotencyKey:{$not:/^OVD-TC:cleanup:/}}).sort({createdAt:-1,_id:-1}).lean();
  // Provider sequence is authoritative: deterministic fixture timestamps can
  // precede real creation time and must not determine compensation ordering.
  movements.sort((a,b)=>Number(b.fineractTransactionId)-Number(a.fineractTransactionId));
  for(const m of movements) {
    // Upgrade recovery for the initial seed draft's provider reference reuse.
    // A confirmed earlier reversal of the SAME provider reference must never
    // be reversed twice. New generations use unique references below.
    const earlier=state.currentRun?[]:await app.get(require('@nestjs/mongoose').getConnectionToken()).getClient().db('local').collection('oplog.rs').find({ns:db.databaseName+'.financial_movements',op:'i','o.providerExternalReference':m.providerExternalReference,'o.id':{$ne:m.id}}).project({'o.id':1}).toArray();
    let alreadyReversed=false;
    for(const old of earlier) {
      const reversal=await services.fineract.findSavingsTransfer({amount:num(m.amount),externalReference:'OVD-TC:cleanup:'+old.o.id,fromSavingsAccountId:m.toSavingsAccountId,toSavingsAccountId:m.fromSavingsAccountId});
      if(reversal) {alreadyReversed=true;(state.legacyReferenceRecovery??=[]).push({movementId:m.id,earlierMovementId:old.o.id,reference:m.providerExternalReference,evidence:'Earlier physical provider transfer already reversed'});persist();break;}
    }
    if(!alreadyReversed)await transfer('OVD-TC:cleanup:'+m.id,m.loanId,m.toSavingsAccountId,m.fromSavingsAccountId,num(m.amount),'INVESTMENT_REFUND');
  }
  for(const name of ['contracts','investments','payments','financial_movements','overdue_ledger','investor_acceptances','refund_items','refund_batches','platform_fee_transactions','credit_score_history','loan_supporting_documents','investor_exit_requests','investment_transfers']) await db.collection(name).deleteMany({loanId:{$in:ids}});
  await db.collection('notifications').deleteMany({'data.loanId':{$in:ids}});
  await db.collection('audit_logs').deleteMany({$or:[{targetId:{$in:ids}},{'metadata.loanId':{$in:ids}}]});
  const borrowers=loans.map(l=>l.borrowerId);
  await db.collection('borrower_credit_exposures').updateMany({borrowerId:{$in:borrowers}},{$pull:{reservations:{loanId:{$in:ids}}}});
  await models.Loan.deleteMany({id:{$in:ids}});
  await cleanupSupersededActors();
  state.loans=[];persist();
}
async function canonicalActor(spec) {
  const user=await models.User.findOne({email:spec.email}).lean();assert(user,'Missing canonical actor '+spec.email);
  const normalized=canonicalLocalPhone(user.phoneNumber);
  if(normalized!==spec.phone)throw new Error('CANONICAL PHONE MISMATCH '+spec.email+': stored='+user.phoneNumber+' normalized='+normalized+' requested='+spec.phone);
  assert(user.primaryRole===spec.role||user.roles?.includes(spec.role),'Canonical actor role mismatch '+spec.email);
  const mapping=await db.collection('savings_accounts').findOne({userId:user.id,status:'ACTIVE'})??await db.collection('savings_accounts').findOne({userId:user.id});
  assert(mapping?.fineractSavingsAccountId,'Canonical actor has no existing Fineract savings mapping: '+spec.email);
  const account=await provider('/savingsaccounts/'+mapping.fineractSavingsAccountId);
  assert(Number(account.savingsProductId)===1&&account.status?.value?.toLowerCase()==='active','Canonical savings account not active/default product: '+spec.email);
  const client=await provider('/clients/'+account.clientId);
  const clientMapping=await db.collection('fineract_clients').findOne({userId:user.id});
  assert(clientMapping&&String(clientMapping.clientId)===String(client.id)&&clientMapping.externalId===client.externalId&&String(mapping.fineractClientId)===String(client.id),'Canonical Fineract client mapping mismatch '+spec.email);
  assert(Array.isArray(client.timeline?.activatedOnDate),'Canonical Fineract client has no activation date: '+spec.email);
  return {id:user.id,email:user.email,phone:spec.phone,storedPhone:user.phoneNumber,name:user.fullName,clientId:Number(client.id),activatedOnDate:iso(coreDate(client.timeline.activatedOnDate)),accountId:Number(account.id),role:spec.role};
}
async function closeFixtureClient(clientId) {
  const client=await provider('/clients/'+clientId);
  if(client.status?.value?.toLowerCase()==='closed')return;
  const codeId=14,reasonName='OVD-TC fixture cleanup';
  let codes=await provider('/codes/'+codeId+'/codevalues');
  let reason=codes.find(x=>x.name===reasonName),createdId=null;
  if(!reason) {const out=await provider('/codes/'+codeId+'/codevalues','POST',{name:reasonName,isActive:true,position:999});createdId=out.subResourceId;codes=await provider('/codes/'+codeId+'/codevalues');reason=codes.find(x=>x.name===reasonName)||{id:createdId};}
  assert(reason?.id,'Could not create local cleanup closure reason');
  try {await provider('/clients/'+clientId+'?command=close','POST',{closureDate:anchor,closureReasonId:Number(reason.id),dateFormat:'yyyy-MM-dd',locale:'en'});}
  finally {if(createdId) await provider('/codes/'+codeId+'/codevalues/'+createdId,'DELETE');}
}
async function preflightSupersededActors() {
  const users=[];
  for(let i=1;i<=20;i++) users.push({user:await models.User.findOne({email:'ovd.tc'+String(i).padStart(2,'0')+'.borrower@p2p.local'}).lean(),label:'tc'+String(i).padStart(2,'0')+'.borrower',target:25000000});
  users.push({user:await models.User.findOne({email:'ovd.investor@p2p.local'}).lean(),label:'investor',target:300000000});
  const loanIds=(await models.Loan.find({purpose:/^OVD-TC-\d{2}(?:\s|$)/}).select('id').lean()).map(x=>x.id),movements=await models.FinancialMovement.find({loanId:{$in:loanIds},status:'COMPLETED'}).lean(),clients=await providerList('/clients'),accounts=await providerList('/savingsaccounts');
  const report=[];
  for(const {user,label,target} of users) {
    if(!user)continue;
    const expectedId=stable('usr',label);assert.equal(user.id,expectedId,'Unexpected OVD test actor id');
    const client=clients.find(x=>x.externalId===user.id);assert(client,'Missing script-created Fineract client '+user.email);
    const mapping=await db.collection('savings_accounts').findOne({userId:user.id});
    const recordedId=mapping?.fineractSavingsAccountId??state.closedSupplementalAccounts?.find(x=>x.userId===user.id)?.savingsAccountId;
    const account=accounts.find(x=>Number(x.clientId)===Number(client.id)&&Number(x.savingsProductId)===1&&String(x.externalId||'').startsWith('OVD-TC:wallet:'))??(recordedId?{id:Number(recordedId),clientId:Number(client.id)}:null);
    assert(account,'Missing owned OVD-TC savings account '+user.email);
    const detail=await provider('/savingsaccounts/'+account.id);assert(detail.clientId===client.id&&String(detail.externalId||'').startsWith('OVD-TC:wallet:'),'Supplemental account ownership mismatch');
    const balance=Number(detail.summary?.availableBalance??detail.summary?.accountBalance??0);let restored=balance;
    if(detail.status?.closed===true){assert(Math.abs(balance)<1,'Closed fixture wallet has nonzero balance');report.push({email:user.email,clientId:client.id,savingsAccountId:account.id,currentBalance:balance,stage:'ALREADY_CLOSED'});continue;}
    for(const m of movements){if(String(m.fromSavingsAccountId)===String(account.id))restored+=num(m.amount);if(String(m.toSavingsAccountId)===String(account.id))restored-=num(m.amount);}
    assert.equal(restored,target,'Cleanup reversal does not restore exact script-only opening balance '+user.email);
    report.push({email:user.email,clientId:client.id,savingsAccountId:account.id,currentBalance:balance,afterScopedReversals:restored,expectedOpeningBalance:target});
  }
  state.supersededActorCleanupPreflight=report;persist();
}
async function removeOwnedSupplementalActor(user, label, targetBalance) {
  const expectedId=stable('usr',label),email='ovd.'+label+'@p2p.local';
  if(!user)return {label,status:'ABSENT'};
  const borrowerMatch=label.match(/^tc(\d{2})\.borrower$/),expectedPhone=label==='investor'?'+84988100099':borrowerMatch?'+8498810'+String(Number(borrowerMatch[1])).padStart(4,'0'):null;
  assert(user.id===expectedId&&user.email===email&&user.phoneNumber===expectedPhone,'Unexpected test actor identity; refusing cleanup '+email);
  const externalClients=(await providerList('/clients')).filter(c=>c.externalId===user.id);
  const verifiedSavingsIds=new Set();
  for(const c of externalClients) {
    const listed=(await providerList('/savingsaccounts')).filter(a=>Number(a.clientId)===Number(c.id)&&Number(a.savingsProductId)===1&&String(a.externalId||'').startsWith('OVD-TC:wallet:'));
    const mappings=await db.collection('savings_accounts').find({userId:user.id}).toArray();
    const accountIds=[...new Set([...listed.map(a=>String(a.id)),...mappings.map(a=>String(a.fineractSavingsAccountId)),...(state.closedSupplementalAccounts||[]).filter(a=>a.userId===user.id).map(a=>String(a.savingsAccountId))])];
    const accounts=await Promise.all(accountIds.map(async id=>{const d=await provider('/savingsaccounts/'+id);return {id:Number(id),externalId:d.externalId,clientId:d.clientId,savingsProductId:d.savingsProductId,status:d.status,summary:d.summary};}));
    for(const a of accounts) {
      const detail=await provider('/savingsaccounts/'+a.id);
      assert(detail.externalId===a.externalId&&detail.clientId===c.id,'Savings ownership mismatch '+a.id);
      assert(Number(detail.savingsProductId)===1&&String(detail.externalId).startsWith('OVD-TC:wallet:'),'Unexpected supplemental savings account');verifiedSavingsIds.add(String(a.id));
      const balance=Number(detail.summary?.availableBalance??detail.summary?.accountBalance??0);
      assert(Number.isFinite(balance)&&balance>=0,'Invalid supplemental wallet balance');
      if(detail.status?.closed!==true) {
        assert.equal(balance,targetBalance,'Supplemental wallet balance differs from its script-only seed opening balance');
        if(balance>0) await provider('/savingsaccounts/'+a.id+'/transactions?command=withdrawal','POST',{transactionDate:anchor,transactionAmount:balance,dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1,checkNumber:'OVD-TC-CLEANUP'});
        const after=await provider('/savingsaccounts/'+a.id);
        assert(Math.abs(Number(after.summary?.availableBalance??after.summary?.accountBalance??0))<1,'Supplemental wallet did not return to zero');
        await provider('/savingsaccounts/'+a.id+'?command=close','POST',{closedOnDate:anchor,withdrawBalance:false,dateFormat:'yyyy-MM-dd',locale:'en'});
      } else assert(Math.abs(balance)<1,'Already closed supplemental account has nonzero balance');
      state.closedSupplementalAccounts??=[];state.closedSupplementalAccounts.push({userId:user.id,clientId:c.id,savingsAccountId:a.id,externalId:a.externalId,removedOpeningBalance:targetBalance});persist();
    }
    await closeFixtureClient(c.id);
  }
  const mongoAccountIds=await db.collection('savings_accounts').find({userId:user.id}).project({fineractSavingsAccountId:1}).toArray();
  assert(mongoAccountIds.every(x=>verifiedSavingsIds.has(String(x.fineractSavingsAccountId))),'Supplemental Mongo savings mapping exists without verified provider account');
  for(const collection of ['loans','contracts','investments','payments','financial_movements','overdue_ledger']) {
    const refs=await db.collection(collection).countDocuments({$or:[{borrowerId:user.id},{investorId:user.id},{userId:user.id},{toUserId:user.id}]});
    assert.equal(refs,0,'Supplemental actor still referenced by '+collection);
  }
  for(const collection of ['notifications','borrower_profiles','investor_profiles','ekyc_profiles','smart_otp_credentials','development_credentials','fineract_clients','savings_accounts']) await db.collection(collection).deleteMany({userId:user.id});
  await db.collection('borrower_credit_exposures').deleteMany({borrowerId:user.id});
  await db.collection('users').deleteOne({id:user.id,email,phoneNumber:user.phoneNumber});
  assert.equal(await db.collection('users').countDocuments({id:user.id}),0,'Supplemental Mongo user not removed');
  return {label,status:'REMOVED_MONGO_CLIENT_CLOSED',fineractClientIds:externalClients.map(c=>c.id)};
}
async function cleanupSupersededActors() {
  const statuses=[];
  for(let i=1;i<=20;i++) {
    const label='tc'+String(i).padStart(2,'0')+'.borrower';
    statuses.push(await removeOwnedSupplementalActor(await models.User.findOne({email:'ovd.'+label+'@p2p.local'}).lean(),label,25000000));
  }
  statuses.push(await removeOwnedSupplementalActor(await models.User.findOne({email:'ovd.investor@p2p.local'}).lean(),'investor',300000000));
  state.supersededActorCleanup=statuses;persist();
  const leftovers=await models.User.find({phoneNumber:/^\+8498810/}).select('email phoneNumber').lean();
  assert.equal(leftovers.length,0,'Unexpected OVD test phones remain');
}
async function fixtureProduct() {
  const all=await provider('/loanproducts');
  let p=all.find(x=>x.name==='OVD-TC Actual 365');
  if(!p) {
    const r=await provider('/loanproducts','POST',{name:'OVD-TC Actual 365',shortName:'OVDT',description:'OVD-TC local benchmark only; preserves existing P2P product configurations',currencyCode:'VND',digitsAfterDecimal:0,inMultiplesOf:1,principal:12000000,minPrincipal:12000000,maxPrincipal:12000000,numberOfRepayments:12,minNumberOfRepayments:12,maxNumberOfRepayments:12,repaymentEvery:1,repaymentFrequencyType:2,interestRatePerPeriod:1.5,minInterestRatePerPeriod:1.5,maxInterestRatePerPeriod:1.5,interestRateFrequencyType:2,interestType:0,interestCalculationPeriodType:0,amortizationType:0,transactionProcessingStrategyCode:'mifos-standard-strategy',multiDisburseLoan:false,isInterestRecalculationEnabled:false,graceOnArrearsAgeing:0,overdueDaysForNPA:90,daysInYearType:365,daysInMonthType:1,accountingRule:1,locale:'en',dateFormat:'yyyy-MM-dd'});
    p=await provider('/loanproducts/'+r.resourceId);
  }
  assert(p.daysInYearType.id===365&&p.daysInMonthType.id===1&&p.interestRatePerPeriod===1.5&&p.transactionProcessingStrategyCode==='mifos-standard-strategy','Isolated test product drift');
  state.productId=p.id;persist();return p;
}
function disbursement(i) {
  const a=day(anchor),ten=addDays(a,-10);
  if([1,7].includes(i))return months(a,-12);
  if(i===10)return months(ten,-12);
  if([8,9].includes(i))return months(addDays(a,-100),-3);
  if([3,16].includes(i))return months(ten,-4);
  if(i===20)return months(addDays(a,-1),-3);
  return months(ten,-3);
}
async function createFixture(i,borrower,investor,product,policy) {
  const scenarioCode=code(i),loanId=stable('loan',scenarioCode),d=disbursement(i),entry={scenarioCode,loanId,borrowerEmail:borrower.email,borrowerPhone:borrower.phone,borrowerId:borrower.id,investorEmail:investor.email,investorPhone:investor.phone,investorId:investor.id,fineractClientId:borrower.clientId};state.loans.push(entry);persist();
  // Seed-only controlled fixture path: do not weaken or call the production
  // concurrency reservation for historical scenario materialization.
  const capacity={mode:'SEED_ONLY_CONTROLLED_FIXTURE',productionPolicyUnchanged:true};
  const submittedAt=addDays(d,-2),approvedAt=addDays(d,-1);
  const created=await provider('/loans','POST',{clientId:borrower.clientId,productId:product.id,principal:12000000,loanTermFrequency:12,loanTermFrequencyType:2,loanType:'individual',numberOfRepayments:12,repaymentEvery:1,repaymentFrequencyType:2,interestRatePerPeriod:1.5,interestRateFrequencyType:2,amortizationType:product.amortizationType.id,interestType:product.interestType.id,interestCalculationPeriodType:0,transactionProcessingStrategyCode:product.transactionProcessingStrategyCode,expectedDisbursementDate:iso(d),submittedOnDate:iso(submittedAt),externalId:scenarioCode,dateFormat:'yyyy-MM-dd',locale:'en'});
  entry.fineractLoanId=created.loanId||created.resourceId;persist();
  await provider('/loans/'+entry.fineractLoanId+'?command=approve','POST',{approvedOnDate:iso(approvedAt),expectedDisbursementDate:iso(d),approvedLoanAmount:12000000,dateFormat:'yyyy-MM-dd',locale:'en'});
  await provider('/loans/'+entry.fineractLoanId+'?command=disburse','POST',{actualDisbursementDate:iso(d),dateFormat:'yyyy-MM-dd',locale:'en',externalId:scenarioCode+':disbursement'});
  const core=await provider('/loans/'+entry.fineractLoanId+'?associations=all');
  assert(core.daysInYearType?.id===365&&core.daysInMonthType?.id===1,'Provider did not accept actual/365');
  const preview={loanId,currency:'VND',amount:12000000,annualInterestRate:18,termMonths:12,numberOfRepayments:12,repaymentFrequencyType:'MONTHLY',repaymentEvery:1,disbursementDate:iso(d),installments:core.repaymentSchedule.periods.filter(p=>p.period>0).map(p=>({installmentNumber:p.period,dueDate:iso(coreDate(p.dueDate)),principal:p.principalDue,interest:p.interestDue,total:p.totalDueForPeriod})),totalInterest:core.repaymentSchedule.totalInterestCharged,totalRepayment:core.repaymentSchedule.totalRepaymentExpected};
  await models.Loan.create({createdAt:submittedAt,submittedAt,approvedAt,fundingStartedAt:approvedAt,fundedAt:d,id:loanId,referenceCode:scenarioCode,demoCase:scenarioCode,purpose:scenarioCode+' — '+titles[i-1],borrowerId:borrower.id,amount:money(12000000),fundedAmount:money(12000000),outstandingPrincipal:money(12000000),annualInterestRate:money(18),acceptedInterestRatePerPeriod:money(1.5),termMonths:12,loanProductId:product.id,repaymentType:'INSTALLMENT',status:'FUNDED',receivingAccountId:String(borrower.accountId),expectedDisbursementDate:d,actualDisbursementDate:d,disbursedAt:d,acceptedRepaymentPreview:preview,currency:'VND',expectedNumberOfRepayments:12,productRepaymentEvery:1,productRepaymentFrequencyType:'repaymentFrequency.periodFrequencyType.months',fineractLoanId:String(core.id),fineractLoanAccountNo:core.accountNo,fineractProvisioningStatus:'PROVISIONED',fineractDisbursementStatus:'DISBURSED',overduePolicySnapshot:policy,overdueAccrualEffectiveAt:d,penaltyRuleVersion:policy.tierRuleVersion,legalPolicyVersion:policy.legalPolicyVersion});
  const investment=await models.Investment.create({id:stable('inv',scenarioCode),referenceCode:scenarioCode+'-INV',investorId:investor.id,borrowerId:borrower.id,loanId,amount:money(12000000),principalReturned:money(0),interestReceived:money(0),totalReceived:money(0),status:'ACTIVE',sourceSavingsAccountId:String(investor.accountId),fundingPath:'CUSTODY',fundingIdempotencyKey:scenarioCode+':funding',origin:'MANUAL'});
  const custody=services.fineract.getSettlementSavingsAccountId();
  await transfer(scenarioCode+':funding',loanId,investor.accountId,custody,12000000,'INVESTMENT_FUNDING');
  const fundingMovement=await models.FinancialMovement.findOne({idempotencyKey:scenarioCode+':funding'});
  await models.Investment.updateOne({id:investment.id},{$set:{fundingMovementId:fundingMovement.id}});
  await transfer(scenarioCode+':payout',loanId,custody,borrower.accountId,12000000,'BORROWER_DISBURSEMENT',borrower.id);
  await models.Loan.updateOne({id:loanId},{$set:{status:'ACTIVE',activatedAt:d,disbursementStatus:'COMPLETED',fineractPayoutStatus:'COMPLETED'}});
  const ctrId=stable('ctr',scenarioCode),pdfApi=load('modules/contract/loan-application-contract-pdf');
  const terms={...preview,expectedDisbursementDate:iso(d),platformFee:0,previewFingerprint:hash(preview),purpose:scenarioCode,repaymentSchedule:preview.installments};
  const pdf=pdfApi.renderLoanApplicationContractPdf({borrower:{fullName:borrower.name,dateOfBirth:null,phoneNumber:null,citizenIdMasked:null},contractId:ctrId,generatedAt:d,loanId,terms,version:1});
  const documentHash=pdfApi.sha256ContractPdf(pdf),objectKey='OVD-TC/'+scenarioCode+'/contract.pdf';
  await services.storage.uploadLoanContractPdf({body:pdf,documentHash,loanId,objectKey,version:1});
  await models.Contract.create({id:ctrId,referenceCode:scenarioCode+'-HD',userId:borrower.id,loanId,type:'LOAN',scope:'FUNDED',version:1,status:'PENDING',termsSnapshot:terms,identitySnapshot:{userId:borrower.id,fullName:borrower.name},documentHash,documentObjectKey:objectKey,documentMimeType:'application/pdf',documentSizeBytes:pdf.length,generatedAt:d});
  return {entry,borrower,investor,investmentId:investment.id,capacity,preview,events:[]};
}
async function sync(f,date) {
  return clockAt(date,()=>services.loan.syncLoanServicing(f.entry.loanId,{recalculateDebt:false}));
}
async function repay(f,date,amount,label) {
  const id=f.entry.fineractLoanId,key=f.entry.scenarioCode+':repayment:'+label;
  const result=await provider('/loans/'+id+'/transactions?command=repayment','POST',{transactionDate:iso(date),transactionAmount:Math.round(amount),externalId:key,dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1});
  const tx=await provider('/loans/'+id+'/transactions/'+(result.resourceId||result.transactionId));
  const principal=num(tx.principalPortion),interest=num(tx.interestPortion),penalty=num(tx.penaltyChargesPortion),fee=num(tx.feeChargesPortion);
  await transfer(key,f.entry.loanId,f.borrower.accountId,services.fineract.getSettlementSavingsAccountId(),Math.round(amount),'BORROWER_REPAYMENT');
  const movement=await models.FinancialMovement.findOne({idempotencyKey:key});
  const p=await models.Payment.create({id:stable('pay',key+':'+state.currentRun),referenceCode:key,userId:f.borrower.id,loanId:f.entry.loanId,type:'REPAYMENT',status:'COMPLETED',amount:money(Math.round(amount)),principalAmount:money(principal),interestAmount:money(interest),penaltyAmount:money(penalty),feeAmount:money(fee),createdAt:date,completedAt:date,sourceSavingsAccountId:String(f.borrower.accountId),fineractRepaymentTransactionId:String(tx.id),providerTransactionId:String(tx.id),financialMovementId:movement.id,idempotencyKey:key,clientIdempotencyKey:key,allocationStatus:'PENDING'});
  await clockAt(day(anchor),()=>services.allocator.allocateForRepayment(p));
  f.events.push({date:iso(date),amount:Math.round(amount),principal,interest,penalty,fee,transactionId:tx.id,label});
  return tx;
}
const periods = core => core.repaymentSchedule.periods.filter(p=>p.period>0);
async function arrange(f,i) {
  let core=await provider('/loans/'+f.entry.fineractLoanId+'?associations=all'),ps=periods(core);
  f.initialSchedule=JSON.parse(JSON.stringify(ps));
  if(i===1)for(const p of ps)await repay(f,coreDate(p.dueDate),p.principalDue+p.interestDue,'ontime-'+p.period);
  else if(![7,10].includes(i))for(const p of ps.slice(0,2))await repay(f,coreDate(p.dueDate),p.principalDue+p.interestDue,'ontime-'+p.period);
  if([2,4,5,9,13,14,15].includes(i)) {
    const paymentDate=[4,9].includes(i)?addDays(day(anchor),-5):day(anchor);
    await sync(f,paymentDate);
    core=await provider('/loans/'+f.entry.fineractLoanId+'?associations=all');
    f.beforePayment=core;
    const due=periods(core).filter(p=>coreDate(p.dueDate)<=paymentDate);
    const p=periods(core)[2],principal=p.principalDue-(p.principalPaid||0),interest=p.interestDue-(p.interestPaid||0);
    const charges=(await provider('/loans/'+core.id+'/charges')).reduce((s,c)=>s+num(c.amountOutstanding),0);
    let amount=[4,9].includes(i)?400000:i===14?700000:i===5?principal:principal+interest;
    if([2,13,15].includes(i))amount=due.reduce((s,p)=>s+num(p.totalOutstandingForPeriod),0);
    // totalOutstandingForPeriod already includes provider-attached penalty charges.
    if([2,13,15].includes(i)&&amount<principal+interest+charges)amount=principal+interest+charges;
    f.expectedAllocation={paymentAmount:Math.round(amount),principal:Math.min(Math.round(amount),due.reduce((s,p)=>s+p.principalDue-(p.principalPaid||0),0)),rule:'PRINCIPAL_FIRST_THEN_INTEREST',beforePrincipal:principal,beforeInterest:interest};
    f.prePaymentProjection=await services.overdue.project(await models.Loan.findOne({id:f.entry.loanId}),core,paymentDate);
    if(i===13) {
      const probe=await provider('/loans/'+core.id+'/transactions?command=repayment','POST',{transactionDate:iso(paymentDate),transactionAmount:1,externalId:code(i)+':allocation-probe',dateFormat:'yyyy-MM-dd',locale:'en'});
      const tx=await provider('/loans/'+core.id+'/transactions/'+probe.resourceId);
      f.allocationProbe={amount:1,expectedPrincipal:1,actualPrincipal:num(tx.principalPortion),interest:num(tx.interestPortion),penalty:num(tx.penaltyChargesPortion),fee:num(tx.feeChargesPortion),transactionId:tx.id,diagnosticOnly:true};
      await provider('/loans/'+core.id+'/transactions/'+tx.id,'POST',{transactionDate:iso(paymentDate),transactionAmount:0,dateFormat:'yyyy-MM-dd',locale:'en'});
      f.allocationProbe.reversed=true;
    }
    await repay(f,paymentDate,amount,'scenario');
  }
  await sync(f,day(anchor));
}
// Independent benchmark: separate UTC actual days / 365; no default freeze.
// VND convention: floor combined raw charge per installment; floor principal
// component, assign the residual VND to late interest (same documented rounding).
function benchmark(core,asOf,policy) {
  return periods(core).map(p=>{
    const due=coreDate(p.dueDate),days=Math.max(0,Math.floor((day(iso(asOf))-due)/86400000));
    const principal=Math.max(0,p.principalDue-(p.principalPaid||0)),interest=Math.max(0,p.interestDue-(p.interestPaid||0));
    const rate=Math.min(.18*policy.overduePrincipalRateMultiplier,.27),late=Math.min(policy.lateInterestAnnualRate,.1);
    const rawP=principal*rate*days/365,rawI=interest*late*days/365,total=Math.floor(rawP+rawI),pi=Math.floor(rawP);
    return {installmentNumber:p.period,principalDue:p.principalDue,principalPaid:p.principalPaid||0,principalRemaining:principal,interestDue:p.interestDue,interestPaid:p.interestPaid||0,interestRemaining:interest,dueDate:iso(due),overdueSince:days>0&&(principal+interest)>0?iso(addDays(due,1)):null,daysOverdue:days,inTermRate:.18,overdueRate:rate,lateInterestRate:late,overduePrincipalInterest:pi,lateInterestOnUnpaidInterest:total-pi,rawPrincipalInterest:rawP,rawLateInterest:rawI,totalOverdueCharge:total};
  });
}
async function verify(f,i,policy) {
  const core=await provider('/loans/'+f.entry.fineractLoanId+'?associations=all'),loan=await models.Loan.findOne({id:f.entry.loanId}).lean();
  const actualProjection=await services.overdue.project(loan,core,day(anchor));
  const expected=benchmark(core,day(anchor),policy),checks=[];
  const check=(name,expected,actual,tolerance=1)=>checks.push({name,expected,actual:actual??null,tolerance,result:expected!=null&&actual!=null&&Math.abs(num(expected)-num(actual))<=tolerance?'PASS':'FAIL'});
  check('principal',12000000,core.principal);check('Mongo principal outstanding',core.summary.principalOutstanding,num(loan.outstandingPrincipal));
  check('in-term annual rate',18,core.annualInterestRate,0);
  assert(periods(core).length===12,'Unexpected schedule length');
  let scheduledRemaining=12000000;
  for(const p of periods(core)) {
    const from=coreDate(p.fromDate),due=coreDate(p.dueDate),days=(due-from)/86400000;
    check('ACT/365 normal interest K'+p.period,Math.round(scheduledRemaining*.18*days/365),p.interestDue,1);
    check('principal due K'+p.period,1000000,p.principalDue,0);
    const accepted=f.preview.installments[p.period-1];
    checks.push({name:'due date K'+p.period,expected:accepted.dueDate,actual:iso(due),result:accepted.dueDate===iso(due)?'PASS':'FAIL'});
    scheduledRemaining-=p.principalDue;
  }
  const ledgers=await db.collection('overdue_ledger').find({loanId:loan.id}).toArray(),payments=await models.Payment.find({loanId:loan.id,type:'REPAYMENT'}).lean();
  for(const event of f.events) {
    const local=payments.find(p=>p.fineractRepaymentTransactionId===String(event.transactionId)),tx=core.transactions.find(t=>t.id===event.transactionId);
    check('payment principal '+event.transactionId,tx?num(tx.principalPortion):null,local?num(local.principalAmount):null);check('payment interest '+event.transactionId,tx?num(tx.interestPortion):null,local?num(local.interestAmount):null);
  }
  const relevant=f.prePaymentProjection&&[2,13,15].includes(i)?benchmark(f.beforePayment,day(anchor),policy):expected;
  const projection=f.prePaymentProjection&&[2,13,15].includes(i)?f.prePaymentProjection:actualProjection;
  for(const e of relevant) {
    const a=projection.installments.find(x=>x.installmentNumber===e.installmentNumber);
    check('principal remaining K'+e.installmentNumber,e.principalRemaining,a?.principalRemaining);
    check('interest remaining K'+e.installmentNumber,e.interestRemaining,a?.interestRemaining);
    check('principal interest K'+e.installmentNumber,e.overduePrincipalInterest,a?.overduePrincipalInterest);
    check('late interest K'+e.installmentNumber,e.lateInterestOnUnpaidInterest,a?.lateInterestOnUnpaidInterest);
    check('actual days K'+e.installmentNumber,e.daysOverdue,a?.overdueDays,0);
    check('overdue rate K'+e.installmentNumber,e.overdueRate,a?.annualOverduePrincipalRate,0.000000000001);
    check('late rate K'+e.installmentNumber,e.lateInterestRate,a?.annualLateInterestRate,0.000000000001);
  }
  let calculation=checks.some(x=>x.result==='FAIL')?'FAIL':'PASS',allocation='N/A',notification='N/A',result;
  if(f.expectedAllocation) {
    const event=f.events.find(e=>e.label==='scenario');check('principal-first allocation',f.expectedAllocation.principal,event.principal);allocation=checks.at(-1).result;
  }
  const extra={};
  const providerCharges=await provider('/loans/'+core.id+'/charges');
  let providerConsistency='PASS';
  const useScheduleChargeEvidence=providerCharges.length===0&&num(core.summary.penaltyChargesCharged)>0;
  for(const l of ledgers) {
    if(l.reconciliationError||['PROJECTED','NOT_READY','POSTING'].includes(l.collectionStatus)&&num(l.accruedDelta)>0)providerConsistency='FAIL';
    if(!useScheduleChargeEvidence&&['POSTED','PAID'].includes(l.collectionStatus)) {
      const c=providerCharges.find(c=>String(c.id)===String(l.fineractChargeId));
      check('ledger posted charge '+l.installmentNumber,num(l.postedAmount),c?.amount,1);
      check('ledger outstanding charge '+l.installmentNumber,num(l.outstandingAmount),c?.amountOutstanding,1);
      if(checks.slice(-2).some(c=>c.result==='FAIL'))providerConsistency='FAIL';
    }
  }
  if(useScheduleChargeEvidence) {
    // A selected-currency join can hide VND charges from /charges. The real
    // repayment schedule and summary still expose booked/paid charge amounts.
    // Use those independent provider values, never substitute the local ledger.
    for(const p of periods(core)) {
      const rows=ledgers.filter(l=>l.installmentNumber===p.period&&['POSTED','PAID'].includes(l.collectionStatus));
      check('ledger posted charges K'+p.period,rows.reduce((s,l)=>s+num(l.postedAmount),0),num(p.penaltyChargesDue),1);
      check('ledger outstanding charges K'+p.period,rows.reduce((s,l)=>s+num(l.outstandingAmount),0),Math.max(0,num(p.penaltyChargesDue)-num(p.penaltyChargesPaid)),1);
      if(checks.slice(-2).some(c=>c.result==='FAIL'))providerConsistency='FAIL';
    }
    extra.chargeEvidenceSource='REAL_FINERACT_REPAYMENT_SCHEDULE_AND_SUMMARY';
    extra.chargeApiVisibility='FAIL: missing selected VND currency; charge-ID lookup unavailable';
  } else extra.chargeEvidenceSource='REAL_FINERACT_CHARGE_API';
  extra.providerCharges=providerCharges;
  extra.providerDiagnostics=state.providerDiagnostics;
  if(f.allocationProbe) {extra.allocationProbe=f.allocationProbe;allocation=f.allocationProbe.actualPrincipal===1?'PASS':'FAIL';}
  if(f.expectedAllocation) {
    const before=periods(f.beforePayment)[2],after=expected[2];
    extra.benchmarkPostPaymentState={principalRemaining:Math.max(0,before.principalDue-(before.principalPaid||0)-f.expectedAllocation.principal),interestRemaining:Math.max(0,before.interestDue-(before.interestPaid||0)-Math.max(0,f.expectedAllocation.paymentAmount-f.expectedAllocation.principal))};
    check('benchmark post-payment principal',extra.benchmarkPostPaymentState.principalRemaining,after.principalRemaining,0);
    check('benchmark post-payment interest',extra.benchmarkPostPaymentState.interestRemaining,after.interestRemaining,0);
    if(checks.slice(-2).some(x=>x.result==='FAIL'))calculation='FAIL';
  }
  if([11,12].includes(i)) {extra.blocker='Project implements funding deadline extension only; no approved/rejected repayment extension workflow found. Base real loan created; request/decision not fabricated.';result='BLOCKED';}
  if(i===5) {const third=expected[2];extra.requestedState={principalRemaining:0,interestRemaining:'>0'};extra.actualState=third;if(third.principalRemaining!==0||third.interestRemaining<=0)calculation='FAIL';}
  if([4,9].includes(i)) {
    // Piecewise verifier: charges earned before payment remain earned; only
    // the provider-observed remaining base accrues during subsequent days.
    const event=f.events.find(e=>e.label==='scenario'),before=benchmark(f.beforePayment,day(event.date),policy);
    extra.piecewiseExpected=expected.map((e,k)=>{const b=before[k],incrementDays=e.daysOverdue-b.daysOverdue,rawP=b.rawPrincipalInterest+e.principalRemaining*e.overdueRate*incrementDays/365,rawI=b.rawLateInterest+e.interestRemaining*e.lateInterestRate*incrementDays/365;return {...e,overduePrincipalInterest:Math.floor(rawP),lateInterestOnUnpaidInterest:Math.floor(rawP+rawI)-Math.floor(rawP)};});
    // Replace naive remaining-base checks with piecewise independent evidence.
    for(const c of checks)if(/^(principal interest|late interest)/.test(c.name)) {const k=Number(c.name.match(/K(\d+)/)[1])-1,e=extra.piecewiseExpected[k];c.expected=c.name.startsWith('principal interest')?e.overduePrincipalInterest:e.lateInterestOnUnpaidInterest;c.result=Math.abs(c.expected-num(c.actual))<=1?'PASS':'FAIL';}
    calculation=checks.filter(c=>!c.name.startsWith('principal-first')).some(c=>c.result==='FAIL')?'FAIL':'PASS';
  }
  if([17,18].includes(i)) {
    const attempted={...policy,...(i===17?{overduePrincipalRateMultiplier:2}:{lateInterestAnnualRate:.15})};
    extra.rateAttempt=i===17?{inTermRate:.18,multiplier:2,requestedAnnualRate:.36,allowedAnnualRate:.27}:{requestedAnnualRate:.15,allowedAnnualRate:.1};
    let normalized;
    try{normalized=services.policy.normalize(attempted);extra.validation='ACCEPTED'}catch(e){if(e.code!==load('common/constants/error-code.constant').ErrorCode.VALIDATION_ERROR)throw e;extra.validation='REJECTED';extra.reason=e.getResponse().message;}
    if(normalized) {
      const p=periods(core)[2];
      const actual=load('modules/loan/overdue-calculator').calculateOverdueInstallment({installmentNumber:3,dueDate:coreDate(p.dueDate),principalDue:p.principalDue,interestDue:p.interestDue,principalPaid:p.principalPaid||0,interestPaid:p.interestPaid||0},18,{...policy,...normalized},day(anchor));
      extra.isolatedEffectiveRate=i===17?actual.annualOverduePrincipalRate:actual.annualLateInterestRate;
      extra.rateLimit=i===17?.27:.1;
      if(extra.isolatedEffectiveRate>extra.rateLimit+Number.EPSILON)calculation='FAIL';
    }
  }
  if(i===16||i===3)extra.numerical={actualAges:expected.slice(2,4).map(x=>x.daysOverdue),correctSeparate:expected.slice(2,4).reduce((s,x)=>s+x.rawPrincipalInterest,0),incorrectMerged:expected.slice(2,4).reduce((s,x)=>s+x.principalRemaining,0)*.27*expected[2].daysOverdue/365};
  if(i===19) {
    const p=periods(core)[2],normalStart=coreDate(p.fromDate),normalEnd=coreDate(p.dueDate),overdueStart=normalEnd,overdueEnd=day(anchor);
    extra.intervalAudit={normalInterestInterval:[iso(normalStart),iso(normalEnd)],overdueInterestInterval:[iso(overdueStart),iso(overdueEnd)],intervalConvention:'[start,end)',overlapDays:Math.max(0,(Math.min(+normalEnd,+overdueEnd)-Math.max(+normalStart,+overdueStart))/86400000),evidence:'Fineract contractual period boundaries; no daily per-principal accrual trace exposed',result:'UNVERIFIED'};result='UNVERIFIED';
  }
  if(i===20) {const notifications=await db.collection('notifications').find({'data.loanId':loan.id}).toArray();extra.notifications=notifications;notification=notifications.some(n=>n.data?.overduePrincipal!=null&&(n.data.overdueSince||n.data.transferredToOverdueAt)&&n.data.overduePrincipalInterestRate!=null)?'PASS':'FAIL';}
  if([2,15].includes(i)) {extra.futureProjection=await services.overdue.project(loan,core,addDays(day(anchor),1)); const third=extra.futureProjection.installments.find(x=>x.installmentNumber===3);extra.cure={principalRemaining:expected[2].principalRemaining,interestRemaining:expected[2].interestRemaining,nextDayThirdCharge:third?.accruedAmount,remainingOverdueCharges:actualProjection.remainingOverdueCharges};if(expected[2].principalRemaining||expected[2].interestRemaining||i===15&&actualProjection.remainingOverdueCharges!==0)calculation='FAIL';}
  if([8,9,10,7].includes(i)) {const future=await services.overdue.project(loan,core,addDays(day(anchor),1));extra.postDefault={status:loan.repaymentStatus,dpd:loan.overdueDays,current:actualProjection.installments.reduce((s,x)=>s+x.accruedAmount,0),future:future.installments.reduce((s,x)=>s+x.accruedAmount,0)};if(loan.repaymentStatus==='DEFAULTED'&&future.installments.reduce((s,x)=>s+x.accruedAmount,0)<=actualProjection.installments.reduce((s,x)=>s+x.accruedAmount,0))calculation='FAIL';}
  const sumCharge=rows=>rows.reduce((s,e)=>s+e.overduePrincipalInterest+e.lateInterestOnUnpaidInterest,0);
  const accruedExpected=extra.piecewiseExpected?sumCharge(extra.piecewiseExpected):f.beforePayment?sumCharge(benchmark(f.beforePayment,day(f.events.find(e=>e.label==='scenario').date),policy)):sumCharge(expected);
  const paidOverdue=core.transactions.filter(t=>t.type?.repayment&&!t.manuallyReversed).reduce((s,t)=>s+num(t.penaltyChargesPortion),0);
  const totalObligation=periods(core).reduce((s,p)=>s+p.principalDue-(p.principalPaid||0)+p.interestDue-(p.interestPaid||0),0)+Math.max(0,accruedExpected-paidOverdue);
  extra.totalObligationComparison={expected:totalObligation,provider:num(core.summary.totalOutstanding),localProjection:num(core.summary.principalOutstanding)+num(core.summary.interestOutstanding)+actualProjection.remainingOverdueCharges,roundingTolerance:periods(core).length,explanation:'Schedule principal/normal interest plus independently earned overdue components minus provider-confirmed collected penalty; max 1 VND rounding per installment'};
  check('total provider obligation',totalObligation,core.summary.totalOutstanding,periods(core).length);
  check('total local obligation',totalObligation,extra.totalObligationComparison.localProjection,periods(core).length);
  if(checks.filter(c=>! /^(principal-first|ledger|payment|Mongo)/.test(c.name)).some(c=>c.result==='FAIL'))calculation='FAIL';
  result=result||(calculation==='FAIL'||allocation==='FAIL'||notification==='FAIL'||providerConsistency==='FAIL'?'FAIL':'PASS');
  return {...f.entry,scenarioTitle:titles[i-1],scenarioDescription:descriptions[i-1],expectedResult:descriptions[i-1],anchorDate:anchor,contractId:stable('ctr',code(i)),contractSignatureStatus:'UNSIGNED_TEST_PDF',principal:12000000,termMonths:12,inTermRate:.18,capacityBeforeSeed:f.capacity,expected:{installments:relevant,postPaymentState:extra.benchmarkPostPaymentState||null,allocation:f.expectedAllocation||null,totalNormalInterest:core.repaymentSchedule.totalInterestCharged,totalOverduePrincipalInterest:relevant.reduce((s,e)=>s+e.overduePrincipalInterest,0),totalLateInterest:relevant.reduce((s,e)=>s+e.lateInterestOnUnpaidInterest,0),totalObligation},actual:{status:loan.status,repaymentStatus:loan.repaymentStatus,overdueDays:loan.overdueDays,summary:core.summary,maturityDate:core.timeline?.expectedMaturityDate,dayCount:{daysInYear:core.daysInYearType,daysInMonth:core.daysInMonthType},schedule:periods(core),transactions:core.transactions,charges:core.charges,projection:actualProjection,ledger:ledgers,payments:f.events,checks,...extra},dimensions:{Mongo:checks.some(c=>/^(Mongo|payment principal|payment interest|ledger)/.test(c.name)&&c.result==='FAIL')?'FAIL':'PASS',Fineract:providerConsistency,Calculation:calculation,Allocation:allocation,Notification:notification},result};
}
async function inventory() {
  const ids=state.loans.map(l=>l.loanId),out={};
  for(const n of ['loans','contracts','investments','financial_movements','payments','overdue_ledger'])out[n]=await db.collection(n).countDocuments(n==='loans'?{purpose:{$regex:'^OVD-TC-\\d{2}(?:\\s|$)'}}:{loanId:{$in:ids}});
  const list=await providerList('/loans');out.fineractLoans=list.filter(l=>/^OVD-TC-\d{2}$/.test(l.externalId||'')).length;
  assert(out.loans===20&&out.contracts===20&&out.investments===20&&out.fineractLoans===20,'Dataset counts '+JSON.stringify(out));
  for(const n of ['contracts','investments']) {const duplicates=await db.collection(n).aggregate([{$match:{loanId:{$in:ids}}},{$group:{_id:'$loanId',count:{$sum:1}}},{$match:{count:{$ne:1}}}]).toArray();assert(!duplicates.length,'Duplicate '+n);}
  const movements=await models.FinancialMovement.find({loanId:{$in:ids}}).lean();
  const physical=await providerList('/accounttransfers');
  for(const m of movements)assert(m.status==='COMPLETED'&&physical.some(t=>!t.reversed&&t.transferDescription===m.providerExternalReference&&Number(t.fromAccount?.id)===Number(m.fromSavingsAccountId)&&Number(t.toAccount?.id)===Number(m.toSavingsAccountId)&&t.transferAmount===num(m.amount)),'Missing real provider movement '+m.idempotencyKey);
  out.realProviderMovements=movements.length;
  const duplicateMovements=await models.FinancialMovement.aggregate([{$match:{loanId:{$in:ids}}},{$group:{_id:'$idempotencyKey',count:{$sum:1}}},{$match:{count:{$gt:1}}}]);assert(!duplicateMovements.length,'Duplicate movements');
  out.duplicates='PASS';return out;
}
async function protectedInventory() {
  const loanIds=titles.map((_,i)=>stable('loan',code(i+1))),canonical=await models.User.find({email:{$in:[CANONICAL_BORROWER.email,CANONICAL_INVESTOR.email]}}).select('id').lean(),actorIds=[...canonical.map(x=>x.id),stable('usr','investor'),...titles.map((_,i)=>stable('usr','tc'+String(i+1).padStart(2,'0')+'.borrower'))];
  const owned={$or:[{id:{$in:[...loanIds,...actorIds,...titles.flatMap((_,i)=>[stable('inv',code(i+1)),stable('ctr',code(i+1))])]}},{loanId:{$in:loanIds}},{userId:{$in:actorIds}},{borrowerId:{$in:actorIds}},{investorId:{$in:actorIds}},{'data.loanId':{$in:loanIds}},{'metadata.loanId':{$in:loanIds}},{targetId:{$in:[...loanIds,...actorIds]}}]};
  const result={};
  for(const {name} of await db.listCollections().toArray())if(!name.startsWith('system.'))result[name]=hash(await db.collection(name).find({$nor:[owned]}).sort({_id:1}).toArray());
  result.providerProducts=hash((await provider('/loanproducts')).filter(p=>p.name!=='OVD-TC Actual 365'));
  const foreignUsers=await models.User.find({id:{$nin:actorIds}}).select('id').lean();
  const foreignAccounts=await db.collection('savings_accounts').find({userId:{$in:foreignUsers.map(u=>u.id)}}).toArray();
  result.canonicalBalances=[];
  for(const account of foreignAccounts) {const c=await provider('/savingsaccounts/'+account.fineractSavingsAccountId);result.canonicalBalances.push({id:account.fineractSavingsAccountId,balance:c.summary.availableBalance??c.summary.accountBalance});}
  return result;
}
async function main() {
  guard();console.log('SCENARIO AS-OF DATE: '+anchor);
  if(fs.existsSync(lockPath)) {
    const pid=Number(fs.readFileSync(lockPath,'utf8'));let alive=true;
    try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH')alive=false;else throw e}
    assert(!alive,'Another overdue seed is running');fs.unlinkSync(lockPath);
  }
  const lock=fs.openSync(lockPath,'wx');fs.writeSync(lock,String(process.pid));fs.closeSync(lock);lockOwned=true;
  const net=require('node:net');await new Promise((resolve,reject)=>{const s=net.connect(3000,'127.0.0.1');s.once('connect',()=>{s.destroy();reject(new Error('Stop local backend on port 3000 before seeding; background workers would change deterministic fixtures.'))});s.once('error',resolve)});
  await context();
  const canonicalBorrower=await canonicalActor(CANONICAL_BORROWER),canonicalInvestor=await canonicalActor(CANONICAL_INVESTOR);
  const earliestDisbursement=iso(addDays(new RealDate(Math.min(...Array.from({length:20},(_,i)=>disbursement(i+1).getTime()))),-2));
  if(day(canonicalBorrower.activatedOnDate)>day(earliestDisbursement)) {
    throw new Error('PREFLIGHT BLOCKED before any cleanup or funding: canonical borrower Fineract client '+canonicalBorrower.clientId+' activated '+canonicalBorrower.activatedOnDate+'; OVD-TC requires historical loans beginning '+earliestDisbursement+'. Fineract rejects loan submission before client activation. Resolve the local Fineract activation-date constraint before rerunning.');
  }
  const protectedBefore=await protectedInventory();
  const foreignBefore=await models.Loan.find({purpose:{$not:/^OVD-TC-\d{2}(?:\s|$)/}}).lean();
  const settingsBefore=hash(await db.collection('system_settings').find({}).sort({_id:1}).toArray());
  await preflightSupersededActors();
  await cleanup();
  state.currentRun=crypto.randomUUID();persist();
  const borrowerOpeningBalance=Number((await provider('/savingsaccounts/'+canonicalBorrower.accountId)).summary?.availableBalance??0);
  const investorOpeningBalance=Number((await provider('/savingsaccounts/'+canonicalInvestor.accountId)).summary?.availableBalance??0);
  const requiredGrossFunding=20*12000000,investorTopUp=Math.max(0,requiredGrossFunding-investorOpeningBalance);
  if(investorTopUp>0) await provider('/savingsaccounts/'+canonicalInvestor.accountId+'/transactions?command=deposit','POST',{transactionDate:anchor,transactionAmount:investorTopUp,dateFormat:'yyyy-MM-dd',locale:'en',paymentTypeId:1,checkNumber:'OVD-TC-INVESTOR-TOPUP'});
  const investorFundedBalance=Number((await provider('/savingsaccounts/'+canonicalInvestor.accountId)).summary?.availableBalance??0);
  assert(investorFundedBalance>=requiredGrossFunding,'Canonical investor balance insufficient for gross funding; negative balance prevented');
  state.canonicalActors={borrower:{email:canonicalBorrower.email,phone:canonicalBorrower.phone,storedPhone:canonicalBorrower.storedPhone,userId:canonicalBorrower.id,fineractClientId:canonicalBorrower.clientId,savingsAccountId:canonicalBorrower.accountId},investor:{email:canonicalInvestor.email,phone:canonicalInvestor.phone,storedPhone:canonicalInvestor.storedPhone,userId:canonicalInvestor.id,fineractClientId:canonicalInvestor.clientId,savingsAccountId:canonicalInvestor.accountId}};
  state.investorFundingPlan={openingBalance:investorOpeningBalance,totalFunding:requiredGrossFunding,topUp:investorTopUp,fundedBalanceBeforeFunding:investorFundedBalance};persist();
  const currencies=await provider('/currencies');state.providerDiagnostics={selectedCurrencies:currencies.selectedCurrencyOptions?.map(c=>c.code)||[],vndChargeReadSupported:Boolean(currencies.selectedCurrencyOptions?.some(c=>c.code==='VND')),reason:'LoanChargeReadPlatformServiceImpl joins m_organisation_currency; missing VND makes existing VND charges invisible through the charge API'};persist();
  const globalPolicy=await services.policy.getOverdueConfiguration();
  // Isolated, explicit fixture terms: benchmark rates and no grace. Preserve
  // production default-stop switches, penalty base and tiers to expose mismatches.
  const policy={...globalPolicy,overduePrincipalRateMultiplier:1.5,gracePeriodDays:0,penaltyStartAfterDays:1,tierRuleVersion:'OVD-TC:benchmark:'+globalPolicy.tierRuleVersion};
  state.globalPolicy=globalPolicy;state.fixturePolicy=policy;persist();
  const product=await fixtureProduct(),investor=canonicalInvestor,borrower=canonicalBorrower,results=[];
  for(let i=1;i<=20;i++) {
    console.log('\nCreating '+code(i)+' — '+titles[i-1]);
    const f=await createFixture(i,borrower,investor,product,policy);
    await arrange(f,i);const result=await verify(f,i,policy);results.push(result);fs.writeFileSync(manifestPath,JSON.stringify(results,null,2));
    console.log(JSON.stringify({case:code(i),loanId:f.entry.loanId,fineractLoanId:f.entry.fineractLoanId,borrower:borrower.email,principal:result.principal,term:result.termMonths,inTermRate:result.inTermRate,anchorDate:anchor,description:result.scenarioDescription,expected:result.expected,actual:{status:result.actual.status,repaymentStatus:result.actual.repaymentStatus,schedule:result.actual.schedule,projection:result.actual.projection,payments:result.actual.payments,failedChecks:result.actual.checks.filter(c=>c.result==='FAIL')},result:result.result}));
  }
  const counts=await inventory();assert.equal(hash(foreignBefore),hash(await models.Loan.find({purpose:{$not:/^OVD-TC-\d{2}(?:\s|$)/}}).lean()),'Foreign loans changed');assert.equal(settingsBefore,hash(await db.collection('system_settings').find({}).sort({_id:1}).toArray()),'Global settings changed');
  const ownershipLoans=await models.Loan.find({purpose:/^OVD-TC-\d{2}(?:\s|$)/}).select('id borrowerId fineractLoanId referenceCode purpose status').lean();
  const ownershipInvestments=await models.Investment.find({loanId:{$in:ownershipLoans.map(x=>x.id)}}).select('investorId loanId').lean();
  assert.equal(ownershipLoans.length,20);assert.deepEqual([...new Set(ownershipLoans.map(x=>x.borrowerId))],[canonicalBorrower.id]);
  assert(ownershipLoans.every(x=>/^OVD-TC-\d{2}$/.test(x.referenceCode)&&String(x.purpose).startsWith(x.referenceCode+' — ')),'Mobile-facing loan title does not identify its testcase');
  assert.equal(ownershipInvestments.length,20);assert.deepEqual([...new Set(ownershipInvestments.map(x=>x.investorId))],[canonicalInvestor.id]);
  const providerCores=[];for(const l of ownershipLoans){const c=await provider('/loans/'+l.fineractLoanId+'?associations=all');assert.equal(Number(c.clientId),canonicalBorrower.clientId,'Fineract client ownership mismatch '+l.id);assert.equal(Number(c.principal),12000000);assert.equal(periods(c).length,12);providerCores.push(c);}
  assert.equal(new Set(providerCores.map(c=>Number(c.clientId))).size,1);
  const capacity=await services.capacity.getBorrowingCapacity(canonicalBorrower.id);
  const statuses=ownershipLoans.map(x=>x.status),outstandingPrincipal=providerCores.reduce((sum,c)=>sum+Number(c.summary?.principalOutstanding||0),0);
  const stateCounts={active:statuses.filter(x=>x==='ACTIVE').length,overdue:statuses.filter(x=>x==='OVERDUE').length,defaulted:statuses.filter(x=>x==='DEFAULTED').length,closedOrRepaid:statuses.filter(x=>['REPAID','CLOSED','PAID'].includes(x)).length};
  assert.equal(capacity.outstandingExposure,outstandingPrincipal,'Borrower capacity double-counts historical principal or differs from live Fineract');
  assert.equal(capacity.usedExposure,capacity.outstandingExposure+capacity.reservedExposure,'Capacity used exposure does not reconcile');
  counts.actorOwnership='PASS';counts.borrowerDistinct=1;counts.investorDistinct=1;counts.fineractClientDistinct=1;counts.loanStates={total:20,...stateCounts,outstandingPrincipal};counts.capacity={usedExposure:capacity.usedExposure,availableCapacity:capacity.availableBorrowingLimit,reservedExposure:capacity.reservedExposure,totalBorrowingLimit:capacity.totalBorrowingLimit,activeLoanCount:capacity.activeLoanCount};
  const investorFinal=Number((await provider('/savingsaccounts/'+canonicalInvestor.accountId)).summary?.availableBalance??0),borrowerFinal=Number((await provider('/savingsaccounts/'+canonicalBorrower.accountId)).summary?.availableBalance??0);
  const fixtureMovements=await models.FinancialMovement.find({loanId:{$in:ownershipLoans.map(x=>x.id)},status:'COMPLETED'}).lean();
  const sumType=type=>fixtureMovements.filter(x=>x.type===type).reduce((sum,x)=>sum+num(x.amount),0);
  const grossFunding=sumType('INVESTMENT_FUNDING'),repaymentsReturned=sumType('INVESTOR_RETURN'),borrowerRepayments=sumType('BORROWER_REPAYMENT'),borrowerPayouts=sumType('BORROWER_DISBURSEMENT');
  assert.equal(grossFunding,requiredGrossFunding,'Gross funding differs from audited funding requirement');
  assert(Math.abs(investorFinal-(investorOpeningBalance+investorTopUp-grossFunding+repaymentsReturned))<=1,'Investor final balance does not reconcile');
  assert(Math.abs(borrowerFinal-(borrowerOpeningBalance+borrowerPayouts-borrowerRepayments))<=1,'Borrower final balance does not reconcile');
  state.capitalReport={borrower:{openingBalance:borrowerOpeningBalance,payouts:borrowerPayouts,repayments:borrowerRepayments,finalBalance:borrowerFinal},investor:{openingBalance:investorOpeningBalance,topUp:investorTopUp,totalFunding:grossFunding,repaymentsReturned,finalBalance:investorFinal}};persist();
  const protectedAfter=await protectedInventory();assert.deepEqual(protectedAfter,protectedBefore,'Foreign Mongo data/provider products/canonical balances changed');
  counts.protectedData='PASS';
  const previous=state.runs.filter(r=>r.anchorDate===anchor&&r.fixtureRevision===3&&r.counts.realProviderMovements).at(-1);
  if(previous){for(const name of ['loans','contracts','investments','financial_movements','payments','overdue_ledger','fineractLoans','realProviderMovements'])assert.equal(counts[name],previous.counts[name],'Rerun count changed '+name);counts.sameCountsAsPreviousRun='PASS';}
  const expectedFingerprint=hash(results.map(r=>({scenarioCode:r.scenarioCode,expected:r.expected})));
  if(previous?.expectedFingerprint){assert.equal(expectedFingerprint,previous.expectedFingerprint,'Deterministic expected numbers changed');counts.deterministicExpected='PASS';}
  state.runs.push({fixtureRevision:3,anchorDate:anchor,completedAt:new RealDate().toISOString(),counts,expectedFingerprint,results:Object.fromEntries(['PASS','FAIL','UNVERIFIED','BLOCKED'].map(s=>[s,results.filter(r=>r.result===s).length]))});persist();
  console.table(results.map(r=>({Case:r.scenarioCode,Scenario:r.scenarioTitle,...r.dimensions,Result:r.result})));console.log('TOTAL: 20',JSON.stringify(state.runs.at(-1)));
}
async function verifyApiOnly() {
  const base=process.env.OVERDUE_TEST_API_BASE||'http://127.0.0.1:3000/api/v1';
  async function request(path,token,body) {
    const response=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('LOCAL API '+path+' HTTP '+response.status);
    const json=await response.json();return json.data??json;
  }
  const borrowerPassword=process.env.SEED_BORROWER_PASSWORD||'TestClient123@',investorPassword=process.env.SEED_INVESTOR_PASSWORD||'TestClient123@';
  const borrowerToken=(await request('/auth/login',null,{phoneNumber:CANONICAL_BORROWER.phone,password:borrowerPassword})).accessToken;
  const investorToken=(await request('/auth/login',null,{phoneNumber:CANONICAL_INVESTOR.phone,password:investorPassword})).accessToken;
  assert(borrowerToken&&investorToken,'Canonical login did not return access tokens');
  const borrowerList=await request('/borrower/loans?page=1&limit=50',borrowerToken),borrowerItems=borrowerList.items||[];
  const loanCodes=borrowerItems.map(x=>String(x.purpose||'').match(/^OVD-TC-\d{2}/)?.[0]||x.referenceCode).filter(x=>/^OVD-TC-\d{2}$/.test(String(x||''))).sort();
  assert.equal(loanCodes.length,20,'Borrower API does not expose exactly 20 OVD-TC loans');
  assert.deepEqual(loanCodes,Array.from({length:20},(_,i)=>code(i+1)),'Borrower API test loan codes differ');
  const investorList=await request('/investor/investments?page=1&limit=50',investorToken),investorItems=Array.isArray(investorList)?investorList:investorList.items||[];
  const investorCodes=investorItems.map(x=>x.referenceCode||x.loan?.referenceCode).filter(x=>String(x||'').startsWith('OVD-TC-'));
  assert.equal(investorCodes.length,20,'Investor API does not expose all 20 OVD-TC investments');
  state.apiVerification={borrower:{login:'PASS',phone:CANONICAL_BORROWER.phone,http:200,route:'/borrower/loans?page=1&limit=50',count:loanCodes.length,codes:loanCodes},investor:{login:'PASS',phone:CANONICAL_INVESTOR.phone,http:200,route:'/investor/investments?page=1&limit=50',count:investorCodes.length},verifiedAt:new RealDate().toISOString()};
  fs.writeFileSync(statePath,JSON.stringify(state,null,2));console.log(JSON.stringify(state.apiVerification));
}
async function repairTc02() {
  guard(); await context();
  const entry=state.loans.find(l=>l.scenarioCode==='OVD-TC-02'); assert(entry?.fineractLoanId,'Missing TC02 fixture');
  const borrower=await canonicalActor(CANONICAL_BORROWER),investor=await canonicalActor(CANONICAL_INVESTOR);
  const core=await provider('/loans/'+entry.fineractLoanId+'?associations=all');
  assert.equal(core.externalId,'OVD-TC-02'); assert.equal(core.clientId,borrower.clientId);
  const p=periods(core).find(p=>p.period===3),remaining=num(p.totalOutstandingForPeriod);
  const f={entry,borrower,investor,events:[]};
  if(remaining>0)await repay(f,day(anchor),remaining,'timeline-history-cure');
  await sync(f,day(anchor));
  const after=await provider('/loans/'+entry.fineractLoanId+'?associations=all'),row=periods(after).find(p=>p.period===3);
  assert.equal(num(row.totalOutstandingForPeriod),0); assert.equal(iso(coreDate(row.obligationsMetOnDate)),anchor);
  console.log(JSON.stringify({scenarioCode:'OVD-TC-02',repair:'PASS',remainingBefore:remaining,payments:f.events,period:row}));
}
if(process.argv.includes('--repair-tc02')) repairTc02().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{if(app)await app.close()});
else if(process.argv.includes('--verify-api')) verifyApiOnly().catch(e=>{console.error(e.message);process.exitCode=1});
else main().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{if(app)await app.close();if(lockOwned)fs.unlinkSync(lockPath)});
