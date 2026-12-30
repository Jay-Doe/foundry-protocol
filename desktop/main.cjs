const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const isDev = process.env.FOUNDRY_DEV === '1' || !app.isPackaged;

let serverProcess = null;
let mainWindow = null;

function resolveBunBinary() {
  const candidates = [
    process.env.BUN_BIN,
    path.join(os.homedir(), '.bun', 'bin', 'bun'),
    '/opt/homebrew/bin/bun',
    '/usr/local/bin/bun',
    'bun',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate === 'bun') return candidate;
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'bun';
}

function buildVimSafeMenu() {
  // Never bind Ctrl+* accelerators (Ctrl+R, Ctrl+W, Ctrl+F, Ctrl+D, Ctrl+U, Ctrl+B, Ctrl+N, Ctrl+P, Ctrl+[)
  // so CodeMirror Vim receives every Vim keystroke natively without browser interception.
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }

  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isDev
          ? [
              { type: 'separator' },
              {
                label: 'Reload App',
                accelerator: 'Command+Shift+R',
                click: () => mainWindow?.webContents.reloadIgnoringCache(),
              },
              {
                label: 'Toggle Developer Tools',
                accelerator: 'Command+Alt+I',
                click: () => mainWindow?.webContents.toggleDevTools(),
              },
            ]
          : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function startLocalServer(dataDir) {
  return new Promise((resolve, reject) => {
    const bunBin = resolveBunBinary();
    const port = process.env.PORT ?? '0';
    const child = spawn(bunBin, ['server/index.ts'], {
      cwd: projectRoot,
      env: {
        ...process.env,
        PORT: port,
        FOUNDRY_DESKTOP: '1',
        FOUNDRY_DEV: isDev ? '1' : '0',
        FOUNDRY_DATA_DIR: dataDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProcess = child;

    let settled = false;
    let stderrBuffer = '';
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Timed out waiting for local Bun server.\n${stderrBuffer}`));
      }
    }, 15_000);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      process.stdout.write(chunk);
      const match = chunk.match(/FOUNDRY_READY (http:\/\/127\.0\.0\.1:\d+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(match[1]);
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => {
      stderrBuffer += chunk;
      process.stderr.write(chunk);
    });

    child.on('error', err => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on('exit', code => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Local Bun server exited early with code ${code}.\n${stderrBuffer}`));
      }
    });
  });
}

function stopLocalServer() {
  if (!serverProcess) return;
  const child = serverProcess;
  serverProcess = null;
  if (!child.killed) {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (!child.killed) child.kill('SIGKILL');
    }, 1500).unref();
  }
}

async function createWindow() {
  const dataDir = path.join(app.getPath('userData'), 'workspace');
  fs.mkdirSync(dataDir, { recursive: true });

  const url = await startLocalServer(dataDir);
  buildVimSafeMenu();

  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0c0d13',
    title: 'foundry_protocol',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--foundry-dev=${isDev ? '1' : '0'}`],
    },
  });
  mainWindow = win;

  win.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (/^https?:\/\//.test(targetUrl)) void shell.openExternal(targetUrl);
    return { action: 'deny' };
  });

  win.webContents.on('before-input-event', (event, input) => {
    // Support DevTools toggle in dev mode without sacrificing any Vim Ctrl+* shortcuts.
    if (isDev && input.type === 'keyDown' && input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => {
    win.show();
    if (process.env.FOUNDRY_SMOKE_TEST === '1') {
      setTimeout(() => app.quit(), 1200);
    }
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  await win.loadURL(url);
}

app.setName('foundry_protocol');

app.whenReady().then(createWindow).catch(err => {
  console.error('Failed to launch foundry_protocol desktop app:', err);
  stopLocalServer();
  app.exit(1);
});

app.on('before-quit', () => {
  stopLocalServer();
});

app.on('window-all-closed', () => {
  stopLocalServer();
  app.quit();
});
