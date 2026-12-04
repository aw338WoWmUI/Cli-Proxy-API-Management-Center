import { expect, test } from 'bun:test';
import { parseRateSnapshot } from '@/features/quota/providers/xai/data';

test('keeps exhausted rate limits, excludes incomplete pairs and weekly reset', () => {
  const model = 'grok-4.7';
  const result = parseRateSnapshot([
    { key: 'rate-observed-at', unit: 'ms', label: model, value: 1780000000000 },
    { key: 'rate-requests-limit', unit: 'requests', label: model, value: 21 },
    { key: 'rate-requests-remaining', unit: 'requests', label: model, value: 0 },
    { key: 'rate-tokens-limit', unit: 'tokens', label: model, value: 1000000 },
    { key: 'rate-tokens-remaining', unit: 'tokens', label: 'another-model', value: 5 },
  ]);
  expect(result?.limits).toEqual([{ unit: 'requests', limit: 21, remaining: 0 }]);
  expect(
    parseRateSnapshot([
      { key: 'weekly-reset-at', unit: 'ms', label: 'Weekly credits', value: 1780000000000 },
    ])
  ).toBeUndefined();
});
