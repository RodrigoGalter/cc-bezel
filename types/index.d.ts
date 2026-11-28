export type BezelRepo = { project: string; branch: string | null }
export type BezelLimits = { fiveHour: number | null; sevenDay: number | null }

declare module 'claude-code' {
  interface PluginState {
    'cc-bezel': { repo: BezelRepo; limits: BezelLimits }
  }
}
