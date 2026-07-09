import type { KokoroApi } from './index'

declare global {
  interface Window {
    kokoro: KokoroApi
  }
}

export {}
