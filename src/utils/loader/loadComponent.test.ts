import loadComponent from './loadComponent';

function appended(src: string): Promise<HTMLScriptElement> {
  const find = () => document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
  const found = find();
  if (found) {
    return Promise.resolve(found);
  }
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const script = find();
      if (script) {
        observer.disconnect();
        resolve(script);
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
}

const fire = (script: HTMLScriptElement, type: 'load' | 'error') =>
  script.dispatchEvent(new Event(type));

const scriptSources = () =>
  Array.from(document.querySelectorAll('script')).map((script) => script.getAttribute('src'));

function remote(name: string) {
  const baseUrl = `https://${name}.test`;
  const Component = () => null;
  return {
    baseUrl,
    url: `${baseUrl}/app.js`,
    env: `${baseUrl}/runtime-env.js`,
    scope: `scope_${name}`,
    Component,
    container: {
      init: jest.fn(async () => undefined),
      get: jest.fn(async () => () => ({ default: Component })),
    },
  };
}

async function loadContainerScript(r: ReturnType<typeof remote>) {
  const app = await appended(r.url);
  Reflect.set(window, r.scope, r.container);
  fire(app, 'load');
}

beforeAll(() => {
  Object.assign(globalThis, {
    __webpack_init_sharing__: jest.fn(async () => undefined),
    __webpack_share_scopes__: { default: {} },
  });
});

afterEach(() => {
  document.head.innerHTML = '';
});

describe('loadComponent', () => {
  it("runs a remote's runtime-env.js before its container", async () => {
    const r = remote('order');
    const loading = loadComponent(r.baseUrl, r.url, r.scope, 'App')();

    const env = await appended(r.env);
    expect(scriptSources()).toEqual([r.env]);

    fire(env, 'load');
    await loadContainerScript(r);

    await expect(loading).resolves.toEqual({ default: r.Component });
    expect(r.container.init).toHaveBeenCalledWith({});
    expect(r.container.get).toHaveBeenCalledWith('./App');
  });

  it('loads a remote once for its menu and its page', async () => {
    const r = remote('shared');
    const page = loadComponent(r.baseUrl, r.url, r.scope, 'App')();
    const menu = loadComponent(r.baseUrl, r.url, r.scope, 'Menu')();

    fire(await appended(r.env), 'load');
    await loadContainerScript(r);

    await expect(Promise.all([page, menu])).resolves.toEqual([
      { default: r.Component },
      { default: r.Component },
    ]);
    expect(document.querySelectorAll(`script[src="${r.env}"]`)).toHaveLength(1);
    expect(r.container.init).toHaveBeenCalledTimes(1);
    expect(r.container.get.mock.calls).toEqual([['./App'], ['./Menu']]);
  });

  it('fails every waiter when the runtime config cannot load, and loads afresh next time', async () => {
    const r = remote('missing');
    const page = loadComponent(r.baseUrl, r.url, r.scope, 'App')();
    const menu = loadComponent(r.baseUrl, r.url, r.scope, 'Menu')();

    fire(await appended(r.env), 'error');

    const failure = {
      name: 'Webpack Loading Error',
      message: `Could not load ${r.env}. It is either unavailable or not available to this user.`,
    };
    await expect(page).rejects.toMatchObject(failure);
    await expect(menu).rejects.toMatchObject(failure);
    expect(document.querySelector(`script[src="${r.url}"]`)).toBeNull();

    document.head.innerHTML = '';
    const retry = loadComponent(r.baseUrl, r.url, r.scope, 'App')();
    fire(await appended(r.env), 'load');
    await loadContainerScript(r);

    await expect(retry).resolves.toEqual({ default: r.Component });
  });

  it('names the scope when the container script defines no container', async () => {
    const r = remote('absent');
    const loading = loadComponent(r.baseUrl, r.url, r.scope, 'App')();

    fire(await appended(r.env), 'load');
    fire(await appended(r.url), 'load');

    await expect(loading).rejects.toMatchObject({
      name: 'Webpack Container Error',
      message: `container ${r.scope} not found`,
    });
  });
});
