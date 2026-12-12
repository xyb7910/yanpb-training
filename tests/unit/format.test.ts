import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  formatDate,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatShortDate,
  initials,
  toDateTimeLocalValue,
} from "@/lib/format";

describe("formatDateTime — Asia/Shanghai", () => {
  it("把 UTC ISO 字符串换算为东八区时间", () => {
    expect(formatDateTime("2024-01-15T00:00:00Z")).toBe("2024/01/15 08:00");
    expect(formatDateTime("2024-06-30T16:30:00Z")).toBe("2024/07/01 00:30");
  });

  it("跨日时日期同步 +8 小时滚动", () => {
    // UTC 2024-01-01 20:00 => 上海 2024-01-02 04:00
    expect(formatDateTime("2024-01-01T20:00:00Z")).toBe("2024/01/02 04:00");
    // UTC 2024-12-31 18:00 => 上海 2025-01-01 02:00（跨年）
    expect(formatDateTime("2024-12-31T18:00:00Z")).toBe("2025/01/01 02:00");
  });

  it("接受 Date 实例", () => {
    expect(formatDateTime(new Date("2024-01-15T00:00:00Z"))).toBe("2024/01/15 08:00");
  });

  it("空值与非法值返回占位符", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime(undefined)).toBe("—");
    expect(formatDateTime("")).toBe("—");
    expect(formatDateTime("not-a-date")).toBe("—");
  });
});

describe("formatDate — Asia/Shanghai", () => {
  it("按东八区取日期（UTC 晚上会跨到次日）", () => {
    expect(formatDate("2024-01-15T00:00:00Z")).toBe("2024/01/15");
    expect(formatDate("2024-01-01T20:00:00Z")).toBe("2024/01/02");
    expect(formatDate(new Date(Date.UTC(2024, 5, 30, 16, 30)))).toBe("2024/07/01");
  });

  it("空值与非法值返回占位符", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("bad")).toBe("—");
  });
});

describe("formatShortDate", () => {
  it("只显示月日，且按东八区换算", () => {
    expect(formatShortDate("2024-01-15T00:00:00Z")).toBe("01/15");
    expect(formatShortDate("2024-01-01T20:00:00Z")).toBe("01/02");
    expect(formatShortDate(null)).toBe("—");
  });
});

describe("formatPercent", () => {
  it("小数转百分比，可指定小数位", () => {
    expect(formatPercent(0.123)).toBe("12%");
    expect(formatPercent(0.123, 1)).toBe("12.3%");
    expect(formatPercent(0.125, 1)).toBe("12.5%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(0)).toBe("0%");
  });

  it("空值与 NaN 返回占位符", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(undefined)).toBe("—");
    expect(formatPercent(Number.NaN)).toBe("—");
  });
});

describe("formatDuration", () => {
  it("按小时/分钟显示", () => {
    expect(formatDuration(0)).toBe("0 分钟");
    expect(formatDuration(59)).toBe("0 分钟");
    expect(formatDuration(60)).toBe("1 分钟");
    expect(formatDuration(90)).toBe("1 分钟");
    expect(formatDuration(3599)).toBe("59 分钟");
    expect(formatDuration(3600)).toBe("1 小时 0 分钟");
    expect(formatDuration(5400)).toBe("1 小时 30 分钟");
    expect(formatDuration(86400)).toBe("24 小时 0 分钟");
  });

  it("向下取整并夹住负数", () => {
    expect(formatDuration(59.9)).toBe("0 分钟");
    expect(formatDuration(-100)).toBe("0 分钟");
  });

  it("空值与非有限数返回占位符", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
  });
});

describe("formatCountdown", () => {
  it("输出 HH:MM:SS 并补零", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(9)).toBe("00:00:09");
    expect(formatCountdown(61)).toBe("00:01:01");
    expect(formatCountdown(3661)).toBe("01:01:01");
    expect(formatCountdown(90061)).toBe("25:01:01");
  });

  it("负数夹到 0，小数向下取整", () => {
    expect(formatCountdown(-5)).toBe("00:00:00");
    expect(formatCountdown(59.9)).toBe("00:00:59");
  });
});

describe("toDateTimeLocalValue", () => {
  it("生成 datetime-local 可用的东八区字符串", () => {
    expect(toDateTimeLocalValue("2024-01-15T00:00:00Z")).toBe("2024-01-15T08:00");
    expect(toDateTimeLocalValue("2024-01-01T20:30:00Z")).toBe("2024-01-02T04:30");
  });

  it("空值与非法值返回空字符串", () => {
    expect(toDateTimeLocalValue(null)).toBe("");
    expect(toDateTimeLocalValue("bad")).toBe("");
  });
});

describe("initials", () => {
  it("取前两个字符并大写", () => {
    expect(initials("alice")).toBe("AL");
    expect(initials("Bob")).toBe("BO");
    expect(initials("张三")).toBe("张三");
    expect(initials("  Abc  ")).toBe("AB");
  });

  it("空名称返回 ?", () => {
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
    expect(initials(null)).toBe("?");
    expect(initials(undefined)).toBe("?");
  });
});
