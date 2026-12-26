import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const url = 'http://127.0.0.1:18786'
const python = process.platform === 'win32' ? '.venv\\Scripts\\python.exe' : '.venv/bin/python'
const data = process.env.CF_TEST_DATA || (process.env.CF_TEST_DATA = mkdtempSync(join(tmpdir(), 'cf-ui-')))
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  retries: 0,
  timeout: 25000,
  reporter: 'list',
  use: {
    baseURL: url,
    locale: 'zh-CN',
    viewport: { width: 1400, height: 950 },
    channel: process.env.CF_BROWSER || undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: python + ' -m catalogflow --port 18786 --offline',
    cwd: '..',
    env: { CATALOGFLOW_DATA: data },
    url: url + '/api/v1/status',
    reuseExistingServer: false,
    timeout: 30000,
    stdout: 'ignore',
  },
})
