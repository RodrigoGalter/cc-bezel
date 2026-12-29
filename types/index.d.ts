export type BezelRepo = { project: string; branch: string | null }
export type BezelCache = { at: number | null; ttlMs: number }
export type BezelModel = { model: string | null; effort: string | null }
export type BezelContext = { percent: number | null; window: number | null }
export type BezelLimits = { fiveHour: number | null; sevenDay: number | null }

declare module 'claude-code' {
  interface PluginState {
    'cc-bezel': { repo: BezelRepo; limits: BezelLimits; cache: BezelCache; tick: number; steAuto: boolean; model: BezelModel; context: BezelContext }
  }
}
