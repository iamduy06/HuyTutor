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
