import { ErrorCode } from '@common/constants/error-code.constant';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import type { Connection } from 'mongoose';
import type { AiChatEntityCard } from './ai-copilot.types';
import {
  type CopilotExecutionContext,
  type StoredActionPayload,
  type StoredPendingAction,
} from './copilot-tool-support';
@Injectable()
export class CopilotToolContextService {
  constructor(@InjectConnection() private readonly connection: Connection) {}
  private expiryIndex?: Promise<string>;
  get pendingStore() {
    return this.connection.db!.collection<{
      _id: string;
      actorUserId: string;
      expiresAt: Date;
      payload: StoredActionPayload;
    }>('ai_pending_actions');
  }
  tokenKey(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
  hasStaffRole(user: AuthenticatedUser, allowed: Role[]): boolean {
    const roles = new Set<string>([
      ...(user.role ? [String(user.role)] : []),
      ...(Array.isArray(user.roles) ? user.roles.map(String) : []),
    ]);
    return user.actorType === 'STAFF' && allowed.some((r) => roles.has(r));
  }
  hasPermission(user: AuthenticatedUser, perm: Permission): boolean {
    return Array.isArray(user.permissions) && user.permissions.includes(perm);
  }
  assertCanReadLoans(user: AuthenticatedUser): void {
    if (
      !this.hasStaffRole(user, [Role.ADMIN, Role.EMPLOYEE]) ||
      !this.hasPermission(user, Permission.FINANCIAL_DATA_READ)
    ) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message: 'Tài khoản không có quyền FINANCIAL_DATA_READ.',
      });
    }
  }
  assertCanReadEkyc(user: AuthenticatedUser): void {
    if (
      !this.hasStaffRole(user, [Role.ADMIN, Role.EMPLOYEE]) ||
      !this.hasPermission(user, Permission.USER_READ)
    ) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message: 'Bạn không có quyền xem hồ sơ eKYC.',
      });
    }
  }
  assertCanBatchApproveLoans(user: AuthenticatedUser): void {
    if (
      !this.hasStaffRole(user, [Role.ADMIN]) ||
      !this.hasPermission(user, Permission.SYSTEM_CONFIG_MANAGE)
    ) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message:
          'Chỉ Quản trị viên có quyền SYSTEM_CONFIG_MANAGE mới được duyệt lô tự động.',
      });
    }
  }
  pushUniqueCard(ctx: CopilotExecutionContext, card: AiChatEntityCard): void {
    if (
      ctx.cards.some(
        (existing) => existing.kind === card.kind && existing.id === card.id,
      )
    ) {
      return;
    }
    ctx.cards.push(card);
  }
  resolveIdFromHints(
    rawInput: string,
    kind: AiChatEntityCard['kind'],
    ctx: CopilotExecutionContext,
  ): string {
    const trimmed = rawInput.trim();
    if (!trimmed) return '';
    const allRefs = [
      ...ctx.cards.map((c) => ({
        kind: c.kind,
        id: c.id,
        referenceCode: c.referenceCode,
      })),
      ...ctx.recentEntities,
    ].filter((entry) => entry.kind === kind);

    const ordinalMatch = /^#?(?:HS|EKYC|EK|HD)?[-_\s]?#?(\d+)$/i.exec(trimmed);
    if (ordinalMatch) {
      const idx = Number(ordinalMatch[1]) - 1;
      if (idx >= 0 && idx < allRefs.length) {
        return allRefs[idx].id;
      }
    }
    const matched = allRefs.find(
      (entry) => entry.id === trimmed || entry.referenceCode === trimmed,
    );
    return matched?.id ?? trimmed;
  }
  async savePendingAction(entry: StoredPendingAction) {
    this.expiryIndex ??= this.pendingStore
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      .catch((error) => {
        this.expiryIndex = undefined;
        throw error;
      });
    await this.expiryIndex;
    await this.pendingStore.insertOne({
      _id: this.tokenKey(entry.actionToken),
      actorUserId: entry.actorUserId,
      expiresAt: new Date(entry.expiresAt),
      payload: entry.payload,
    });
  }
}
