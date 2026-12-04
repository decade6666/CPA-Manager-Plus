import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthPage } from './OAuthPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { mocks } = vi.hoisted(() => ({
  mocks: {
    apiBase: 'http://cpa-a.local:8317',
    managementKey: 'key-a',
    startAuth: vi.fn(),
    getAuthStatus: vi.fn(),
    submitCallback: vi.fn(),
    cancelSession: vi.fn(),
    authFilesList: vi.fn(async () => ({ files: [] })),
    pluginList: vi.fn(async () => ({
      pluginsEnabled: true,
      pluginsDir: 'plugins',
      plugins: [
        {
          id: 'commandcode',
          oauthProvider: 'commandcode',
          path: 'plugins/linux/amd64/commandcode-v0.3.11.so',
          configured: true,
          registered: true,
          enabled: true,
          effectiveEnabled: true,
          supportsOAuth: true,
          supportsQuota: true,
          logo: '',
          configFields: [],
          menus: [],
          metadata: {
            name: 'commandcode',
            version: '0.3.11',
            author: 'contributors',
            githubRepository: '',
            logo: '',
            configFields: [],
          },
        },
        {
          id: 'other-plugin',
          oauthProvider: 'other-plugin',
          path: 'plugins/linux/amd64/other-plugin.so',
          configured: true,
          registered: true,
          enabled: true,
          effectiveEnabled: true,
          supportsOAuth: true,
          supportsQuota: false,
          logo: '',
          configFields: [],
          menus: [],
          metadata: null,
        },
      ],
    })),
    vertexImport: vi.fn(),
    showNotification: vi.fn(),
    navigate: vi.fn(),
    recordMutationMarker: vi.fn(),
    publishMutationRevision: vi.fn(),
  },
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ hash: '' }),
  useNavigate: () => mocks.navigate,
}));

vi.mock('@/stores', () => {
  const readAuthState = () => ({
    apiBase: mocks.apiBase,
    managementKey: mocks.managementKey,
    connectionStatus: 'connected' as const,
    supportsPlugin: true,
  });
  return {
    publishAccountCredentialMutationRevision: mocks.publishMutationRevision,
    useAuthStore: Object.assign(
      (selector: (state: Record<string, unknown>) => unknown) => selector(readAuthState()),
      { getState: readAuthState }
    ),
    useNotificationStore: (
      selector?: (state: { showNotification: typeof mocks.showNotification }) => unknown
    ) => {
      const state = { showNotification: mocks.showNotification };
      return selector ? selector(state) : state;
    },
    useThemeStore: (selector: (state: { resolvedTheme: 'light' }) => unknown) =>
      selector({ resolvedTheme: 'light' }),
  };
});

vi.mock('@/services/api', () => ({
  oauthApi: {
    startAuth: mocks.startAuth,
    getAuthStatus: mocks.getAuthStatus,
    submitCallback: mocks.submitCallback,
    cancelSession: mocks.cancelSession,
  },
  authFilesApi: {
    list: mocks.authFilesList,
  },
  pluginsApi: {
    list: mocks.pluginList,
  },
}));

vi.mock('@/services/api/vertex', () => ({
  vertexApi: {
    importCredential: mocks.vertexImport,
  },
}));

vi.mock('@/features/monitoring/codexInspection', () => ({
  createCodexInspectionConnectionFingerprint: (apiBase: string, managementKey: string) =>
    apiBase && managementKey ? `${apiBase}:${managementKey}` : null,
}));

vi.mock('@/features/accounts/model/accountCredentialMutationMarker', () => ({
  createAccountCredentialMutationBaseline: (_files: unknown[], provider: string) => ({
    provider,
    credentials: [],
  }),
  recordAccountCredentialMutationMarker: mocks.recordMutationMarker,
}));

vi.mock('@/utils/clipboard', () => ({
  copyToClipboard: vi.fn(async () => true),
}));

vi.mock('@/features/plugins/pluginResources', () => ({
  getPluginTitle: (plugin: { id: string }) => plugin.id,
  resolvePluginAssetURL: () => '',
}));

const textContent = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === 'string' ? child : textContent(child))).join('');

const getCard = (renderer: ReactTestRenderer, providerId: string): ReactTestInstance => {
  const card = renderer.root.find((node) => node.props?.id === `oauth-provider-${providerId}`);
  if (!card) throw new Error(`Provider card not found: ${providerId}`);
  return card;
};

const findButton = (card: ReactTestInstance, text: string): ReactTestInstance => {
  const button = card.findAllByType('button').find((candidate) => textContent(candidate) === text);
  if (!button) throw new Error(`Button not found: ${text}`);
  return button;
};

const mountedRenderers = new Set<ReactTestRenderer>();

const renderOAuthPage = async (): Promise<ReactTestRenderer> => {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<OAuthPage />);
    await Promise.resolve();
    await Promise.resolve();
  });
  mountedRenderers.add(renderer);
  return renderer;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authFilesList.mockResolvedValue({ files: [] });
  vi.stubGlobal('window', {
    requestAnimationFrame: vi.fn(() => 1),
    cancelAnimationFrame: vi.fn(),
    setInterval: vi.fn(() => 1),
    clearInterval: vi.fn(),
    setTimeout: vi.fn(() => 100),
    clearTimeout: vi.fn(),
    open: vi.fn(),
  });
});

afterEach(async () => {
  for (const renderer of mountedRenderers) {
    await act(async () => {
      renderer.unmount();
    });
  }
  mountedRenderers.clear();
  vi.unstubAllGlobals();
});

describe('OAuthPage Command Code plugin callback lifecycle', () => {
  it('renders a callback URL input for commandcode and submits with session state', async () => {
    mocks.startAuth.mockResolvedValue({
      url: 'https://commandcode.ai/studio/auth/cli?callback=http%3A%2F%2F127.0.0.1%3A29557%2Fcallback&state=official-1&mode=redirect',
      state: 'bridge-state-1',
    });
    mocks.submitCallback.mockResolvedValue({ status: 'ok' });
    mocks.getAuthStatus.mockResolvedValue({ status: 'ok' });

    const renderer = await renderOAuthPage();
    const startButton = findButton(getCard(renderer, 'commandcode'), 'auth_login.plugin_oauth_button');

    await act(async () => {
      await startButton.props.onClick();
    });

    const input = getCard(renderer, 'commandcode').findByType('input');
    expect(input.props.placeholder).toBe('auth_login.commandcode_callback_placeholder');

    const callbackUrl =
      'http://127.0.0.1:29557/callback?apiKey=secret&state=official-1&userId=u1&userName=alice&keyName=cli';
    await act(async () => {
      input.props.onChange({ target: { value: callbackUrl } });
      await Promise.resolve();
    });

    const submitButton = findButton(
      getCard(renderer, 'commandcode'),
      'auth_login.commandcode_callback_button'
    );
    await act(async () => {
      await submitButton.props.onClick();
    });

    expect(mocks.submitCallback).toHaveBeenCalledWith(
      'commandcode',
      callbackUrl,
      { apiBase: mocks.apiBase, managementKey: mocks.managementKey },
      'bridge-state-1'
    );
    expect(mocks.getAuthStatus).toHaveBeenCalledWith('bridge-state-1', {
      apiBase: mocks.apiBase,
      managementKey: mocks.managementKey,
    });
  });

  it('keeps callback URL input disabled for other generic plugin providers', async () => {
    mocks.startAuth.mockResolvedValue({
      url: 'https://other-plugin.example/login',
      state: 'other-state-1',
    });

    const renderer = await renderOAuthPage();
    const card = getCard(renderer, 'other-plugin');
    const startButton = findButton(card, 'auth_login.plugin_oauth_button');

    await act(async () => {
      startButton.props.onClick();
      await Promise.resolve();
    });

    expect(card.findAllByType('input')).toHaveLength(0);
  });

  it('warns and skips submission when commandcode callback URL is empty', async () => {
    mocks.startAuth.mockResolvedValue({
      url: 'https://commandcode.ai/studio/auth/cli?callback=http%3A%2F%2F127.0.0.1%3A29557%2Fcallback&state=official-1&mode=redirect',
      state: 'bridge-state-1',
    });

    const renderer = await renderOAuthPage();
    const startButton = findButton(getCard(renderer, 'commandcode'), 'auth_login.plugin_oauth_button');

    await act(async () => {
      await startButton.props.onClick();
    });

    const submitButton = findButton(
      getCard(renderer, 'commandcode'),
      'auth_login.commandcode_callback_button'
    );
    await act(async () => {
      await submitButton.props.onClick();
    });

    expect(mocks.submitCallback).not.toHaveBeenCalled();
    expect(mocks.showNotification).toHaveBeenCalledWith(
      'auth_login.commandcode_callback_required',
      'warning'
    );
  });

  it('submits a copied fallback API key for commandcode with session state', async () => {
    mocks.startAuth.mockResolvedValue({
      url: 'https://commandcode.ai/studio/auth/cli?callback=http%3A%2F%2F127.0.0.1%3A29557%2Fcallback&state=official-1',
      state: 'bridge-state-2',
    });
    mocks.submitCallback.mockResolvedValue({ status: 'ok' });
    mocks.getAuthStatus.mockResolvedValue({ status: 'ok' });

    const renderer = await renderOAuthPage();
    const startButton = findButton(getCard(renderer, 'commandcode'), 'auth_login.plugin_oauth_button');

    await act(async () => {
      await startButton.props.onClick();
    });

    const input = getCard(renderer, 'commandcode').findByType('input');
    await act(async () => {
      input.props.onChange({ target: { value: 'cc_fallback_test_key' } });
      await Promise.resolve();
    });

    const submitButton = findButton(
      getCard(renderer, 'commandcode'),
      'auth_login.commandcode_callback_button'
    );
    await act(async () => {
      await submitButton.props.onClick();
    });

    expect(mocks.submitCallback).toHaveBeenCalledWith(
      'commandcode',
      'cc_fallback_test_key',
      { apiBase: mocks.apiBase, managementKey: mocks.managementKey },
      'bridge-state-2'
    );
    expect(mocks.getAuthStatus).toHaveBeenCalledWith('bridge-state-2', {
      apiBase: mocks.apiBase,
      managementKey: mocks.managementKey,
    });
  });
});
