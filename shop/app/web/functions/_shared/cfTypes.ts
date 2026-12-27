export interface PagesEnv {
  API_BASE_URL?: string;
  R2_DOMAIN?: string;
  SSO_URL?: string;
  FLASHCARD_URL?: string;
  [key: string]: unknown;
}

export type CFRequest = Request;
export type CFResponse = Response;

export interface EventContext<
  Env = PagesEnv,
  Params extends string = string,
  Data extends Record<string, unknown> = Record<string, unknown>
> {
  request: CFRequest;
  functionPath: string;
  waitUntil: (promise: Promise<unknown>) => void;
  passThroughOnException: () => void;
  next: (input?: Request | string, init?: RequestInit) => Promise<CFResponse>;
  env: Env;
  params: Record<Params, string | string[]>;
  data: Data;
}

export type PagesFunction<
  Env = PagesEnv,
  Params extends string = string,
  Data extends Record<string, unknown> = Record<string, unknown>
> = (context: EventContext<Env, Params, Data>) => CFResponse | Promise<CFResponse>;

export interface CFContentOptions {
  html?: boolean;
}

export interface CFHTMLRewriterElement {
  tagName: string;
  readonly removed: boolean;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): CFHTMLRewriterElement;
  removeAttribute(name: string): CFHTMLRewriterElement;
  prepend(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  append(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  before(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  after(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  replace(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  setInnerContent(content: string, options?: CFContentOptions): CFHTMLRewriterElement;
  remove(): CFHTMLRewriterElement;
  removeAndKeepContent(): CFHTMLRewriterElement;
}

export interface CFHTMLRewriterElementHandler {
  element?(element: CFHTMLRewriterElement): void | Promise<void>;
}

export interface CFHTMLRewriter {
  on(selector: string, handlers: CFHTMLRewriterElementHandler): CFHTMLRewriter;
  transform(response: Response): Response;
}

declare global {
  interface CacheStorage {
    readonly default?: Cache;
  }

  var HTMLRewriter:
    | {
        new (): CFHTMLRewriter;
      }
    | undefined;
}
