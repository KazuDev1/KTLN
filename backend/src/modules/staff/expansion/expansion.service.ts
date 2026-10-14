import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Connection, mongo } from 'mongoose';
import { randomUUID } from 'crypto';
import { FINERACT_CLIENT } from '@integrations/integration.types';
import type { FineractClientApi } from '@integrations/integration.types';
import { StaffAnalyticsService } from '../analytics/staff-analytics.service';
import { AnalyticsQueryDto } from '../analytics/analytics-query.dto';
import {
  CreateSupportDto,
  DocumentDraftDto,
  EditDocumentDraftDto,
  ExpansionQueryDto,
  UpdateSupportDto,
  type SupportStatus,
} from './expansion.dto';
import {
  assertTransition,
  fingerprint,
  maskContact,
  allowedSupportStatuses,
} from './expansion.rules';
import {
  mapStaffLoanProduct,
  mapStaffSavingsProduct,
} from '../dto/staff-financial.dto';
type Document = Record<string, unknown>;
type Filter<T> = mongo.Filter<T & { _id: string }>;
type StoredDocument = Document & {
  _id: string;
  history: Document[];
  id?: string;
  version?: number;
  status?: string;
  createdAt?: Date;
  assigneeId?: string | null;
  customerKind?: string;
};

const safeFields = (fields: string) =>
  Object.fromEntries(
    ['_id', ...fields.split(' ')].map((f) => [f, f === '_id' ? 0 : 1]),
  );
const loanFields =
  'id borrowerId status amount currency fundedAmount reservedFundingAmount outstandingPrincipal loanProductId fineractLoanId fineractStatus disbursementStatus submittedAt fundingOpenedAt fundedAt actualDisbursementDate createdAt';
const paymentFields =
  'id userId loanId investmentId type status amount currency principalAmount interestAmount earlySettlementFeeAmount completedAt createdAt fineractRepaymentTransactionId providerTransactionId repaymentRefunded';
const contractFields =
  'id userId loanId investmentId referenceCode type scope version status generatedAt signedAt createdAt blockchainTxId';
const investmentFields =
  'id investorId loanId status amount currency principalRepaid interestPaid transferOriginId transferredPrincipal refundedAmount createdAt';
const supportFields =
  'id type subject description customerId customerKind loanId status assigneeId version createdAt updatedAt createdBy history';

@Injectable()
export class ExpansionService {
  private providerReads = 0;
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly analytics: StaffAnalyticsService,
    @Inject(FINERACT_CLIENT) private readonly fineract: FineractClientApi,
    private readonly config: ConfigService,
  ) {}
  private async coreRead<T>(
    read: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.config.get('integrations.fineractProvider') !== 'fineract')
      throw new ServiceUnavailableException('REAL_PROVIDER_NOT_CONFIGURED');
    if (this.config.get('integrations.fineractAuthMode', 'basic') !== 'basic')
      throw new ServiceUnavailableException('BOUNDED_OAUTH_READ_UNAVAILABLE');
    if (this.providerReads >= 2)
      throw new ServiceUnavailableException('PROVIDER_READ_BUSY');
    this.providerReads++;
    try {
      return await read(AbortSignal.timeout(5000));
    } finally {
      this.providerReads--;
    }
  }
  private collection(name: string) {
    if (!this.connection.db)
      throw new ServiceUnavailableException('ADMIN_DATABASE_UNAVAILABLE');
    return this.connection.db.collection<StoredDocument>(name);
  }
  async list(
    name: string,
    match: Filter<Document>,
    fields: string,
    query: ExpansionQueryDto,
  ) {
    const collection = this.collection(name);
    const [items, total] = await Promise.all([
      collection
        .find(match, { projection: safeFields(fields), maxTimeMS: 5000 })
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .toArray(),
      collection.countDocuments(match, { maxTimeMS: 5000 }),
    ]);
    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      asOf: new Date().toISOString(),
      source: name,
    };
  }
  async customer(kind: string, id: string) {
    if (!['borrower', 'investor'].includes(kind))
      throw new BadRequestException('INVALID_CUSTOMER_KIND');
    const customer = await this.collection('users').findOne(
      {
        id,
        $or: [
          { roles: kind.toUpperCase() },
          { primaryRole: kind.toUpperCase() },
        ],
      },
      {
        projection: safeFields(
          'id fullName phoneNumber email status ekycStatus createdAt lastLoginAt',
        ),
      },
    );
    if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
    return {
      ...customer,
      phoneNumber: maskContact(customer.phoneNumber),
      email: maskContact(customer.email),
      financialSource: 'LOCAL',
      balance: {
        status: 'UNAVAILABLE',
        value: null,
        reason:
          'No authoritative balance snapshot; mappings do not prove balance.',
      },
    };
  }
  async relations(
    kind: string,
    id: string,
    section: string,
    query: ExpansionQueryDto,
    auditAllowed: boolean,
  ) {
    await this.customer(kind, id);
    if (section === 'financial-summary')
      return this.analytics.customerFinancialSummary(
        id,
        kind as 'borrower' | 'investor',
      );
    const choices: Record<string, [string, Filter<Document>, string]> = {
      loans: ['loans', { borrowerId: id }, loanFields],
      investments: ['investments', { investorId: id }, investmentFields],
      payments: ['payments', { userId: id }, paymentFields],
      contracts: ['contracts', { userId: id }, contractFields],
      savings: [
        'savings_accounts',
        { userId: id },
        'id fineractSavingsAccountId fineractProductId status currency lastSyncedAt createdAt',
      ],
      activity: [
        'audit_logs',
        { $or: [{ actorUserId: id }, { targetId: id }] },
        'id action targetId targetType result createdAt',
      ],
      settlements: [
        'investor_settlement_requests',
        {
          $or: [
            { initiatorInvestorId: id },
            { 'ownershipSnapshot.investorId': id },
          ],
        },
        'id loanId initiatorInvestorId status expiresAt createdAt completedAt',
      ],
      transfers: [
        'investment_transfers',
        { $or: [{ toInvestorId: id }, { fromInvestorId: id }] },
        'id loanId status fromInvestorId toInvestorId principalTransferred transferPrice createdAt effectiveAt',
      ],
    };
    if (
      !choices[section] ||
      (kind === 'borrower' &&
        ['investments', 'settlements', 'transfers'].includes(section)) ||
      (kind === 'investor' && section === 'loans')
    )
      throw new BadRequestException('INVALID_CUSTOMER_SECTION');
    if (section === 'activity' && !auditAllowed)
      throw new ForbiddenException('AUDIT_PERMISSION_REQUIRED');
    const [name, match, fields] = choices[section];
    if (query.status) match.status = query.status;
    return this.list(name, match, fields, query);
  }
  async loanRelations(
    id: string,
    section: string,
    query: ExpansionQueryDto,
    auditAllowed: boolean,
  ) {
    const loan = await this.collection('loans').findOne(
      { id },
      { projection: { _id: 0, id: 1 } },
    );
    if (!loan) throw new NotFoundException('LOAN_NOT_FOUND');
    const choices: Record<string, [string, Filter<Document>, string]> = {
      payments: ['payments', { loanId: id }, paymentFields],
      investors: ['investments', { loanId: id }, investmentFields],
      contracts: ['contracts', { loanId: id }, contractFields],
      documents: [
        'loan_supporting_documents',
        { loanId: id, status: 'UPLOADED' },
        'id documentType mimeType sizeBytes status uploadedAt sha256 createdAt',
      ],
      movements: [
        'financial_movements',
        { loanId: id },
        'id type status amount currency providerTransactionId completedAt createdAt',
      ],
      activity: [
        'audit_logs',
        { targetId: id },
        'id action targetId targetType result createdAt',
      ],
    };
    if (!choices[section])
      throw new BadRequestException('INVALID_LOAN_SECTION');
    if (section === 'activity' && !auditAllowed)
      throw new ForbiddenException('AUDIT_PERMISSION_REQUIRED');
    return this.list(...choices[section], query);
  }
  async support(query: ExpansionQueryDto) {
    const match: Filter<Document> = {};
    if (query.status)
      match.status =
        query.status === 'ACTIVE_CASES'
          ? { $in: ['OPEN', 'IN_REVIEW', 'WAITING_FOR_INFORMATION'] }
          : query.status;
    if (query.type) match.type = query.type;
    if (query.assigneeId) match.assigneeId = query.assigneeId;
    if (query.search)
      match.subject = {
        $regex: query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
    const result = await this.list(
      'admin_support_requests',
      match,
      supportFields.replace(' history', ''),
      query,
    );
    return {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        ageHours:
          item.createdAt instanceof Date
            ? Math.max(
                0,
                Math.floor((Date.now() - item.createdAt.getTime()) / 3600000),
              )
            : null,
        slaStatus: 'UNAVAILABLE',
      })),
      warnings: [
        'Age is elapsed time since creation, not an SLA breach. No SLA policy is configured.',
      ],
    };
  }
  async supportDetail(
    id: string,
  ): Promise<StoredDocument & { allowedStatuses: SupportStatus[] }> {
    const item = await this.collection('admin_support_requests').findOne(
      { _id: id },
      { projection: safeFields(supportFields) },
    );
    if (!item) throw new NotFoundException('SUPPORT_NOT_FOUND');
    return {
      ...item,
      allowedStatuses: allowedSupportStatuses(item.status as SupportStatus),
    };
  }
  async history(
    kind: 'support' | 'documents',
    id: string,
    query: ExpansionQueryDto,
  ) {
    const item = await this.collection(
      kind === 'support' ? 'admin_support_requests' : 'admin_document_drafts',
    ).findOne(
      { _id: id },
      { projection: { _id: 0, history: 1 }, maxTimeMS: 5000 },
    );
    if (!item) throw new NotFoundException('WORKSPACE_RECORD_NOT_FOUND');
    const events = [...item.history].reverse();
    return {
      items: events.slice(
        (query.page - 1) * query.limit,
        query.page * query.limit,
      ),
      total: events.length,
      page: query.page,
      limit: query.limit,
      source: 'embedded immutable audit events',
    };
  }
  async createSupport(dto: CreateSupportDto, actorId: string) {
    const customer = await this.collection('users').findOne(
      { id: dto.customerId },
      { projection: { id: 1, roles: 1, primaryRole: 1 } },
    );
    if (!customer) throw new BadRequestException('CUSTOMER_NOT_FOUND');
    if (dto.loanId) {
      const borrowerLoan = await this.collection('loans').findOne(
        { id: dto.loanId, borrowerId: dto.customerId },
        { projection: { id: 1 } },
      );
      const investorPosition = borrowerLoan
        ? null
        : await this.collection('investments').findOne(
            { loanId: dto.loanId, investorId: dto.customerId },
            { projection: { id: 1 } },
          );
      if (!borrowerLoan && !investorPosition)
        throw new BadRequestException('LOAN_CUSTOMER_MISMATCH');
    }
    const collection = this.collection('admin_support_requests');
    const id = 'sup_' + fingerprint([actorId, dto.requestKey]);
    const payloadHash = fingerprint([
      dto.type,
      dto.subject.trim(),
      dto.description.trim(),
      dto.customerId,
      dto.loanId ?? null,
    ]);
    const now = new Date();
    const customerKind =
      customer.primaryRole === 'INVESTOR' ||
      (customer.roles as string[] | undefined)?.includes('INVESTOR')
        ? 'investor'
        : 'borrower';
    const doc = {
      _id: id,
      id,
      payloadHash,
      type: dto.type,
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      customerId: dto.customerId,
      customerKind,
      loanId: dto.loanId ?? null,
      status: 'OPEN',
      assigneeId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
      history: [{ action: 'CREATED', actorId, at: now, to: 'OPEN' }],
    };
    try {
      await collection.insertOne(doc);
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const existing = await collection.findOne({ _id: id });
      if (existing?.payloadHash !== payloadHash)
        throw new ConflictException('IDEMPOTENCY_PAYLOAD_CONFLICT');
    }
    return this.supportDetail(id);
  }
  async updateSupport(id: string, dto: UpdateSupportDto, actorId: string) {
    const current = await this.supportDetail(id);
    if (current.version !== dto.version)
      throw new ConflictException('SUPPORT_VERSION_CONFLICT');
    if (current.status === 'CLOSED')
      throw new ConflictException('SUPPORT_CLOSED');
    const statusChanged =
      dto.status !== undefined && dto.status !== current.status;
    const assigneeChanged =
      dto.assigneeId !== undefined &&
      (dto.assigneeId || null) !== (current.assigneeId ?? null);
    if (!statusChanged && !assigneeChanged && !dto.note?.trim())
      throw new BadRequestException('EMPTY_SUPPORT_UPDATE');
    assertTransition(current.status as SupportStatus, dto.status, dto.note);
    if (
      dto.assigneeId &&
      !(await this.collection('staff_users').findOne(
        {
          id: dto.assigneeId,
          status: 'ACTIVE',
          role: { $in: ['ADMIN', 'EMPLOYEE'] },
        },
        { projection: { id: 1 } },
      ))
    )
      throw new BadRequestException('ASSIGNEE_NOT_ACTIVE_STAFF');
    if (current.history.length >= 200)
      throw new ConflictException('SUPPORT_HISTORY_LIMIT');
    const now = new Date();
    const changes: Document = { updatedAt: now };
    if (dto.status) changes.status = dto.status;
    if (dto.assigneeId !== undefined)
      changes.assigneeId = dto.assigneeId || null;
    const result = await this.collection('admin_support_requests').updateOne(
      { _id: id, version: dto.version },
      {
        $set: {
          ...changes,
          version: dto.version + 1,
          history: [
            ...current.history,
            {
              action: 'UPDATED',
              actorId,
              at: now,
              from: current.status,
              to: dto.status ?? current.status,
              assigneeId:
                changes.assigneeId === undefined
                  ? current.assigneeId
                  : changes.assigneeId,
              note: dto.note?.trim() ?? null,
            },
          ],
        },
      },
    );
    if (result.modifiedCount !== 1)
      throw new ConflictException('SUPPORT_VERSION_CONFLICT');
    return this.supportDetail(id);
  }
  async documentCatalog(query: ExpansionQueryDto) {
    const drafts = await this.list(
      'admin_document_drafts',
      {},
      'id code name description productReference requirement displayOrder status version createdAt updatedAt',
      query,
    );
    return {
      ...drafts,
      runtimeStatus: 'UNAVAILABLE',
      reason:
        'Runtime supports PURPOSE_SUPPORTING_DOCUMENT only. Drafts are not effective requirements; publishing is unavailable.',
      supportedTypes: ['PURPOSE_SUPPORTING_DOCUMENT'],
    };
  }
  async createDocument(dto: DocumentDraftDto, actorId: string) {
    const id = 'docdraft_' + randomUUID();
    const now = new Date();
    await this.collection('admin_document_drafts').insertOne({
      _id: id,
      id,
      ...dto,
      status: 'DRAFT',
      version: 1,
      createdAt: now,
      updatedAt: now,
      history: [{ action: 'DRAFT_CREATED', actorId, at: now, version: 1 }],
    });
    return { id, version: 1, status: 'DRAFT', effective: false };
  }
  async editDocument(id: string, dto: EditDocumentDraftDto, actorId: string) {
    const { version, ...fields } = dto;
    const now = new Date();
    const current = await this.collection('admin_document_drafts').findOne({
      _id: id,
      version,
      status: 'DRAFT',
      'history.199': { $exists: false },
    });
    if (!current)
      throw new ConflictException('DOCUMENT_DRAFT_VERSION_CONFLICT');
    const result = await this.collection('admin_document_drafts').updateOne(
      { _id: id, version, status: 'DRAFT' },
      {
        $set: {
          ...fields,
          version: version + 1,
          updatedAt: now,
          history: [
            ...current.history,
            {
              action: 'DRAFT_EDITED',
              actorId,
              at: now,
              version: version + 1,
              fields,
            },
          ],
        },
      },
    );
    if (result.modifiedCount !== 1)
      throw new ConflictException('DOCUMENT_DRAFT_VERSION_CONFLICT');
    return { id, version: version + 1, status: 'DRAFT', effective: false };
  }
  async drift(query: ExpansionQueryDto) {
    const local = await this.list(
      'loans',
      { fineractLoanId: { $nin: [null, ''], $exists: true } },
      loanFields,
      { ...query, limit: Math.min(query.limit, 10) },
    );
    // Provider type must be real; mock observations cannot establish reconciliation.
    if (this.config.get<string>('integrations.fineractProvider') !== 'fineract')
      return {
        ...local,
        status: 'UNAVAILABLE',
        items: local.items.map((item) => ({
          entityId: item.id,
          localStatus: item.fineractStatus ?? item.status ?? null,
          coreStatus: null,
          mismatch: 'UNVERIFIED',
          reconciliationStatus: 'UNAVAILABLE',
          lastObserved: null,
          href: '/loan-applications/' + item.id,
        })),
        reason: 'Real Fineract provider is not configured.',
      };
    const items: Document[] = [];
    let unavailable = false;
    for (const item of local.items) {
      if (unavailable) {
        items.push({
          entityId: item.id,
          localStatus: item.fineractStatus ?? item.status ?? null,
          coreStatus: null,
          mismatch: 'UNVERIFIED',
          reconciliationStatus: 'UNAVAILABLE',
          lastObserved: null,
          href: '/loan-applications/' + item.id,
        });
        continue;
      }
      try {
        const core = await this.coreRead((signal) =>
          this.fineract.getLoan(String(item.fineractLoanId), { signal }),
        );
        const status = core?.status as
          { code?: string; value?: string } | string | undefined;
        const coreStatus =
          typeof status === 'string'
            ? status
            : (status?.code ?? status?.value ?? null);
        // Local lifecycle vocabulary differs from Fineract: do not invent status equivalence.
        items.push({
          entityId: item.id,
          localStatus: item.fineractStatus ?? item.status ?? null,
          coreStatus,
          mismatch: core == null ? 'MISSING_CORE' : 'UNVERIFIED',
          reconciliationStatus: 'OBSERVED_NOT_RECONCILED',
          lastObserved: new Date(),
          severity: core == null ? 'HIGH' : 'INFO',
          href: '/loan-applications/' + item.id,
        });
      } catch {
        unavailable = true;
        items.push({
          entityId: item.id,
          localStatus: item.fineractStatus ?? item.status ?? null,
          coreStatus: null,
          mismatch: 'UNVERIFIED',
          reconciliationStatus: 'UNAVAILABLE',
          lastObserved: null,
          href: '/loan-applications/' + item.id,
        });
      }
    }
    return {
      ...local,
      items,
      status: unavailable ? 'UNAVAILABLE' : 'OBSERVED',
      reason:
        'Read-only provider observations; transaction, amount and status equivalence require authoritative reconciliation evidence.',
    };
  }
  async notifications(actorId: string, query: ExpansionQueryDto) {
    const queueQuery = new AnalyticsQueryDto();
    queueQuery.limit = 100;
    const [queue, support] = await Promise.all([
      this.analytics.queue(queueQuery),
      this.support({
        ...new ExpansionQueryDto(),
        status: 'ACTIVE_CASES',
        limit: 100,
      }),
    ]);
    const issues = [
      ...queue.items.map((i) => ({
        id: fingerprint([i.id, i.status, i.occurredAt]),
        title: i.kind,
        entityId: i.targetId,
        priority: i.priority,
        occurredAt: i.occurredAt,
        href: i.href,
      })),
      ...support.items
        .filter((i) =>
          ['OPEN', 'IN_REVIEW', 'WAITING_FOR_INFORMATION'].includes(
            i.status as string,
          ),
        )
        .map((i) => ({
          id: fingerprint([i.id, i.status, i.version]),
          title: 'SUPPORT_REQUEST',
          entityId: i.id,
          priority: 2,
          occurredAt: (i.createdAt as Date).toISOString(),
          href: '/support/' + i.id,
        })),
    ];
    const unique = [...new Map(issues.map((i) => [i.id, i])).values()];
    const reads = await this.collection('admin_notification_reads')
      .find(
        { actorId, issueId: { $in: unique.map((i) => i.id) } },
        { projection: { _id: 0, issueId: 1, readAt: 1 }, maxTimeMS: 5000 },
      )
      .toArray();
    const readMap = new Map(reads.map((r) => [r.issueId, r.readAt]));
    const all = unique
      .map((i) => ({ ...i, readAt: readMap.get(i.id) ?? null }))
      .sort(
        (a, b) =>
          a.priority - b.priority ||
          String(b.occurredAt).localeCompare(String(a.occurredAt)),
      );
    const filtered = all.filter(
      (i) =>
        query.read === 'all' ||
        (query.read === 'read' ? !!i.readAt : !i.readAt),
    );
    return {
      items: filtered.slice(
        (query.page - 1) * query.limit,
        query.page * query.limit,
      ),
      total: filtered.length,
      page: query.page,
      limit: query.limit,
      unreadCount: all.filter((i) => !i.readAt).length,
      countScope: 'BOUNDED_CURRENT_ISSUES',
      truncated: queue.total > 100 || support.total > 100,
      warnings: [
        'Counts cover at most 100 Action Queue issues and 100 support tickets. Resolved issues disappear; new evidence generates a new acknowledgement key.',
      ],
      asOf: new Date().toISOString(),
    };
  }
  async markRead(actorId: string, issueId: string) {
    const current = await this.notifications(actorId, {
      ...new ExpansionQueryDto(),
      limit: 100,
    });
    const next =
      current.total > 100
        ? await this.notifications(actorId, {
            ...new ExpansionQueryDto(),
            page: 2,
            limit: 100,
          })
        : { items: [] };
    if (![...current.items, ...next.items].some((i) => i.id === issueId))
      throw new NotFoundException('ISSUE_NO_LONGER_ACTIVE');
    const id = fingerprint([actorId, issueId]);
    await this.collection('admin_notification_reads').updateOne(
      { _id: id },
      {
        $setOnInsert: {
          actorId,
          issueId,
          readAt: new Date(),
          auditAction: 'ADMIN_NOTIFICATION_READ',
        },
      },
      { upsert: true },
    );
    return { read: true };
  }
  async blockchain(query: ExpansionQueryDto) {
    const refs = await this.list(
      'contracts',
      { blockchainTxId: { $type: 'string', $ne: '' } },
      contractFields,
      query,
    );
    return {
      ...refs,
      status: 'UNAVAILABLE',
      verificationStatus: 'UNVERIFIED',
      reason:
        'Persisted contract references are unverified. An existing gateway GET supports loan application evidence only; a configured, reachable contract transaction verification source is unavailable. Not evidence of money settlement.',
    };
  }
  async product(kind: string, id: string) {
    if (!['loan-products', 'savings-products'].includes(kind))
      throw new BadRequestException('INVALID_PRODUCT_KIND');
    try {
      const products =
        kind === 'loan-products'
          ? (
              await this.coreRead((signal) =>
                this.fineract.listLoanProducts({ signal }),
              )
            ).map(mapStaffLoanProduct)
          : (
              await this.coreRead((signal) =>
                this.fineract.listSavingsProducts({ signal }),
              )
            ).map(mapStaffSavingsProduct);
      const product = products.find((item) => String(item.id) === id);
      if (!product) throw new NotFoundException('PRODUCT_NOT_FOUND');
      return {
        ...product,
        sourceStatus:
          this.config.get('integrations.fineractProvider') === 'fineract'
            ? 'PROVIDER_READ'
            : 'UNVERIFIED',
        observedAt: new Date().toISOString(),
        configVersion: null,
        lastSyncedAt: null,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('PRODUCT_PROVIDER_UNAVAILABLE');
    }
  }
}
