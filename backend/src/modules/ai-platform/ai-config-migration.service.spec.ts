import { Model } from 'mongoose';
import type { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import { AiConfigMigrationService } from './ai-config-migration.service';
import type { AiCredentialEntity } from './schemas/ai-credential.schema';
import type { AiModelEntity } from './schemas/ai-model.schema';
import type { AiProviderEntity } from './schemas/ai-provider.schema';
import type { AiRoutingRuleEntity } from './schemas/ai-routing-rule.schema';

function makeCollectionMock<T extends Record<string, unknown>>() {
  const rows: T[] = [];
  return {
    rows,
    model: {
      countDocuments: jest.fn((filter: Record<string, unknown> = {}) => ({
        exec: jest
          .fn()
          .mockResolvedValue(
            rows.filter((r) =>
              Object.entries(filter).every(([k, v]) => r[k] === v),
            ).length,
          ),
      })),
      find: jest.fn((filter: Record<string, unknown> = {}) => ({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue(
            rows.filter((r) =>
              Object.entries(filter).every(([k, v]) => r[k] === v),
            ),
          ),
      })),
      findOne: jest.fn((filter: Record<string, unknown> = {}) => ({
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue(
            rows.find((r) =>
              Object.entries(filter).every(([k, v]) => r[k] === v),
            ) ?? null,
          ),
      })),
      updateOne: jest.fn(
        (
          filter: Record<string, unknown>,
          update: {
            $set?: Record<string, unknown>;
            $setOnInsert?: Record<string, unknown>;
          },
          opts?: { upsert?: boolean },
        ) => ({
          exec: jest.fn().mockImplementation(async () => {
            const idx = rows.findIndex((r) =>
              Object.entries(filter).every(([k, v]) => r[k] === v),
            );
            if (idx >= 0) {
              if (update.$set) Object.assign(rows[idx], update.$set);
            } else if (opts?.upsert) {
              rows.push({
                ...filter,
                ...(update.$setOnInsert ?? {}),
                ...(update.$set ?? {}),
              } as T);
            }
            return { modifiedCount: 1 };
          }),
        }),
      ),
      findOneAndUpdate: jest.fn(
        (
          filter: Record<string, unknown>,
          update: { $set?: Record<string, unknown> },
          opts?: { upsert?: boolean },
        ) => ({
          exec: jest.fn().mockImplementation(async () => {
            const idx = rows.findIndex((r) =>
              Object.entries(filter).every(([k, v]) => r[k] === v),
            );
            if (idx >= 0) {
              if (update.$set) Object.assign(rows[idx], update.$set);
              return rows[idx];
            }
            if (opts?.upsert) {
              const created = { ...filter, ...(update.$set ?? {}) } as T;
              rows.push(created);
              return created;
            }
            return null;
          }),
        }),
      ),
      deleteMany: jest.fn(() => ({
        exec: jest.fn().mockImplementation(async () => {
          const count = rows.length;
          rows.length = 0;
          return { deletedCount: count };
        }),
      })),
    },
  };
}

describe('AiConfigMigrationService (Safe Migration & Rollback)', () => {
  it('migrates legacy Gemini keys and settings without data loss, stays idempotent, and supports clean rollback', async () => {
    const legacySettings = makeCollectionMock<Record<string, unknown>>();
    legacySettings.rows.push({
      section: 'ai-assistant',
      value: {
        enabled: true,
        model: 'gemini-3.8-flash',
        timeoutMs: 15_000,
        systemPrompt: 'Custom Vietnamese underwriting prompt.',
        temperature: 0.2,
        maxOutputChars: 350,
        maxOutputTokens: 600,
        apiKeys: [
          {
            id: 'legacy-k1',
            label: 'Key Gemini 1',
            encryptedKey: 'iv1:cipher1:tag1',
            keyFingerprint: 'fp-hash-1',
            maskedKey: 'AIzaSy...1111',
            enabled: true,
            totalRequests: 12,
            totalTokens: 1200,
          },
          {
            id: 'legacy-k2',
            label: 'Key Gemini 2',
            encryptedKey: 'iv2:cipher2:tag2',
            keyFingerprint: 'fp-hash-2',
            maskedKey: 'AQ.Ab8...2222',
            enabled: false,
            totalRequests: 3,
            totalTokens: 300,
          },
        ],
      },
    });

    const providers = makeCollectionMock<Record<string, unknown>>();
    const credentials = makeCollectionMock<Record<string, unknown>>();
    const models = makeCollectionMock<Record<string, unknown>>();
    const routingRules = makeCollectionMock<Record<string, unknown>>();

    const migration = new AiConfigMigrationService(
      legacySettings.model as unknown as Model<SystemSetting>,
      providers.model as unknown as Model<AiProviderEntity>,
      credentials.model as unknown as Model<AiCredentialEntity>,
      models.model as unknown as Model<AiModelEntity>,
      routingRules.model as unknown as Model<AiRoutingRuleEntity>,
    );

    const first = await migration.migrateUp();
    expect(first).toMatchObject({
      status: 'migrated',
      migratedProviders: 2,
      migratedCredentials: 2,
      migratedRoutingRules: 3,
      verifiedParity: true,
      preservedLegacyBackup: true,
    });

    expect(providers.rows.map((p) => p.code)).toEqual(['gemini', 'cloudflare']);
    expect(credentials.rows).toHaveLength(2);
    expect(credentials.rows[0]).toMatchObject({
      id: 'legacy-k1',
      providerId: 'gemini',
      encryptedSecret: 'iv1:cipher1:tag1',
      maskedSecret: 'AIzaSy...1111',
      totalTokens: 1200,
    });
    expect(
      routingRules.rows.find((r) => r.taskKey === 'loan_recommendation'),
    ).toMatchObject({
      primaryProviderId: 'gemini',
      primaryModelId: 'gemini-3.8-flash',
      systemPrompt: 'Custom Vietnamese underwriting prompt.',
      temperature: 0.2,
    });

    // Idempotent second call
    const second = await migration.migrateUp();
    expect(second.status).toBe('already_migrated');
    expect(credentials.rows).toHaveLength(2);

    // Safe rollback preserves all encrypted keys back into system_settings
    const rolled = await migration.rollbackToLegacy('admin-rollback');
    expect(rolled).toMatchObject({
      status: 'rolled_back',
      migratedCredentials: 2,
      verifiedParity: true,
    });
    expect(providers.rows).toHaveLength(0);
    expect(credentials.rows).toHaveLength(0);
    const restoredLegacy = legacySettings.rows[0].value as {
      model: string;
      apiKeys: Array<{ id: string; encryptedKey: string }>;
    };
    expect(restoredLegacy.model).toBe('gemini-3.8-flash');
    expect(restoredLegacy.apiKeys).toHaveLength(2);
    expect(restoredLegacy.apiKeys[0].encryptedKey).toBe('iv1:cipher1:tag1');
  });
});
