import { defineManifest } from '@crxjs/vite-plugin'
import pkg from './package.json' with { type: 'json' }

export default defineManifest({
  manifest_version: 3,
  name: 'Cairn',
  description: 'Copy the current page as a Roam Research block: clean link, title, description and tags.',
  version: pkg.version,
  icons: {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'Cairn: copy for Roam',
    default_icon: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
    },
  },
  // Runs the AI so it carries on when the popup closes
  //
  background: {
    service_worker: 'src/background.ts',
    type: 'module',
  },
  // activeTab + scripting: read the page you're on, only when you open the popup
  // storage: settings and tag counts
  // (No clipboardWrite: the popup copies with navigator.clipboard after a click or key)
  //
  permissions: ['activeTab', 'scripting', 'storage'],
  commands: {
    _execute_action: {
      suggested_key: { default: 'Alt+Shift+R', mac: 'Alt+Shift+R' },
      description: 'Open Cairn',
    },
  },
})
