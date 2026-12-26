import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  build: {
    license: true,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          // Keep the shared UI runtime cacheable across changes to the application.
          if (!id.includes('/node_modules/')) return
          if (/\/(react|react-dom|scheduler)\//.test(id)) return 'react'
          if (id.includes('/node_modules/antd/')) return 'antd'
          if (
            id.includes('/node_modules/@ant-design/') ||
            id.includes('/node_modules/@rc-component/') ||
            id.includes('/node_modules/rc-')
          )
            return 'controls'
        },
      },
    },
  },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8796' } },
})
