import { describe, expect, it } from "vitest";
import {
  buildOjProblemUrl,
  externalSubmissionUrl,
  isAllowedOjUrl,
  OJ_PLATFORM_HOST_MAP,
  parseOjProblemUrl,
} from "@yanpb/shared-types";

describe("parseOjProblemUrl — 洛谷", () => {
  it("解析洛谷题目链接并归一化为 canonical URL", () => {
    expect(parseOjProblemUrl("https://www.luogu.com.cn/problem/P1001")).toEqual({
      platformKey: "luogu",
      externalId: "P1001",
      canonicalUrl: "https://www.luogu.com.cn/problem/P1001",
    });
  });

  it("兼容裸域名与结尾斜杠", () => {
    expect(parseOjProblemUrl("https://luogu.com.cn/problem/P1001/")?.externalId).toBe("P1001");
    expect(parseOjProblemUrl("  https://www.luogu.com.cn/problem/P1001  ")?.externalId).toBe("P1001");
  });
});

describe("parseOjProblemUrl — Codeforces", () => {
  it("解析 /problemset/problem/1900/A", () => {
    expect(parseOjProblemUrl("https://codeforces.com/problemset/problem/1900/A")).toEqual({
      platformKey: "codeforces",
      externalId: "1900A",
      canonicalUrl: "https://codeforces.com/problemset/problem/1900/A",
    });
  });

  it("解析 /contest/1900/problem/A 并统一为大写字母", () => {
    const parsed = parseOjProblemUrl("https://codeforces.com/contest/1900/problem/a");
    expect(parsed?.platformKey).toBe("codeforces");
    expect(parsed?.externalId).toBe("1900A");
    expect(parsed?.canonicalUrl).toBe("https://codeforces.com/problemset/problem/1900/A");
  });
});

describe("parseOjProblemUrl — AtCoder", () => {
  it("解析 abc300_a", () => {
    expect(parseOjProblemUrl("https://atcoder.jp/contests/abc300/tasks/abc300_a")).toEqual({
      platformKey: "atcoder",
      externalId: "abc300_a",
      canonicalUrl: "https://atcoder.jp/contests/abc300/tasks/abc300_a",
    });
  });
});

describe("parseOjProblemUrl — 反例", () => {
  it("非白名单域名返回 null", () => {
    expect(parseOjProblemUrl("https://example.com/problem/P1001")).toBeNull();
    expect(parseOjProblemUrl("https://www.luogu.com/problem/P1001")).toBeNull();
    expect(parseOjProblemUrl("https://codeforces.com.evil.io/problemset/problem/1900/A")).toBeNull();
  });

  it("非法 URL 返回 null", () => {
    expect(parseOjProblemUrl("")).toBeNull();
    expect(parseOjProblemUrl("not a url")).toBeNull();
    expect(parseOjProblemUrl("ftp://www.luogu.com.cn/problem/P1001")).toBeNull();
    expect(parseOjProblemUrl("javascript:alert(1)")).toBeNull();
  });

  it("白名单域名但路径不匹配返回 null", () => {
    expect(parseOjProblemUrl("https://www.luogu.com.cn/problem/")).toBeNull();
    expect(parseOjProblemUrl("https://www.luogu.com.cn/contest/123")).toBeNull();
    expect(parseOjProblemUrl("https://codeforces.com/problemset/problem/1900")).toBeNull();
    expect(parseOjProblemUrl("https://atcoder.jp/contests/abc300")).toBeNull();
  });
});

describe("buildOjProblemUrl", () => {
  it("按平台生成标准题面链接", () => {
    expect(buildOjProblemUrl("luogu", "P1001")).toBe("https://www.luogu.com.cn/problem/P1001");
    expect(buildOjProblemUrl("codeforces", "1900A")).toBe(
      "https://codeforces.com/problemset/problem/1900/A",
    );
    expect(buildOjProblemUrl("codeforces", "1900a")).toBe(
      "https://codeforces.com/problemset/problem/1900/a",
    );
    expect(buildOjProblemUrl("atcoder", "abc300_a")).toBe(
      "https://atcoder.jp/contests/abc300/tasks/abc300_a",
    );
  });

  it("无法识别的平台或编号返回 null", () => {
    expect(buildOjProblemUrl("nowcoder", "1")).toBeNull();
    expect(buildOjProblemUrl("codeforces", "abc")).toBeNull();
    expect(buildOjProblemUrl("atcoder", "abc300")).toBeNull();
  });

  it("build 与 parse 互为逆运算（round-trip）", () => {
    for (const [platform, id] of [
      ["luogu", "P1001"],
      ["codeforces", "1900A"],
      ["atcoder", "abc300_a"],
    ] as const) {
      const url = buildOjProblemUrl(platform, id);
      expect(url).not.toBeNull();
      expect(parseOjProblemUrl(url as string)?.externalId).toBe(id);
      expect(parseOjProblemUrl(url as string)?.platformKey).toBe(platform);
    }
  });
});

describe("isAllowedOjUrl", () => {
  it("不带 allowedHosts 时使用内置 OJ 白名单", () => {
    expect(isAllowedOjUrl("https://www.luogu.com.cn/problem/P1001")).toBe(true);
    expect(isAllowedOjUrl("https://codeforces.com/problemset/problem/1900/A")).toBe(true);
    expect(isAllowedOjUrl("https://atcoder.jp/contests/abc300/tasks/abc300_a")).toBe(true);
    expect(isAllowedOjUrl("https://example.com/problem/P1001")).toBe(false);
  });

  it("带 allowedHosts 时只接受显式主机（覆盖内置白名单）", () => {
    expect(isAllowedOjUrl("https://oj.school.edu/problem/42", ["oj.school.edu"])).toBe(true);
    expect(isAllowedOjUrl("https://OJ.SCHOOL.EDU/problem/42", ["oj.school.edu"])).toBe(true);
    expect(isAllowedOjUrl("https://www.luogu.com.cn/problem/P1001", ["oj.school.edu"])).toBe(false);
    // 空数组视为“未提供”，回落到内置白名单。
    expect(isAllowedOjUrl("https://www.luogu.com.cn/problem/P1001", [])).toBe(true);
  });

  it("拒绝非 http(s) 协议与非法字符串", () => {
    expect(isAllowedOjUrl("ftp://www.luogu.com.cn/problem/P1001")).toBe(false);
    expect(isAllowedOjUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedOjUrl("")).toBe(false);
    expect(isAllowedOjUrl("not a url")).toBe(false);
  });

  it("内置主机映射覆盖三个 OJ 平台", () => {
    expect(OJ_PLATFORM_HOST_MAP.luogu).toContain("www.luogu.com.cn");
    expect(OJ_PLATFORM_HOST_MAP.codeforces).toContain("codeforces.com");
    expect(OJ_PLATFORM_HOST_MAP.atcoder).toContain("atcoder.jp");
  });
});

describe("externalSubmissionUrl", () => {
  it("生成外部提交记录链接，未知平台返回 null", () => {
    expect(externalSubmissionUrl("luogu", "123456")).toBe("https://www.luogu.com.cn/record/123456");
    expect(externalSubmissionUrl("atcoder", "abc300_a")).toBe("https://atcoder.jp/contests/abc300_a");
    expect(externalSubmissionUrl("unknown", "1")).toBeNull();
  });
});
