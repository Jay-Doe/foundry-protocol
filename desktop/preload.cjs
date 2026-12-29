const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('foundryDesktop', {
  isDesktop: true,
  platform: process.platform,
});
