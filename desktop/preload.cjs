const { contextBridge } = require('electron');

const isDev = process.argv.includes('--foundry-dev=1');

contextBridge.exposeInMainWorld('foundryDesktop', {
  isDesktop: true,
  isDev,
  platform: process.platform,
});
