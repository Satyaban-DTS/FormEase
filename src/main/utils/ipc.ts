import type { IpcMainInvokeEvent } from 'electron'

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string }

export function ipcSuccess<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

export function ipcError(code: string, error: string): IpcResult<never> {
  return { ok: false, error, code }
}

export function validateSender(event: IpcMainInvokeEvent): boolean {
  // In development, allow localhost
  const url = event.senderFrame?.url ?? ''
  if (url.startsWith('http://localhost') || url.startsWith('file://')) {
    return true
  }
  return false
}
