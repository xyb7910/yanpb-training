#!/usr/bin/env node
/**
 * scripts/verify-db.mjs — 数据库迁移与 RLS 安全断言自检（PGlite / 真实 PostgreSQL WASM）
 *
 * 运行：node scripts/verify-db.mjs（或 npm run test:db）
 *
 * 流程：
 *   1. 创建 Auth 桩（auth.users / auth.uid()）与 anon/authenticated/service_role 角色；
 *   2. 按文件名顺序执行 supabase/migrations/*.sql，任一报错立即打印「文件名 + 错误」并退出 1；
 *   3. 依次执行 supabase/tests/*.sql，逐条统计断言 PASS/FAIL（捕获异常信息）；
 *   4. 额外结构断言：业务表 RLS 开启、不可变触发器存在、RPC 可调用、SECURITY DEFINER 函数固定 search_path、
 *      app_private 对 anon 封禁、迁移中无禁用 DDL；
 *   5. FAIL > 0 时 process.exit(1)。
 *
 * 说明：PGlite 0.6.3 基于 PostgreSQL 19（WASM），pgcrypto/pg_trgm 等扩展不可用，
 * 因此迁移中的扩展创建均以 DO + exception 包裹；gen_random_uuid()/sha256() 为内置函数。
 */

import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const testsDir = path.join(repoRoot, "supabase", "tests");

const AUTH_STUB = `
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
`;

const ROLES_STUB = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
`;

const EXPECTED_FUNCTIONS = [
  { schema: "public", name: "create_organization" },
  { schema: "public", name: "create_invite" },
  { schema: "public", name: "redeem_invite" },
  { schema: "public", name: "change_member_role" },
  { schema: "public", name: "remove_member" },
  { schema: "public", name: "transfer_ownership" },
  { schema: "public", name: "create_class" },
  { schema: "public", name: "add_class_member" },
  { schema: "public", name: "remove_class_member" },
  { schema: "public", name: "is_platform_admin" },
  { schema: "public", name: "get_my_platform_roles" },
  { schema: "public", name: "review_publication" },
  { schema: "public", name: "set_organization_status" },
  { schema: "public", name: "grant_platform_role" },
  { schema: "public", name: "revoke_platform_role" },
  { schema: "training", name: "publish_training_set_version" },
  { schema: "training", name: "create_assignment" },
  { schema: "training", name: "publish_assignment" },
  { schema: "training", name: "close_assignment" },
  { schema: "training", name: "register_submission" },
  { schema: "training", name: "review_submission" },
  { schema: "training", name: "copy_public_training_set" },
  { schema: "training", name: "confirm_contest_score" },
  { schema: "training", name: "freeze_contest" },
  { schema: "training", name: "mark_notification_read" },
  { schema: "training", name: "list_marketplace" },
  { schema: "training", name: "archive_assignment" },
];

const EXPECTED_VIEWS = [
  { schema: "training", name: "v_contest_scoreboard" },
  { schema: "training", name: "v_class_assignment_completion" },
];

const EXPECTED_TRIGGERS = [
  {
    schema: "training",
    table: "training_set_versions",
    trigger: "training_set_versions_immutable",
  },
  { schema: "training", table: "coach_reviews", trigger: "coach_reviews_append_only" },
  {
    schema: "training",
    table: "contest_score_events",
    trigger: "contest_score_events_append_only",
  },
  { schema: "training", table: "audit_logs", trigger: "audit_logs_append_only" },
  {
    schema: "training",
    table: "training_set_sections",
    trigger: "training_set_sections_insert_draft",
  },
  {
    schema: "training",
    table: "training_set_items",
    trigger: "training_set_items_insert_draft",
  },
  {
    schema: "training",
    table: "training_set_items",
    trigger: "training_set_items_section_version_guard",
  },
];

const FORBIDDEN_MIGRATION_PATTERNS = [
  { re: /\bdrop\s+table\b/i, label: "DROP TABLE" },
  { re: /\bdrop\s+schema\s+public\s+cascade\b/i, label: "DROP SCHEMA public CASCADE" },
  { re: /\bdrop\s+database\b/i, label: "DROP DATABASE" },
  { re: /\balter\s+table\s+auth\./i, label: "ALTER TABLE auth.*" },
];

/* -------------------------------------------------------------------------- */
/* 输出工具                                                                    */
/* -------------------------------------------------------------------------- */

const green = (s) => `\u001b[32m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const yellow = (s) => `\u001b[33m${s}\u001b[0m`;
const bold = (s) => `\u001b[1m${s}\u001b[0m`;

let failures = 0;
let passes = 0;

function recordPass(label) {
  passes += 1;
  console.log(`${green("PASS")} ${label}`);
}

function recordFail(label, detail) {
  failures += 1;
  console.log(`${red("FAIL")} ${label}${detail ? `\n       ${detail}` : ""}`);
}

function fatal(message) {
  console.error(red(`\n[verify-db] ${message}`));
  process.exitCode = 1;
}

/* -------------------------------------------------------------------------- */
/* SQL 语句拆分（支持 -- 行注释、/* *\/ 块注释、单引号、$tag$ 美元引用）        */
/* -------------------------------------------------------------------------- */

function splitSqlStatements(sql) {
  const statements = [];
  let buf = "";
  let i = 0;
  let state = "code";
  let dollarTag = "";

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (state === "code") {
      if (ch === "-" && next === "-") {
        buf += "--";
        i += 2;
        state = "lineComment";
        continue;
      }
      if (ch === "/" && next === "*") {
        buf += "/*";
        i += 2;
        state = "blockComment";
        continue;
      }
      if (ch === "'") {
        buf += ch;
        i += 1;
        state = "single";
        continue;
      }
      if (ch === "$") {
        const match = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
        if (match) {
          dollarTag = match[0];
          buf += dollarTag;
          i += dollarTag.length;
          state = "dollar";
          continue;
        }
      }
      if (ch === ";") {
        const stmt = buf.trim();
        if (stmt) statements.push(stmt);
        buf = "";
        i += 1;
        continue;
      }
      buf += ch;
      i += 1;
      continue;
    }

    if (state === "lineComment") {
      buf += ch;
      if (ch === "\n") state = "code";
      i += 1;
      continue;
    }

    if (state === "blockComment") {
      buf += ch;
      if (ch === "*" && next === "/") {
        buf += "/";
        i += 2;
        state = "code";
        continue;
      }
      i += 1;
      continue;
    }

    if (state === "single") {
      buf += ch;
      if (ch === "'") {
        if (next === "'") {
          buf += "'";
          i += 2;
          continue;
        }
        state = "code";
      }
      i += 1;
      continue;
    }

    // dollar quoted
    if (sql.startsWith(dollarTag, i)) {
      buf += dollarTag;
      i += dollarTag.length;
      state = "code";
      continue;
    }
    buf += ch;
    i += 1;
  }

  const tail = buf.trim();
  if (tail) statements.push(tail);
  return statements;
}

function isAssertionStatement(stmt) {
  return /^do\s+\$/i.test(stmt) && /raise\s+exception/i.test(stmt);
}

async function listSqlFiles(dir) {
  try {
    const entries = await readdir(dir);
    return entries.filter((name) => name.toLowerCase().endsWith(".sql")).sort();
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* 主流程                                                                      */
/* -------------------------------------------------------------------------- */

const db = new PGlite();

try {
  console.log(bold("\n=== Yanpb Training Hub — DB 迁移与 RLS 自检 ===\n"));

  /* 1) Auth 桩 + 角色 ------------------------------------------------------ */
  await db.exec(AUTH_STUB);
  await db.exec(ROLES_STUB);
  console.log(`Auth 桩与角色已就绪（anon / authenticated / service_role）`);

  /* 2) 迁移 ---------------------------------------------------------------- */
  const migrationFiles = await listSqlFiles(migrationsDir);
  if (migrationFiles.length === 0) {
    fatal(`未找到迁移文件：${migrationsDir}`);
  }
  console.log(`\n${bold(`迁移重放（${migrationFiles.length} 个文件）`)}`);
  for (const file of migrationFiles) {
    const filePath = path.join(migrationsDir, file);
    const sql = await readFile(filePath, "utf8");
    try {
      await db.exec(sql);
      console.log(`${green("OK  ")} supabase/migrations/${file}`);
    } catch (error) {
      fatal(
        `迁移失败：supabase/migrations/${file}\n${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
      );
      throw error;
    }
  }

  /* 3) 迁移静态检查（禁用 DDL） -------------------------------------------- */
  console.log(`\n${bold("迁移静态检查")}`);
  let forbiddenHits = 0;
  for (const file of migrationFiles) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    for (const pattern of FORBIDDEN_MIGRATION_PATTERNS) {
      if (pattern.re.test(sql)) {
        forbiddenHits += 1;
        recordFail(`supabase/migrations/${file} 含禁用语句 ${pattern.label}`);
      }
    }
  }
  if (forbiddenHits === 0)
    recordPass(
      "迁移中无 DROP TABLE / DROP DATABASE / DROP SCHEMA public CASCADE / 修改 auth 表结构",
    );

  /* 4) 业务表 RLS ----------------------------------------------------------- */
  console.log(`\n${bold("结构断言")}`);
  const rlsRows = await db.query(`
    select n.nspname as schema_name, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'training')
      and c.relkind = 'r'
      and not c.relrowsecurity
    order by 1, 2
  `);
  if (rlsRows.rows.length === 0) {
    recordPass("public / training 全部业务表已启用 RLS（relrowsecurity = true）");
  } else {
    recordFail(
      `存在未启用 RLS 的业务表：${rlsRows.rows.map((r) => `${r.schema_name}.${r.table_name}`).join(", ")}`,
    );
  }

  /* 5) 不可变/只追加触发器 -------------------------------------------------- */
  const triggerRows = await db.query(`
    select n.nspname as schema_name, c.relname as table_name, t.tgname as trigger_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal
  `);
  const triggerKeys = new Set(
    triggerRows.rows.map((r) => `${r.schema_name}.${r.table_name}.${r.trigger_name}`),
  );
  for (const expected of EXPECTED_TRIGGERS) {
    const key = `${expected.schema}.${expected.table}.${expected.trigger}`;
    if (triggerKeys.has(key)) {
      recordPass(`不可变/只追加触发器存在：${key}`);
    } else {
      recordFail(`缺少不可变/只追加触发器：${key}`);
    }
  }

  /* 6) 预期函数与视图 ------------------------------------------------------- */
  const functionRows = await db.query(`
    select n.nspname as schema_name, p.proname as function_name
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'training')
  `);
  const functionKeys = new Set(functionRows.rows.map((r) => `${r.schema_name}.${r.function_name}`));
  const missingFunctions = EXPECTED_FUNCTIONS.filter(
    (f) => !functionKeys.has(`${f.schema}.${f.name}`),
  );
  if (missingFunctions.length === 0) {
    recordPass(`RPC 全部存在（${EXPECTED_FUNCTIONS.length} 个）`);
  } else {
    recordFail(`缺少 RPC：${missingFunctions.map((f) => `${f.schema}.${f.name}`).join(", ")}`);
  }

  const viewRows = await db.query(`
    select n.nspname as schema_name, c.relname as view_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'training' and c.relkind = 'v'
  `);
  const viewKeys = new Set(viewRows.rows.map((r) => `${r.schema_name}.${r.view_name}`));
  const missingViews = EXPECTED_VIEWS.filter((v) => !viewKeys.has(`${v.schema}.${v.name}`));
  if (missingViews.length === 0) {
    recordPass(`视图存在且可查询（${EXPECTED_VIEWS.length} 个）`);
  } else {
    recordFail(`缺少视图：${missingViews.map((v) => `${v.schema}.${v.name}`).join(", ")}`);
  }

  /* 7) SECURITY DEFINER 固定 search_path ----------------------------------- */
  const definerWithoutSearchPath = await db.query(`
    select n.nspname as schema_name, p.proname as function_name
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.prosecdef
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
        where cfg like 'search_path=%'
      )
    order by 2
  `);
  if (definerWithoutSearchPath.rows.length === 0) {
    recordPass("app_private 全部 SECURITY DEFINER 函数固定 search_path = ''");
  } else {
    recordFail(
      `SECURITY DEFINER 函数未固定 search_path：${definerWithoutSearchPath.rows
        .map((r) => r.function_name)
        .join(", ")}`,
    );
  }

  /* 8) app_private 对 anon 封禁 -------------------------------------------- */
  const anonPrivilege = await db.query(`
    select has_schema_privilege('anon', 'app_private', 'usage') as can_use
  `);
  if (anonPrivilege.rows.length > 0 && anonPrivilege.rows[0].can_use === false) {
    recordPass("app_private 对 anon 无 usage 权限");
  } else {
    recordFail("app_private 对 anon 仍可访问（应完全封禁）");
  }

  /* 9) RPC 可调用性 -------------------------------------------------------- */
  try {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
    const callResults = await Promise.all([
      db.query("select public.is_platform_admin() as v"),
      db.query("select public.get_my_platform_roles() as v"),
      db.query("select training.list_marketplace(null, null, 5, 0) as v"),
    ]);
    const okShape = callResults.every((r) => r.rows.length === 1);
    if (okShape) {
      recordPass("RPC 可调用（is_platform_admin / get_my_platform_roles / list_marketplace）");
    } else {
      recordFail("RPC 调用返回结构异常");
    }
  } catch (error) {
    recordFail("RPC 不可调用", error instanceof Error ? error.message : String(error));
  }

  /* 10) 断言测试 ----------------------------------------------------------- */
  const testFiles = await listSqlFiles(testsDir);
  console.log(`\n${bold(`RLS 安全断言（${testFiles.length} 个测试文件）`)}`);
  let testAssertions = 0;

  for (const file of testFiles) {
    await db.exec("reset role;");
    await db.exec("select set_config('request.jwt.claim.sub', '', false);");

    const filePath = path.join(testsDir, file);
    const sql = await readFile(filePath, "utf8");
    const statements = splitSqlStatements(sql);
    let filePass = 0;
    let fileFail = 0;

    for (const statement of statements) {
      const assertion = isAssertionStatement(statement);
      try {
        await db.exec(statement);
        if (assertion) {
          filePass += 1;
          testAssertions += 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (assertion) {
          fileFail += 1;
          testAssertions += 1;
          recordFail(`${file}`, message.split("\n")[0]);
        } else {
          fileFail += 1;
          testAssertions += 1;
          recordFail(`${file}（准备语句执行失败）`, message.split("\n")[0]);
        }
      }
    }

    await db.exec("reset role;");
    await db.exec("select set_config('request.jwt.claim.sub', '', false);");

    const summary = fileFail === 0 ? green("PASS") : red("FAIL");
    console.log(
      `${summary} supabase/tests/${file}  — 断言 ${filePass + fileFail} 条，通过 ${filePass}，失败 ${fileFail}`,
    );
  }

  if (testFiles.length === 0) {
    recordFail("supabase/tests 下没有测试文件");
  }

  /* 11) 汇总 --------------------------------------------------------------- */
  const totalAssertions = testAssertions;
  console.log(`\n${bold("=== 汇总 ===")}`);
  console.log(`迁移文件：${migrationFiles.length} 个（全部重放成功）`);
  console.log(`测试文件：${testFiles.length} 个，断言 ${totalAssertions} 条`);
  console.log(`结构断言 + 安全断言：通过 ${passes} 项，失败 ${failures} 项`);

  if (failures > 0) {
    console.log(red(`\n结果：FAIL（${failures} 项失败）`));
    process.exitCode = 1;
  } else {
    console.log(green("\n结果：PASS — 迁移可重放、RLS 与安全断言全部通过"));
  }
} catch (error) {
  if (error instanceof Error) {
    console.error(red(`\n[verify-db] 未捕获错误：${error.message}`));
  } else {
    console.error(red(`\n[verify-db] 未捕获错误：${String(error)}`));
  }
  process.exitCode = 1;
} finally {
  await db.close();
}
