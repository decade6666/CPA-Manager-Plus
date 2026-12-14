import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthFileItem } from '@/types';
import { CodexCreditConsumptionSetting } from './CodexCreditConsumptionSetting';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  setSetting: vi.fn(),
  notify: vi.fn(),
}));

vi.mock('@/services/api/codexQuota', () => ({
  setCodexCreditConsumptionAllowed: mocks.setSetting,
}));

vi.mock('@/stores', () => ({
  useNotificationStore: (select: (state: { showNotification: typeof mocks.notify }) => unknown) =>
    select({ showNotification: mocks.notify }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      `${key}${options ? JSON.stringify(options) : ''}`,
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('@/components/common/WorkspaceDrawer', () => ({
  DrawerSectionCard: (props: {
    title: string;
    hint?: string;
    metaActions?: React.ReactNode;
    dataAttributes?: Record<string, string>;
    children?: React.ReactNode;
  }) => (
    <section data-testid="card" {...props.dataAttributes}>
      <h3>{props.title}</h3>
      <p>{props.hint}</p>
      {props.metaActions}
      {props.children}
    </section>
  ),
}));

vi.mock('@/components/ui/SegmentedTabs', () => ({
  SegmentedTabs: (props: {
    items: Array<{ id: string; label: React.ReactNode }>;
    activeTab: string;
    onChange?: (id: string) => void;
    disabled?: boolean;
  }) => (
    <div data-testid="tabs" data-active={props.activeTab} data-disabled={String(props.disabled)}>
      {props.items.map((item) => (
        <button
          key={item.id}
          type="button"
          data-tab-id={item.id}
          onClick={() => props.onChange?.(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@/components/ui/Button', () => ({
  Button: (props: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) => (
    <button type="button" onClick={props.onClick} disabled={props.disabled}>
      {props.children}
    </button>
  ),
}));

vi.mock('@/components/ui/icons', () => ({
  IconDollarSign: () => null,
}));

const file: AuthFileItem = {
  name: 'codex-team.json',
  type: 'codex',
  auth_index: 'auth-1',
  account_id: 'acct-1',
};

const render = (overrides: Partial<Parameters<typeof CodexCreditConsumptionSetting>[0]> = {}) => {
  const onConfirmed = vi.fn();
  let renderer: ReactTestRenderer;
  act(() => {
    renderer = create(
      <CodexCreditConsumptionSetting
        file={file}
        displayName="Team Account"
        disabled={false}
        confirmed={null}
        onConfirmed={onConfirmed}
        {...overrides}
      />
    );
  });
  return { renderer: renderer!, onConfirmed };
};

const clickTab = (renderer: ReactTestRenderer, id: string) => {
  const tab = renderer.root.find(
    (node) => node.type === 'button' && node.props['data-tab-id'] === id
  );
  act(() => tab.props.onClick());
};

const saveButton = (renderer: ReactTestRenderer) =>
  renderer.root.find((node) => node.props['data-quota-credit-consumption-save'] === 'true');

describe('CodexCreditConsumptionSetting', () => {
  beforeEach(() => {
    mocks.setSetting.mockReset();
    mocks.notify.mockReset();
  });

  it('shows the unknown notice instead of assuming a side before any write', () => {
    const { renderer } = render();
    const unselected = renderer.root.findAll(
      (node) => node.props['data-quota-credit-consumption-unselected'] === 'true'
    );
    expect(unselected.length).toBe(1);
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('keeps save disabled until the draft differs from the confirmed value', () => {
    const { renderer } = render({
      confirmed: { allowed: true, observedAtMs: 1_700_000_000_000 },
    });
    expect(saveButton(renderer).props.disabled).toBe(true);

    clickTab(renderer, 'deny');
    expect(saveButton(renderer).props.disabled).toBe(false);

    clickTab(renderer, 'allow');
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('saves the selected side and reports the confirmed value', async () => {
    mocks.setSetting.mockResolvedValueOnce({ allowed: false, statusCode: 200, error: null });
    const { renderer, onConfirmed } = render();

    clickTab(renderer, 'deny');
    await act(async () => {
      saveButton(renderer).props.onClick();
    });

    expect(mocks.setSetting).toHaveBeenCalledWith({
      file,
      allowed: false,
      requestScope: undefined,
    });
    expect(onConfirmed).toHaveBeenCalledWith({
      allowed: false,
      observedAtMs: expect.any(Number),
    });
    expect(mocks.notify).toHaveBeenCalledWith(expect.stringContaining('credit_consumption_saved'), 'success');
  });

  it('never confirms a value when the write is rejected', async () => {
    mocks.setSetting.mockResolvedValueOnce({
      allowed: null,
      statusCode: 403,
      error: 'api call returned status 403',
    });
    const { renderer, onConfirmed } = render();

    clickTab(renderer, 'allow');
    await act(async () => {
      saveButton(renderer).props.onClick();
    });

    expect(onConfirmed).not.toHaveBeenCalled();
    expect(mocks.notify).toHaveBeenCalledWith(expect.any(String), 'error');
    const errors = renderer.root.findAll(
      (node) => node.props['data-quota-credit-consumption-error'] === 'true'
    );
    expect(errors.length).toBe(1);
  });

  it('surfaces a thrown transport error without confirming', async () => {
    mocks.setSetting.mockRejectedValueOnce(new Error('timeout of 15000ms exceeded'));
    const { renderer, onConfirmed } = render();

    clickTab(renderer, 'allow');
    await act(async () => {
      saveButton(renderer).props.onClick();
    });

    expect(onConfirmed).not.toHaveBeenCalled();
    expect(mocks.notify).toHaveBeenCalledWith('timeout of 15000ms exceeded', 'error');
  });

  it('disables both controls while saving is disabled from outside', () => {
    const { renderer } = render({
      disabled: true,
      confirmed: { allowed: true, observedAtMs: 1 },
    });
    expect(saveButton(renderer).props.disabled).toBe(true);
    const tabs = renderer.root.find((node) => node.props['data-testid'] === 'tabs');
    expect(tabs.props['data-disabled']).toBe('true');
  });
});
