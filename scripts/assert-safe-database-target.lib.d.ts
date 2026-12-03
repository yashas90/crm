export function redactDatabaseUrl(connectionString: string): string;

export function parseDatabaseUrl(connectionString: string): {
  ok: boolean;
  reason?: string;
  host?: string;
  database?: string;
  port?: string;
  redacted?: string;
};

export function classifyHost(host: string): string;

export function classifyDatabaseUrl(connectionString: string): {
  class: string;
  host: string;
};

export function getDisposableDatabaseNames(env?: NodeJS.Dict<string>): Set<string>;

export function isDisposableDatabaseName(databaseName: string, env?: NodeJS.Dict<string>): boolean;

export function assertDestructiveDatabaseAllowed(args: {
  mode: "wipe" | "seed" | string;
  connectionString: string;
  env?: NodeJS.Dict<string>;
}): {
  ok: boolean;
  reason?: string;
  hostClass?: string;
  host?: string;
  database?: string;
  redacted?: string;
  isLocal?: boolean;
  isRemote?: boolean;
};

export function assertLiveDatabaseIdentity(args: {
  expectedDatabase: string;
  liveDatabase: string;
}): {
  ok: boolean;
  reason?: string;
  expectedDatabase?: string;
  liveDatabase?: string;
  database?: string;
};
