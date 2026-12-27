import type { AuthFileItem } from '@/types';
import { apiCallApi, getApiCallErrorMessage } from './apiCall';
import { isRecord } from '@/utils/helpers';

export const OPENCODE_GO_USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';
export const OPENCODE_GO_STATUS_URL = 'https://opencode.ai/console/api/go/status';
export const OPENCODE_GO_BILLING_URL = 'https://opencode.ai/console/api/billing/status';
export const OPENCODE_GO_SETTINGS_URL = 'https://opencode.ai/console/api/go/subscription/settings';

/** Console stores money as integer micro-cents: 100_000_000 = US$1. */
export const OPENCODE_GO_MICROCENTS_PER_USD = 100_000_000;

export interface OpenCodeGoUsageWindow {
  status?: string;
  percent?: number;
  resetsAt?: string;
}

export interface OpenCodeGoUsagePayload {
  rolling?: OpenCodeGoUsageWindow;
  weekly?: OpenCodeGoUsageWindow;
  monthly?: OpenCodeGoUsageWindow;
}

export interface OpenCodeGoStatusPayload {
  product?: string;
  useBalance: boolean | null;
}

export interface OpenCodeGoBillingPayload {
  balanceUsd: number | null;
}

const asWindow = (value: unknown): OpenCodeGoUsageWindow | undefined => {
  if (!isRecord(value)) return undefined;
  const percent = typeof value.percent === 'number' ? value.percent : Number(value.percent);
  return {
    status: typeof value.status === 'string' ? value.status : undefined,
    percent: Number.isFinite(percent) ? percent : undefined,
    resetsAt: typeof value.resetsAt === 'string' ? value.resetsAt : undefined,
  };
};

const parseJsonBody = (payload: unknown): unknown => {
  if (typeof payload !== 'string') return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
};

export const usdFromMicroCents = (value: unknown): number | null => {
  const amount = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(amount)) return null;
  return amount / OPENCODE_GO_MICROCENTS_PER_USD;
};

export const formatOpenCodeGoUsd = (amount: number): string => {
  const rounded = Math.round(amount * 100) / 100;
  return `US$${rounded.toFixed(2)}`;
};

export const resolveOpenCodeGoOrgId = (file: AuthFileItem): string => {
  if (typeof file.orgId === 'string' && file.orgId.trim()) return file.orgId.trim();
  if (typeof file['org_id'] === 'string' && file['org_id'].trim()) return file['org_id'].trim();
  return '';
};

export const openCodeGoConsoleUrl = (orgId: string): string | null => {
  const id = orgId.trim();
  return id ? `https://opencode.ai/console/${encodeURIComponent(id)}/go` : null;
};

export const openCodeGoPlanLabelKey = (product: string | undefined): string | null => {
  if (product === 'go') return 'opencode_go_quota.plan_go';
  if (product === 'go-plus') return 'opencode_go_quota.plan_go_plus';
  if (product === 'go-teams') return 'opencode_go_quota.plan_go_teams';
  return null;
};

const requestHeaders = (file: AuthFileItem): Record<string, string> => {
  const orgId = resolveOpenCodeGoOrgId(file);
  return {
    Authorization: 'Bearer $TOKEN$',
    Accept: 'application/json',
    ...(orgId ? { 'x-org-id': orgId } : {}),
  };
};

export const parseOpenCodeGoUsagePayload = (payload: unknown): OpenCodeGoUsagePayload | null => {
  payload = parseJsonBody(payload);
  if (!isRecord(payload)) return null;
  const usage = isRecord(payload.usage) ? payload.usage : payload;
  const parsed = {
    rolling: asWindow(usage.rolling),
    weekly: asWindow(usage.weekly),
    monthly: asWindow(usage.monthly),
  };
  if (!parsed.rolling && !parsed.weekly && !parsed.monthly) return null;
  return parsed;
};

export const parseOpenCodeGoStatusPayload = (payload: unknown): OpenCodeGoStatusPayload | null => {
  payload = parseJsonBody(payload);
  if (!isRecord(payload)) return null;
  const product = typeof payload.product === 'string' ? payload.product : undefined;
  const useBalance = typeof payload.useBalance === 'boolean' ? payload.useBalance : null;
  if (!product && useBalance === null && !isRecord(payload.access)) return null;
  return { product, useBalance };
};

export const parseOpenCodeGoBillingPayload = (payload: unknown): OpenCodeGoBillingPayload | null => {
  payload = parseJsonBody(payload);
  if (!isRecord(payload)) return null;
  const balanceUsd =
    usdFromMicroCents(payload.availableMicroCents) ?? usdFromMicroCents(payload.balanceMicroCents);
  if (
    balanceUsd === null &&
    typeof payload.mode !== 'string' &&
    typeof payload.billingMode !== 'string'
  ) {
    return null;
  }
  return { balanceUsd };
};

const requestOpenCodeGo = async (file: AuthFileItem, authIndex: string, url: string) => {
  const result = await apiCallApi.request({
    authIndex,
    method: 'GET',
    url,
    header: requestHeaders(file),
  });
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw Object.assign(new Error(getApiCallErrorMessage(result)), { status: result.statusCode });
  }
  return result.body ?? result.bodyText;
};

export const fetchOpenCodeGoUsage = async (file: AuthFileItem, authIndex: string) => {
  const payload = parseOpenCodeGoUsagePayload(
    await requestOpenCodeGo(file, authIndex, OPENCODE_GO_USAGE_URL)
  );
  if (!payload) {
    throw new Error('empty');
  }
  return payload;
};

export const fetchOpenCodeGoStatus = async (file: AuthFileItem, authIndex: string) =>
  parseOpenCodeGoStatusPayload(await requestOpenCodeGo(file, authIndex, OPENCODE_GO_STATUS_URL));

export const fetchOpenCodeGoBilling = async (file: AuthFileItem, authIndex: string) =>
  parseOpenCodeGoBillingPayload(await requestOpenCodeGo(file, authIndex, OPENCODE_GO_BILLING_URL));
