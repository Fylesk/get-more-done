/// <reference types="vite/client" />

import type { NagApi } from '@shared/types'

declare global {
  interface Window {
    nag: NagApi
  }
}

export {}
