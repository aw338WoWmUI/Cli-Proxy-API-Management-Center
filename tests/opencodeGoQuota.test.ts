import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { getTypeLabel } from '@/features/authFiles/constants';
import { OpenCodeGoQuotaBody } from '@/features/quota/providers/opencodeGo/OpenCodeGoQuotaBody';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import {
  fetchOpenCodeGoBilling,
  fetchOpenCodeGoStatus,
  fetchOpenCodeGoUsage,
  formatOpenCodeGoUsd,
  OPENCODE_GO_BILLING_URL,
  OPENCODE_GO_SETTINGS_URL,
  OPENCODE_GO_STATUS_URL,
  OPENCODE_GO_USAGE_URL,
  openCodeGoConsoleUrl,
  openCodeGoPlanLabelKey,
  parseOpenCodeGoBillingPayload,
  parseOpenCodeGoStatusPayload,
  parseOpenCodeGoUsagePayload,
  usdFromMicroCents,
} from '@/services/api/opencodeGoQuota';
import { apiCallApi } from '@/services/api';
import type { AuthFileItem, OpenCodeGoQuotaState } from '@/types';

const classes = bindQuotaClasses(
  Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key])),
  'test-host'
);

const liveStatus = {
  subscriberUserId: 'acc_01TEST',
  product: 'go-plus',
  useBalance: false,
  access: {
    meters: {
      fiveHour: {
        limitMicroCents: '4800000000',
        usedMicroCents: '14971',
        resetsAt: '2026-12-27T14:10:12.000Z',
      },
    },
  },
};

const liveBilling = {
  billingMode: 'prepaid',
  mode: 'pay-as-you-go',
  balanceMicroCents: '1195184192',
  availableMicroCents: '1195184192',
};

describe('OpenCode Go usage payload', () => {
  test('reads the v2 rolling, weekly, and monthly meters', () => {
    const payload = parseOpenCodeGoUsagePayload({
      usage: {
        rolling: { status: 'ok', percent: 30, resetsAt: '2026-11-21T15:00:00.000Z' },
        weekly: { status: 'rate-limited', percent: 100, resetsAt: '2026-11-23T00:00:00.000Z' },
        monthly: { status: 'ok', percent: 50, resetsAt: '2026-12-01T00:00:00.000Z' },
      },
    });
    expect(payload?.rolling?.percent).toBe(30);
    expect(payload?.weekly?.status).toBe('rate-limited');
    expect(payload?.monthly?.resetsAt).toBe('2026-12-01T00:00:00.000Z');
  });

  test('rejects payloads that are not Go usage meters', () => {
    expect(parseOpenCodeGoUsagePayload({ error: 'nope' })).toBeNull();
  });
});

describe('OpenCode Go Console status and billing', () => {
  test('reads useBalance and product from the live Console status shape', () => {
    expect(parseOpenCodeGoStatusPayload(liveStatus)).toEqual({
      product: 'go-plus',
      useBalance: false,
    });
    expect(openCodeGoPlanLabelKey('go-plus')).toBe('opencode_go_quota.plan_go_plus');
  });

  test('treats a missing useBalance flag as unknown rather than off', () => {
    expect(parseOpenCodeGoStatusPayload({ product: 'go', access: {} })).toEqual({
      product: 'go',
      useBalance: null,
    });
  });

  test('converts Console micro-cents into the workspace dollar balance', () => {
    expect(usdFromMicroCents('1195184192')).toBeCloseTo(11.95184192, 8);
    expect(parseOpenCodeGoBillingPayload(liveBilling)?.balanceUsd).toBeCloseTo(11.95184192, 8);
    expect(formatOpenCodeGoUsd(11.95184192)).toBe('US$11.95');
  });

  test('builds the Console Go subscription URL for the signed-in workspace', () => {
    expect(openCodeGoConsoleUrl('wrk_01KEGYN31Y810TTQRMHB7C46FQ')).toBe(
      'https://opencode.ai/console/wrk_01KEGYN31Y810TTQRMHB7C46FQ/go'
    );
    expect(OPENCODE_GO_SETTINGS_URL).toBe(
      'https://opencode.ai/console/api/go/subscription/settings'
    );
  });
});

describe('OpenCode Go display labels', () => {
  test('uses the OpenCode Go brand name instead of capitalising the provider id', () => {
    expect(getTypeLabel(i18n.t.bind(i18n), 'opencode-go')).toBe('OpenCode Go');
  });
});

describe('OpenCode Go quota body', () => {
  test('shows the readable Use balance state, workspace balance, and Console link', async () => {
    await i18n.changeLanguage('zh-CN');
    const quota: OpenCodeGoQuotaState = {
      status: 'success',
      planName: 'Go Plus',
      useBalance: false,
      balanceUsd: 11.95184192,
      orgId: 'wrk_01KEGYN31Y810TTQRMHB7C46FQ',
      rows: [
        {
          id: 'rolling',
          labelKey: 'opencode_go_quota.rolling_limit',
          used: 0,
          limit: 100,
          resetAtMs: Date.now() + 4 * 60 * 60 * 1000,
          periodHours: 5,
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(OpenCodeGoQuotaBody, { quota, classes }));
    expect(markup).toContain('Go Plus');
    expect(markup).toContain('额度用尽后使用余额');
    expect(markup).toContain('关闭');
    expect(markup).toContain('US$11.95');
    expect(markup).toContain('https://opencode.ai/console/wrk_01KEGYN31Y810TTQRMHB7C46FQ/go');
    expect(markup).toContain('5 小时限额');
    await i18n.changeLanguage('en');
  });
});

describe('OpenCode Go Console requests', () => {
  test('sends the workspace org header when reading usage, status, and billing', async () => {
    const file: AuthFileItem = {
      name: 'opencode-go.json',
      type: 'opencode-go',
      auth_index: 'idx-go',
      org_id: 'wrk_01KEGYN31Y810TTQRMHB7C46FQ',
    };
    const calls: Array<{ url: string; header?: Record<string, string> }> = [];
    const original = apiCallApi.request;
    apiCallApi.request = (async (payload) => {
      calls.push({ url: payload.url, header: payload.header });
      if (payload.url === OPENCODE_GO_USAGE_URL) {
        return {
          statusCode: 200,
          header: {},
          bodyText: '',
          body: {
            usage: {
              rolling: { status: 'ok', percent: 0, resetsAt: '2026-12-27T14:10:12.000Z' },
              weekly: { status: 'ok', percent: 0, resetsAt: '2026-12-28T00:00:00.000Z' },
              monthly: { status: 'ok', percent: 0, resetsAt: '2027-01-08T08:29:43.000Z' },
            },
          },
        };
      }
      if (payload.url === OPENCODE_GO_STATUS_URL) {
        return { statusCode: 200, header: {}, bodyText: '', body: liveStatus };
      }
      if (payload.url === OPENCODE_GO_BILLING_URL) {
        return { statusCode: 200, header: {}, bodyText: '', body: liveBilling };
      }
      throw new Error(`unexpected url ${payload.url}`);
    }) as typeof apiCallApi.request;

    try {
      await fetchOpenCodeGoUsage(file, 'idx-go');
      await fetchOpenCodeGoStatus(file, 'idx-go');
      await fetchOpenCodeGoBilling(file, 'idx-go');
    } finally {
      apiCallApi.request = original;
    }

    expect(calls.map((call) => call.url)).toEqual([
      OPENCODE_GO_USAGE_URL,
      OPENCODE_GO_STATUS_URL,
      OPENCODE_GO_BILLING_URL,
    ]);
    for (const call of calls) {
      expect(call.header?.Authorization).toBe('Bearer $TOKEN$');
      expect(call.header?.['x-org-id']).toBe('wrk_01KEGYN31Y810TTQRMHB7C46FQ');
    }
  });
});
