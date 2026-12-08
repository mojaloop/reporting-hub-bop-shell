import build from './build';

const respond = (body: unknown) =>
  jest.spyOn(window, 'fetch').mockResolvedValue({ json: async () => body } as unknown as Response);

afterEach(() => {
  jest.restoreAllMocks();
});

describe('build', () => {
  it('leaves a setting empty when neither the build nor config.json sets it', async () => {
    respond({});

    const config = await build();

    expect(config).toMatchObject({
      loginEndpoint: '',
      loginProvider: '',
      logoutEndpoint: '',
      authTokenEndpoint: '',
      authApiBaseUrl: '',
      remoteApiBaseUrl: '',
      title: '',
      titleImage: '',
      titleBarColor: '',
      subTitle: '',
      dfspImg: '',
    });
  });

  it('takes the settings config.json carries', async () => {
    respond({ TITLE: 'Hub', AUTH_TOKEN_URL: '/whoami', AUTH_API_BASE_URL: 'https://auth.test' });

    const config = await build();

    expect(config).toMatchObject({
      title: 'Hub',
      authTokenEndpoint: '/whoami',
      authApiBaseUrl: 'https://auth.test',
    });
  });
});
