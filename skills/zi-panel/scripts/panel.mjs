import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 适配表是机械层知识：正文只写角色与档位，工具名与参数留在这里。
// 未验证的条目必须在 index.md 里标注，不能当成已验证能力。
const ADAPTERS = {
  claude: { args: (brief) => ['-p', brief, '--output-format', 'text'], verified: true },
  codex: { args: (brief) => ['exec', brief], verified: false },
  gemini: { args: (brief) => ['-p', brief], verified: false },
};

export const KNOWN_CLIS = Object.keys(ADAPTERS);

const DEGRADE_HINT = '无可用 headless CLI，降级档③（同模型多视角）或人肉版';

export function buildCommand(cli, briefText) {
  const adapter = ADAPTERS[cli];
  if (adapter === undefined) {
    return null;
  }
  return { cmd: cli, args: adapter.args(briefText) };
}

export function parsePanelArgs(argv) {
  const options = { brief: null, clis: 'auto', out: null, timeoutSec: 600 };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!['--brief', '--out', '--clis', '--timeoutSec'].includes(token)) {
      return { ok: false, error: `未识别参数：${token}` };
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      return { ok: false, error: `${token} 缺少取值` };
    }
    index += 1;
    if (token === '--brief') {
      options.brief = value;
    } else if (token === '--out') {
      options.out = value;
    } else if (token === '--clis') {
      options.clis = value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '');
    } else {
      const seconds = Number(value);
      if (!Number.isFinite(seconds) || seconds <= 0) {
        return { ok: false, error: `--timeoutSec 必须是正数，收到：${value}` };
      }
      options.timeoutSec = seconds;
    }
  }

  if (options.brief === null) {
    return { ok: false, error: '缺少 --brief' };
  }
  if (options.out === null) {
    return { ok: false, error: '缺少 --out' };
  }
  return { ok: true, options };
}

export function probeClis(names, io = {}) {
  const run = io.spawnSync ?? spawnSync;
  const available = [];
  const missing = [];
  for (const name of names) {
    try {
      const result = run(name, ['--version']);
      if (result.error !== undefined && result.error !== null) {
        missing.push({ name, reason: result.error.message });
        continue;
      }
      if (result.status === 0) {
        available.push(name);
      } else {
        missing.push({ name, reason: `退出码 ${result.status ?? 'null'}` });
      }
    } catch (error) {
      missing.push({ name, reason: error.message });
    }
  }
  return { available, missing };
}

function writeText(path, content) {
  writeFileSync(path, content, 'utf8');
}

function runOne(cli, briefText, options, io) {
  return new Promise((resolvePromise) => {
    const dir = join(options.outDir, cli);
    mkdirSync(dir, { recursive: true });

    const fail = (reason, detail) => {
      writeText(join(dir, 'error.txt'), `${reason}\n\n${detail}\n`);
    };

    const command = buildCommand(cli, briefText);
    if (command === null) {
      fail('未知 CLI，适配表里没有', cli);
      resolvePromise({ cli, reason: '未知 CLI', status: 'failed' });
      return;
    }

    let settled = false;
    let timer = null;
    let stdoutText = '';
    let stderrText = '';

    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      resolvePromise(result);
    };

    let child;
    try {
      child = io.spawn(command.cmd, command.args, { cwd: dir });
    } catch (error) {
      fail('启动失败', error.message);
      finish({ cli, reason: error.message, status: 'failed' });
      return;
    }

    child.stdout?.on('data', (chunk) => {
      stdoutText += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderrText += String(chunk);
    });
    child.on('error', (error) => {
      fail('启动失败', error.message);
      finish({ cli, reason: error.message, status: 'failed' });
    });
    child.on('close', (code) => {
      if (settled) {
        return;
      }
      if (code === 0) {
        writeText(join(dir, 'report.md'), stdoutText);
        finish({ cli, status: 'ran' });
        return;
      }
      fail(`退出码 ${code ?? 'null'}`, stderrText);
      finish({ cli, reason: `退出码 ${code ?? 'null'}`, status: 'failed' });
    });

    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // 进程可能已经退出，忽略。
      }
      fail(`超时 ${options.timeoutSec}s`, stderrText);
      finish({ cli, reason: `超时 ${options.timeoutSec}s`, status: 'timeout' });
    }, options.timeoutSec * 1000);
  });
}

function renderIndex(options, results, available) {
  const unverified = available.filter((name) => ADAPTERS[name]?.verified === false);
  const rows = results.map((result) => {
    const dropout = result.status === 'ran' ? '' : '（dropout）';
    return `| ${result.cli} | ${result.status}${dropout} | ${result.reason ?? ''} |`;
  });
  return [
    '# 评审团运行记录',
    '',
    `- brief: ${options.brief}`,
    `- 时间: ${options.timestamp}`,
    `- 超时: ${options.timeoutSec}s 每路`,
    unverified.length === 0 ? '- 适配表：全部条目已验证' : `- 未验证适配：${unverified.join(', ')}`,
    '',
    '| CLI | 状态 | 备注 |',
    '|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

export async function runPanel(options, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const briefPath = resolve(cwd, options.brief);
  if (!existsSync(briefPath)) {
    stderr.write(`brief 文件不存在：${briefPath}\n`);
    return 2;
  }

  const names = options.clis === 'auto' ? KNOWN_CLIS : options.clis;
  const probe = probeClis(names, io);
  if (probe.available.length === 0) {
    stderr.write(`${DEGRADE_HINT}\n`);
    for (const item of probe.missing) {
      stderr.write(`  - ${item.name}: ${item.reason}\n`);
    }
    return 2;
  }

  const outDir = resolve(cwd, options.out);
  mkdirSync(outDir, { recursive: true });
  const briefText = readFileSync(briefPath, 'utf8');
  const now = io.now ?? (() => new Date());
  const context = { ...options, brief: options.brief, outDir, timeoutSec: options.timeoutSec };

  const results = await Promise.all(
    probe.available.map((cli) => runOne(cli, briefText, context, io)),
  );

  writeText(
    join(outDir, 'index.md'),
    renderIndex({ ...context, timestamp: now().toISOString() }, results, probe.available),
  );
  stdout.write(`评审团完成：${probe.available.length} 路，${results.filter((item) => item.status === 'ran').length} 路成功\n`);
  return results.some((item) => item.status !== 'ran') ? 1 : 0;
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  const parsed = parsePanelArgs(process.argv.slice(2));
  if (parsed.ok === false) {
    process.stderr.write(`${parsed.error}\n`);
    process.exitCode = 2;
  } else {
    process.exitCode = await runPanel(parsed.options);
  }
}
