import { ComponentType } from 'react';
import WebpackContainerError from './WebpackContainerError';
import WebpackLoadingError from './WebpackLoadingError';

const SHARE_SCOPE = 'default';

type ComponentModule<Props> = { default: ComponentType<Props> };

interface Container {
  init(shareScope: unknown): Promise<void>;
  get(module: string): Promise<() => unknown>;
}

function isContainer(value: unknown): value is Container {
  return (
    typeof value === 'object' &&
    value !== null &&
    'init' in value &&
    typeof (value as Container).init === 'function' &&
    'get' in value &&
    typeof (value as Container).get === 'function'
  );
}

const containers = new Map<string, Promise<Container>>();

function appendScript(src: string, crossOrigin?: boolean): Promise<HTMLScriptElement> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    if (crossOrigin) {
      script.crossOrigin = 'anonymous';
    }
    // The browser reports a refused script the same way it reports an
    // unreachable one, so name both rather than guess between them
    script.onerror = () =>
      reject(
        new WebpackLoadingError(
          `Could not load ${src}. It is either unavailable or not available to this user.`,
        ),
      );
    script.onload = () => resolve(script);

    const head =
      document.querySelector('head') || document.body.appendChild(document.createElement('head'));
    head.appendChild(script);
  });
}

async function loadContainer(
  baseUrl: string,
  url: string,
  scope: string,
  crossOrigin?: boolean,
): Promise<Container> {
  // A remote's code reads the settings its runtime-env.js defines while it is
  // evaluated
  await appendScript(`${baseUrl}/runtime-env.js`, crossOrigin);
  const script = await appendScript(url, crossOrigin);
  script.parentNode?.removeChild(script);

  await __webpack_init_sharing__(SHARE_SCOPE);
  const container: unknown = Reflect.get(window, scope);
  if (!isContainer(container)) {
    throw new WebpackContainerError(`container ${scope} not found`);
  }
  await container.init(__webpack_share_scopes__[SHARE_SCOPE]);
  return container;
}

function getContainer(
  baseUrl: string,
  url: string,
  scope: string,
  crossOrigin?: boolean,
): Promise<Container> {
  const app = `${url}#${scope}`;
  const loading = containers.get(app);
  if (loading) {
    return loading;
  }
  const started = loadContainer(baseUrl, url, scope, crossOrigin);
  containers.set(app, started);
  started.catch(() => containers.delete(app));
  return started;
}

export default function loadComponent<Props = any>(
  baseUrl: string,
  url: string,
  scope: string,
  component: string,
  crossOrigin?: boolean,
): () => Promise<ComponentModule<Props>> {
  return async () => {
    const container = await getContainer(baseUrl, url, scope, crossOrigin);
    const factory = await container.get(`./${component}`);
    return factory() as ComponentModule<Props>;
  };
}
