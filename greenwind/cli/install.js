const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { colors } = require('./terminal');
const { powershellScript, clinkScript, bashScript } = require('./completion');

const ENTRY = path.join(__dirname, '..', 'import-map.js');
const BEGIN = '# >>> greenwind completion >>>';
const END = '# <<< greenwind completion <<<';
const BLOCK = /# >>> greenwind completion >>>[\s\S]*?# <<< greenwind completion <<<\r?\n?/g;
const BOM = '\ufeff';

function write(file, content, label) {
    const current = fs.existsSync(file) && fs.readFileSync(file, 'utf-8') === content;
    if (!current) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
    console.log(`${colors.green}[${current ? 'OK' : 'SET'}]${colors.reset} ${label}: ${file}`);
}

/** $PROFILE of each installed PowerShell, read as character codes because the console's code page mangles accents. */
function powershellProfiles() {
    return ['powershell', 'pwsh'].flatMap(shell => {
        try {
            const codes = execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command',
                "[int[]][char[]]$PROFILE.CurrentUserCurrentHost -join ','"], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
            return [String.fromCharCode(...codes.trim().split(',').map(Number))];
        } catch {
            return [];
        }
    });
}

/** Puts the marked block at the end of the profile, or refreshes it; the old profile stays beside it as .bak. */
function addToProfile(file) {
    const raw = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.from(BOM);
    const old = raw.toString('utf-8');
    if (!Buffer.from(old).equals(raw)) {
        console.log(`${colors.yellow}[SKIP]${colors.reset} ${file} is not UTF-8 and was left alone.`);
        return;
    }
    const newline = old.includes('\r\n') || old === BOM ? '\r\n' : '\n';
    const kept = old.replace(BLOCK, '').trimEnd();
    const block = [BEGIN, ". (Join-Path $env:LOCALAPPDATA 'greenwind/completion.ps1')", END, ''].join(newline);
    const start = old.startsWith(BOM) && !kept.startsWith(BOM) ? BOM : '';
    const content = start + (kept ? kept + newline.repeat(2) : '') + block;
    if (fs.existsSync(file) && content !== old)
        fs.writeFileSync(`${file}.bak`, raw);
    write(file, content, 'PowerShell profile');
}

/** The folder Clink loads scripts from, or null when it does not start with cmd.exe. */
function clinkFolder(localAppData) {
    const autorun = ['HKCU', 'HKLM'].map(hive => {
        try {
            return execFileSync('reg', ['query', `${hive}\\Software\\Microsoft\\Command Processor`, '/v', 'AutoRun'],
                { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
        } catch {
            return '';
        }
    }).join(' ');
    if (!/clink/i.test(autorun))
        return null;
    const match = /--profile\s+(?:"([^"]+)"|(\S+))/.exec(autorun);
    if (!match)
        return path.join(localAppData, 'clink');
    return (match[1] || match[2]).replace(/^~/, os.homedir()).replace(/%(\w+)%/g, (all, name) => process.env[name] ?? all);
}

function installWindows(commands) {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    write(path.join(localAppData, 'Microsoft', 'WindowsApps', 'greenwind.cmd'),
        `@echo off\r\n"${process.execPath}" "${ENTRY}" %*\r\n`, 'command');
    write(path.join(localAppData, 'greenwind', 'completion.ps1'), BOM + powershellScript(commands), 'PowerShell completion');
    powershellProfiles().forEach(addToProfile);
    const clink = clinkFolder(localAppData);
    if (clink)
        write(path.join(clink, 'greenwind.lua'), clinkScript(commands), 'cmd.exe (Clink) completion');
}

function installPosix(commands) {
    const launcher = path.join(os.homedir(), '.local', 'bin', 'greenwind');
    write(launcher, `#!/bin/sh\nexec "${process.execPath}" "${ENTRY}" "$@"\n`, 'command');
    fs.chmodSync(launcher, 0o755);
    write(path.join(os.homedir(), '.local', 'share', 'bash-completion', 'completions', 'greenwind'), bashScript(commands), 'bash completion');
    if (!(process.env.PATH || '').split(path.delimiter).includes(path.dirname(launcher)))
        console.log(`${colors.yellow}[TODO]${colors.reset} Add ${path.dirname(launcher)} to your PATH.`);
}

function install(commands) {
    (process.platform === 'win32' ? installWindows : installPosix)(commands);
    console.log(`Done. Open a new terminal, type ${colors.brand}greenwind${colors.reset} and a space, then press Tab.`);
}

module.exports = { install, addToProfile };
