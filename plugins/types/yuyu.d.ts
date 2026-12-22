// Trial Yuyu Code calls and Platform 2 page hooks matching yuyu-code's packages/plugin-api.
// Kept separate from types/index.d.ts so upstream Kettu type syncs stay conflict-free.

import type {
  PluginJobCancelInput,
  PluginJobCancelResult,
  PluginJobChangedEvent,
  PluginJobGetInput,
  PluginJobListInput,
  PluginJobListResult,
  PluginJobRetryDownloadInput,
  PluginJobSnapshot,
  PluginJobSubmitInput,
  PluginJobSubmitResult,
  PluginPageActionRequest,
  PluginPageActionResult,
  PluginPageClosedEvent,
  PluginPageData,
  PluginPageDataRequest,
  PluginPagesInvalidateInput,
  PluginPagesInvalidateResult,
} from './v2'

export interface ProfileListInput {
  template?: string
}

export interface ProfileRow {
  id: string
  label: string
  kind: 'endpoint'
  model: string
  enabled: boolean
  isDefault: boolean
  revision: number
  secretState: 'missing' | 'set' | 'reenter' | 'locked'
}

export type ProfileManageInput =
  | { template: string; action: 'add'; id?: never }
  | { template: string; action: 'edit' | 'copy' | 'disable' | 'delete' | 'setDefault'; id: string }

export interface ProfilePending {
  pending: string
}

export interface ProfileSecretInput {
  key: string
}

export interface YuyuApiInfo {
  app: 'yuyu-code' | (string & {})
  appVersion: string | null
  kettuVersion: string
  api: number
  apiVersions: number[]
  platforms?: number[]
  capabilities?: string[]
  limits?: {
    pages: number
    sidebar: number
    profiles: number
    profileInstances: number
    operations: number
    idChars: number
    mediaItems: number
    resultRules: number
    parameterDepth: number
    descriptorBytes: number
  }
  calls: string[]
  events: string[]
  granted: string[]
}

declare module './index' {
  interface KettuCalls {
    'yuyu.api.info': { args: []; result: YuyuApiInfo }
    'yuyu.profiles.list': { args: [options: ProfileListInput]; result: ProfileRow[] }
    'yuyu.profiles.manage': { args: [options: ProfileManageInput]; result: ProfilePending }
    'yuyu.settings.secret': { args: [options: ProfileSecretInput]; result: string | null }
    'yuyu.pages.invalidate': {
      args: [options: PluginPagesInvalidateInput]
      result: PluginPagesInvalidateResult
    }
    'yuyu.jobs.submit': { args: [options: PluginJobSubmitInput]; result: PluginJobSubmitResult }
    'yuyu.jobs.get': { args: [options: PluginJobGetInput]; result: PluginJobSnapshot }
    'yuyu.jobs.list': { args: [options?: PluginJobListInput]; result: PluginJobListResult }
    'yuyu.jobs.cancel': { args: [options: PluginJobCancelInput]; result: PluginJobCancelResult }
    'yuyu.jobs.retryDownload': {
      args: [options: PluginJobRetryDownloadInput]
      result: PluginJobSubmitResult
    }
  }

  interface KettuEvents {
    'yuyu.page.data': PluginPageDataRequest
    'yuyu.page.action': PluginPageActionRequest
    'yuyu.page.closed': PluginPageClosedEvent
    'yuyu.job.changed': PluginJobChangedEvent
  }

  interface KettuHookResults {
    'yuyu.page.data': PluginPageData | void
    'yuyu.page.action': PluginPageActionResult | void
  }
}
