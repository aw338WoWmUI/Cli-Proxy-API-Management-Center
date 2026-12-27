import type { TFunction } from 'i18next';
import type { AuthFileItem, OpenCodeGoQuotaState } from '@/types';
import {
  fetchOpenCodeGoBilling,
  fetchOpenCodeGoStatus,
  fetchOpenCodeGoUsage,
  openCodeGoPlanLabelKey,
  resolveOpenCodeGoOrgId,
} from '@/services/api/opencodeGoQuota';
import { captureQuotaCacheGeneration, commitIfQuotaCacheCurrent } from '@/stores/useQuotaStore';
import { isDisabledAuthFile, isOpenCodeGoFile } from '@/utils/quota';
import { normalizeAuthIndex } from '@/utils/authIndex';
import type { QuotaProviderData } from '../types';

const windowRow = (
  id: string,
  labelKey: string,
  window: { percent?: number; resetsAt?: string } | undefined
) => {
  if (!window || typeof window.percent !== 'number') return null;
  const resetAtMs = window.resetsAt ? Date.parse(window.resetsAt) : Number.NaN;
  return {
    id,
    labelKey,
    used: window.percent,
    limit: 100,
    resetAtMs: Number.isFinite(resetAtMs) ? resetAtMs : null,
    periodHours: id === 'rolling' ? 5 : id === 'weekly' ? 168 : 720,
  };
};

const optional = async <T>(load: () => Promise<T>): Promise<T | null> => {
  try {
    return await load();
  } catch {
    return null;
  }
};

const fetchOpenCodeGoQuota = async (file: AuthFileItem, t: TFunction) => {
  const authIndex = normalizeAuthIndex(file.authIndex ?? file['auth_index']);
  if (!authIndex) throw new Error(t('opencode_go_quota.missing_auth_index'));
  const generation = captureQuotaCacheGeneration(file.name);
  const assertCurrent = () => {
    if (!commitIfQuotaCacheCurrent(generation, () => {})) {
      throw new Error(t('opencode_go_quota.stale_request'));
    }
  };
  const payload = await fetchOpenCodeGoUsage(file, authIndex);
  assertCurrent();
  const rows = [
    windowRow('rolling', 'opencode_go_quota.rolling_limit', payload.rolling),
    windowRow('weekly', 'opencode_go_quota.weekly_limit', payload.weekly),
    windowRow('monthly', 'opencode_go_quota.monthly_limit', payload.monthly),
  ].filter((row): row is NonNullable<typeof row> => row !== null);
  if (rows.length === 0) throw new Error(t('opencode_go_quota.empty_data'));

  const [status, billing] = await Promise.all([
    optional(() => fetchOpenCodeGoStatus(file, authIndex)),
    optional(() => fetchOpenCodeGoBilling(file, authIndex)),
  ]);
  assertCurrent();

  const planKey = openCodeGoPlanLabelKey(status?.product);
  return {
    rows,
    planName: planKey ? t(planKey) : (status?.product ?? null),
    useBalance: status?.useBalance ?? null,
    balanceUsd: billing?.balanceUsd ?? null,
    orgId: resolveOpenCodeGoOrgId(file) || null,
  };
};

export const OPENCODE_GO_CONFIG: QuotaProviderData<
  OpenCodeGoQuotaState,
  {
    rows: OpenCodeGoQuotaState['rows'];
    planName: string | null;
    useBalance: boolean | null;
    balanceUsd: number | null;
    orgId: string | null;
  }
> = {
  type: 'opencode-go',
  i18nPrefix: 'opencode_go_quota',
  filterFn: (file) => isOpenCodeGoFile(file) && !isDisabledAuthFile(file),
  fetchQuota: fetchOpenCodeGoQuota,
  storeSelector: (state) => state.opencodeGoQuota,
  storeSetter: 'setOpenCodeGoQuota',
  buildLoadingState: () => ({ status: 'loading', rows: [] }),
  buildSuccessState: (data) => ({ status: 'success', ...data }),
  buildErrorState: (message, status) => ({
    status: 'error',
    rows: [],
    error: message,
    errorStatus: status,
  }),
};
