import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { OpenCodeGoQuotaState } from '@/types';
import { formatOpenCodeGoUsd, openCodeGoConsoleUrl } from '@/services/api/opencodeGoQuota';
import { buildResetDisplay } from '@/utils/quota';
import { useNow } from '@/hooks/useNow';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';

export function OpenCodeGoQuotaBody({ quota, classes }: QuotaBodyProps<OpenCodeGoQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const soonestRowId = useMemo(
    () => pickUrgentRowId(collectQuotaRowInstants('opencode-go', quota), now),
    [quota, now]
  );
  const rows = quota.rows ?? [];
  const consoleUrl = quota.orgId ? openCodeGoConsoleUrl(quota.orgId) : null;
  const showUseBalance = typeof quota.useBalance === 'boolean' || quota.balanceUsd != null;

  return (
    <>
      {(quota.planName || showUseBalance) && (
        <div className={classes.codexPlan}>
          {quota.planName && (
            <span className={classes.codexPlanItem}>
              <span className={classes.codexPlanLabel}>{t('opencode_go_quota.plan_label')}</span>
              <span className={classes.codexPlanValue}>{quota.planName}</span>
            </span>
          )}
          {quota.balanceUsd != null && (
            <span className={classes.codexPlanItem}>
              <span className={classes.codexPlanLabel}>{t('opencode_go_quota.balance_label')}</span>
              <span className={classes.codexPlanValue}>{formatOpenCodeGoUsd(quota.balanceUsd)}</span>
            </span>
          )}
        </div>
      )}
      {typeof quota.useBalance === 'boolean' && (
        <div className={classes.quotaRow}>
          <div className={classes.quotaRowHeader}>
            <div className={classes.claudeExtraUsageTitle}>
              <span className={classes.quotaModel}>{t('opencode_go_quota.use_balance_label')}</span>
              <span className={classes.claudeExtraUsageStatus}>
                {t(
                  quota.useBalance
                    ? 'opencode_go_quota.use_balance_on'
                    : 'opencode_go_quota.use_balance_off'
                )}
              </span>
            </div>
            {consoleUrl && (
              <a href={consoleUrl} target="_blank" rel="noreferrer">
                {t('opencode_go_quota.use_balance_console_link')}
              </a>
            )}
          </div>
          <div className={classes.quotaMessage}>{t('opencode_go_quota.use_balance_console_note')}</div>
        </div>
      )}
      {rows.length === 0 && (
        <div className={classes.quotaMessage}>{t('opencode_go_quota.empty_data')}</div>
      )}
      {rows.map((row, index) => {
        const remaining =
          row.limit > 0
            ? Math.max(0, Math.min(100, Math.round(((row.limit - row.used) / row.limit) * 100)))
            : null;
        const resetDisplay = buildResetDisplay(null, row.resetAtMs, now, i18n.resolvedLanguage);
        const soon = row.id === soonestRowId;
        return (
          <div
            key={row.id}
            className={classes.quotaRow}
            title={soon ? t('quota_management.soonest_row_hint') : undefined}
          >
            <div className={classes.quotaRowHeader}>
              <span className={classes.quotaModel}>
                {row.labelKey ? t(row.labelKey) : (row.label ?? '')}
              </span>
              <div className={classes.quotaMeta}>
                <span className={classes.quotaPercent}>
                  {remaining === null ? '--' : `${remaining}%`}
                </span>
                {resetDisplay && (
                  <QuotaResetLabel display={resetDisplay} classes={classes} soon={soon} />
                )}
              </div>
            </div>
            <QuotaMeter percent={remaining} classes={classes} index={index} />
          </div>
        );
      })}
    </>
  );
}
