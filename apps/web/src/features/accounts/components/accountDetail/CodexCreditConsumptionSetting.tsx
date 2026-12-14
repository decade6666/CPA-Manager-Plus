import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuthFileItem } from '@/types';
import { Button } from '@/components/ui/Button';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { DrawerSectionCard } from '@/components/common/WorkspaceDrawer';
import { IconDollarSign } from '@/components/ui/icons';
import {
  setCodexCreditConsumptionAllowed,
  type SetCodexCreditConsumptionAllowedResult,
} from '@/services/api/codexQuota';
import type { ApiClientRequestScope } from '@/services/api/client';
import { useNotificationStore } from '@/stores';
import { getQuotaCredentialStoreKey } from '@/utils/quota/credentialScope';

type CreditConsumptionChoice = 'allow' | 'deny';

type ConfirmedSetting = {
  allowed: boolean;
  observedAtMs: number;
};

type CodexCreditConsumptionSettingProps = {
  file: AuthFileItem;
  displayName: string;
  requestScope?: ApiClientRequestScope;
  disabled: boolean;
  /** Survives drawer close/reopen so a write stays visible without re-reading the account. */
  confirmed: ConfirmedSetting | null;
  onConfirmed: (next: ConfirmedSetting) => void;
};

const choiceToBoolean = (choice: CreditConsumptionChoice): boolean => choice === 'allow';

/**
 * Account-level switch for "use credits after the plan allowance is exhausted".
 *
 * The upstream endpoint has no read counterpart (`GET` answers 405), so no value can be assumed
 * before this session writes one. The control therefore starts with nothing selected instead of
 * defaulting to either side, and only the write response may fill in the confirmed value.
 */
export function CodexCreditConsumptionSetting({
  file,
  displayName,
  requestScope,
  disabled,
  confirmed,
  onConfirmed,
}: CodexCreditConsumptionSettingProps) {
  const { t, i18n } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const [draft, setDraft] = useState<CreditConsumptionChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmedChoice: CreditConsumptionChoice | null =
    confirmed === null ? null : confirmed.allowed ? 'allow' : 'deny';
  const activeChoice = draft ?? confirmedChoice;
  const dirty = draft !== null && draft !== confirmedChoice;
  const accountKey = useMemo(() => getQuotaCredentialStoreKey(file), [file]);

  const items = useMemo(
    () => [
      { id: 'allow' as const, label: t('codex_quota.credit_consumption_allow') },
      { id: 'deny' as const, label: t('codex_quota.credit_consumption_deny') },
    ],
    [t]
  );

  const statusText =
    confirmed === null
      ? t('codex_quota.credit_consumption_unknown')
      : t('codex_quota.credit_consumption_confirmed', {
          value: confirmed.allowed
            ? t('codex_quota.credit_consumption_allow')
            : t('codex_quota.credit_consumption_deny'),
          time: new Intl.DateTimeFormat(i18n.language, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }).format(confirmed.observedAtMs),
        });

  const handleSave = async () => {
    if (draft === null || saving) return;
    const requested = choiceToBoolean(draft);
    setSaving(true);
    setError(null);
    try {
      const result: SetCodexCreditConsumptionAllowedResult =
        await setCodexCreditConsumptionAllowed({
          file,
          allowed: requested,
          requestScope,
        });
      if (result.allowed === null) {
        setError(result.error ?? t('codex_quota.credit_consumption_failed'));
        showNotification(t('codex_quota.credit_consumption_failed'), 'error');
        return;
      }
      onConfirmed({ allowed: result.allowed, observedAtMs: Date.now() });
      setDraft(null);
      showNotification(
        t('codex_quota.credit_consumption_saved', { name: displayName }),
        'success'
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('common.unknown_error');
      setError(message);
      showNotification(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DrawerSectionCard
      icon={<IconDollarSign size={15} />}
      title={t('codex_quota.credit_consumption_title')}
      headingLevel="h3"
      hint={t('codex_quota.credit_consumption_desc')}
      dataAttributes={{
        'data-account-codex-credit-consumption': 'true',
        'data-account-codex-credit-key': accountKey,
      }}
      metaActions={
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void handleSave()}
          loading={saving}
          disabled={disabled || saving || !dirty}
          data-quota-credit-consumption-save="true"
        >
          {t('codex_quota.credit_consumption_save')}
        </Button>
      }
    >
      <div className="form-group">
        <SegmentedTabs<CreditConsumptionChoice>
          variant="joined"
          size="sm"
          roleMode="group"
          responsiveFullWidth={false}
          items={items}
          activeTab={activeChoice ?? 'allow'}
          ariaLabel={t('codex_quota.credit_consumption_title')}
          idBase="codex-credit-consumption"
          onChange={(choice) => {
            setDraft(choice);
            setError(null);
          }}
          disabled={disabled || saving}
        />
        <div className="hint" data-quota-credit-consumption-status="true">
          {statusText}
        </div>
        {activeChoice === null ? (
          <div className="hint" data-quota-credit-consumption-unselected="true">
            {t('codex_quota.credit_consumption_select_hint')}
          </div>
        ) : null}
        {error ? (
          <div className="error-box" role="alert" data-quota-credit-consumption-error="true">
            {error}
          </div>
        ) : null}
      </div>
    </DrawerSectionCard>
  );
}
