export type ParsedOjProblem = {
  platformKey: string;
  externalId: string;
  canonicalUrl: string;
};

type Rule = {
  platformKey: string;
  hosts: string[];
  parse: (pathname: string) => string | null;
  build: (externalId: string) => string | null;
};

const RULES: Rule[] = [
  {
    platformKey: "luogu",
    hosts: ["luogu.com.cn", "www.luogu.com.cn"],
    parse: (p) => {
      const m = /^\/problem\/([A-Za-z0-9]+)\/?$/.exec(p);
      return m?.[1] ?? null;
    },
    build: (id) => `https://www.luogu.com.cn/problem/${id}`,
  },
  {
    platformKey: "codeforces",
    hosts: ["codeforces.com", "www.codeforces.com"],
    parse: (p) => {
      const m1 = /^\/problemset\/problem\/(\d+)\/([A-Za-z]\d*)\/?$/.exec(p);
      if (m1?.[1] && m1[2]) return `${m1[1]}${m1[2].toUpperCase()}`;
      const m2 = /^\/contest\/(\d+)\/problem\/([A-Za-z]\d*)\/?$/.exec(p);
      if (m2?.[1] && m2[2]) return `${m2[1]}${m2[2].toUpperCase()}`;
      return null;
    },
    build: (id) => {
      const m = /^(\d+)([A-Za-z]\d*)$/.exec(id);
      if (!m) return null;
      return `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`;
    },
  },
  {
    platformKey: "atcoder",
    hosts: ["atcoder.jp"],
    parse: (p) => {
      const m = /^\/contests\/[^/]+\/tasks\/([A-Za-z0-9_]+)\/?$/.exec(p);
      return m?.[1] ?? null;
    },
    build: (id) => {
      const m = /^([a-z]+\d+)_([a-z0-9]+)$/i.exec(id);
      if (!m) return null;
      return `https://atcoder.jp/contests/${m[1]}/tasks/${m[1]}_${m[2]}`;
    },
  },
];

export const OJ_PLATFORM_HOST_MAP: Record<string, string[]> = {
  luogu: ["luogu.com.cn", "www.luogu.com.cn"],
  codeforces: ["codeforces.com", "www.codeforces.com"],
  atcoder: ["atcoder.jp"],
};

export function isAllowedOjUrl(rawUrl: string, allowedHosts?: string[]): boolean {
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    const hosts = allowedHosts?.length ? allowedHosts.map((h) => h.toLowerCase()) : null;
    if (hosts) return hosts.includes(host);
    return RULES.some((rule) => rule.hosts.includes(host));
  } catch {
    return false;
  }
}

/** Recognises a problem URL for the supported OJ platforms. */
export function parseOjProblemUrl(rawUrl: string): ParsedOjProblem | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const rule = RULES.find((r) => r.hosts.includes(host));
  if (!rule) return null;

  const externalId = rule.parse(url.pathname);
  if (!externalId) return null;

  return {
    platformKey: rule.platformKey,
    externalId,
    canonicalUrl: rule.build(externalId) ?? url.toString(),
  };
}

export function buildOjProblemUrl(platformKey: string, externalId: string): string | null {
  const rule = RULES.find((r) => r.platformKey === platformKey);
  return rule?.build(externalId) ?? null;
}

export function externalSubmissionUrl(platformKey: string, externalId: string): string | null {
  switch (platformKey) {
    case "luogu":
      return `https://www.luogu.com.cn/record/${externalId}`;
    case "codeforces":
      return `https://codeforces.com/contest/${externalId.split("/")[0]}/submission/${externalId.split("/")[1] ?? ""}`;
    case "atcoder":
      return `https://atcoder.jp/contests/${externalId}`;
    default:
      return null;
  }
}
