import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { BezelCache, BezelLimits, BezelRepo } from '../types'

const repo = atom(
  { plugin: 'cc-bezel', key: 'repo' } as const,
  { project: '', branch: null } as BezelRepo,
)
const limits = atom(
  { plugin: 'cc-bezel', key: 'limits' } as const,
  { fiveHour: null, sevenDay: null } as BezelLimits,
)

const cache = atom(
  { plugin: 'cc-bezel', key: 'cache' } as const,
  { at: null, ttlMs: 3_600_000 } as BezelCache,
)
// the last time the fill was recomputed: a write redraws the bar
const tick = atom({ plugin: 'cc-bezel', key: 'tick' } as const, 0)
// whether this mod set the session theme: it survives a reload, so a detach can still clear it
const themed = atom({ plugin: 'cc-bezel', key: 'themed' } as const, false)

const REFRESH_MS = 5000
const HOUR_MS = 3_600_000
const FIVE_MIN_MS = 300_000

type Rgb = readonly [number, number, number]

const GREEN: Rgb = [63, 185, 80]
const YELLOW: Rgb = [227, 179, 65]
const RED: Rgb = [248, 81, 73]
const GRAY: Rgb = [128, 128, 128]
const FILL_ALPHA = 0.35
const TRACK_ALPHA = 0.14
// terminals draw no alpha: the tint is blended onto this (a dark terminal)
const TERMINAL_BASE: Rgb = [24, 24, 24]

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

// What is left of the cache's life, as the fill and its colour. The colour runs
// green (full) to yellow (half) to red (5 minutes left) to gray (gone), blending
// all the way. The red mark is 5 minutes, or a quarter of a short lifetime.
function cacheView(now: number, state: BezelCache): { fill: number; rgb: Rgb } {
  if (state.at === null) return { fill: 0, rgb: GRAY }

  const ttl = state.ttlMs
  const left = state.at + ttl - Math.max(now, state.at)
  const half = ttl / 2
  const red = Math.min(FIVE_MIN_MS, ttl / 4)

  if (left <= 0) return { fill: 0, rgb: GRAY }

  const rgb =
    left >= half
      ? mix(YELLOW, GREEN, (left - half) / (ttl - half))
      : left >= red
        ? mix(RED, YELLOW, (left - red) / (half - red))
        : mix(GRAY, RED, left / red)

  return { fill: Math.min(1, left / ttl), rgb }
}

const toColor = (surface: string, rgb: Rgb, alpha: number) => {
  if (surface !== 'terminal') {
    return `rgba(${rgb.map(Math.round).join(', ')}, ${alpha})`
  }

  const hex = mix(TERMINAL_BASE, rgb, alpha)
    .map(c => Math.round(c).toString(16).padStart(2, '0'))
    .join('')

  return `#${hex}`
}

// Two layers under the text: the empty track, and the fill that shrinks with the
// cache. Both are see-through (rgba) where the surface draws alpha.
function fillLayers(Box: any, surface: string, now: number, state: BezelCache) {
  const { fill, rgb } = cacheView(now, state)

  return [
    <Box
      position="absolute" top={0} bottom={0} left={0} right={0}
      backgroundColor={toColor(surface, GRAY, TRACK_ALPHA)}
    />,
    fill > 0 ? (
      <Box
        position="absolute" top={0} bottom={0} left={0} width={`${Math.round(fill * 100)}%`}
        backgroundColor={toColor(surface, rgb, FILL_ALPHA)}
      />
    ) : null,
  ]
}

const toLimits = (windows: SessionRateLimit[]): BezelLimits => ({
  fiveHour: windows.find(w => w.kind === 'five_hour')?.percentUsed ?? null,
  sevenDay: windows.find(w => w.kind === 'seven_day')?.percentUsed ?? null,
})

const colorFor = (percent: number | null) => {
  if (percent === null) return undefined
  if (percent >= 90) return 'red'
  if (percent >= 70) return 'yellow'
  return 'green'
}

// a Windows path has backslashes
const basename = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path

let lastKey = ''

// The skills register when the plugin loads: a session that loaded it before they
// were added does not know them. Say so, instead of a button that does nothing.
async function run($: EngineInterface, command: string) {
  try {
    await $.command.run({ command, args: '' })
  } catch {
    $.ui.toast(`/${command} is not loaded in this session: restart it, or type the command`)
  }
}

const formatPct = (value: number | null) => (value === null ? '--' : `${Math.round(value)}%`)

// The words the status line and the phone backdrop share.
const label = (project: string, branch: string | null) =>
  branch ? `${project || '…'} ⎇ ${branch}` : project || '…'
const limitsLine = (fiveHour: number | null, sevenDay: number | null, gap = ' · ') =>
  `5h ${formatPct(fiveHour)}${gap}Sem ${formatPct(sevenDay)}`

// Mobile apps may not draw the AbovePrompt band: mirror it in the status line
// under the prompt whenever a phone is attached.
async function syncStatus($: EngineInterface) {
  try {
    const surfaces = await $.session.surfaces()

    if (!surfaces.includes('mobile')) {
      $.ui.status(undefined)
      return
    }

    const { project, branch } = await read($, repo)
    const { fiveHour, sevenDay } = await read($, limits)

    $.ui.status(`${label(project, branch)}  ·  ${limitsLine(fiveHour, sevenDay, '  ·  ')}`)
  } catch {
    // the band still draws where the surface has it
  }
}

let isBackdropOn = true

// A phone has no slot above its screen: draw the bar in the backdrop, at the
// top of the screen, behind the conversation, under a veil of opacity 0.
// `$.theme.set` replaces the whole theme and the engine has no way to read it
// back, so this is opt-out (`phoneBackdrop`) and the mod clears only a theme it set.
// (`theme.set({})` is refused: a set names at least one attribute, so clear it.)
async function syncTheme($: EngineInterface) {
  try {
    const hasPhone = (await $.session.surfaces()).includes('mobile')
    const isSet = await read($, themed)
    const isWanted = hasPhone && isBackdropOn

    if (isWanted && !isSet) {
      await $.theme.set({ backdrop: { scene: 'cc-bezel', glass: { blur: 0, opacity: 0 } } })
      await update($, themed, () => true)
    } else if (!isWanted && isSet) {
      await $.theme.clear()
      await update($, themed, () => false)
    }
  } catch {
    // the band and the status line still show it
  }
}

// One beat of the timer: the branch, and the clock the fill is drawn from.
async function pulse($: EngineInterface) {
  await refreshRepo($)

  try {
    const { at, ttlMs } = await read($, cache)
    const drawn = await read($, tick)

    // The bar is final once the clock it was drawn from has reached the expiry.
    // Until then redraw it from the real time, however long the gap since the
    // last beat (a machine that slept, a session that was reloaded or resumed).
    if (at !== null && drawn < at + ttlMs) {
      const now = await $.clock.now()
      await update($, tick, () => now)
    }
  } catch {
    // the next beat tries again: a timer period that throws ends the interval
  }
}

// Everything the bar and the phone backdrop draw. Read while drawing, so a write to
// any of the five values redraws them.
async function readBar($: EngineInterface) {
  const { project, branch } = await read($, repo)
  const { fiveHour, sevenDay } = await read($, limits)

  return { project, branch, fiveHour, sevenDay, state: await read($, cache), now: await read($, tick) }
}

async function syncPhone($: EngineInterface) {
  await syncTheme($)
  await syncStatus($)
}

async function refreshRepo($: EngineInterface) {
  try {
    const root = await $.session.root()
    const copy = await $.vcs.detect({ path: '.' })
    const project = basename(copy?.mainRoot ?? copy?.root ?? root)
    const branch: string | null = copy
      ? (copy.branch ?? (copy.revision ? copy.revision.slice(0, 7) : null))
      : null
    const key = `${project}\0${branch}`

    if (key !== lastKey) {
      await update($, repo, () => ({ project, branch }))
      // only now: a failed write leaves the key stale, so the next beat tries again
      lastKey = key
      await syncStatus($)
    }
  } catch {
    // keep the previous reading
  }
}

async function refreshLimits($: EngineInterface, windows?: SessionRateLimit[]) {
  try {
    const next = toLimits(windows ?? (await $.session.usage()).rateLimits)
    await update($, limits, prev =>
      prev.fiveHour === next.fiveHour && prev.sevenDay === next.sevenDay ? prev : next,
    )
    await syncStatus($)
  } catch {
    // keep the previous reading, and let the hook that called go on to `next(e)`
  }
}

export const register: Register = (on, options) => {
  isBackdropOn = options.phoneBackdrop !== false

  on('session.start', async ($, e, next) => {
    await pulse($)
    await refreshLimits($)
    await syncTheme($)
    // the branch can change under us (checkout in a shell, a tool): poll lightly
    $.clock.every(REFRESH_MS, () => pulse($))

    return next(e)
  })

  // a phone coming or going changes what the theme and the status line should hold
  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    await syncPhone($)

    return result
  })

  on('session.detach', async ($, e, next) => {
    const result = await next(e)
    await syncPhone($)

    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await refreshLimits($, e.rateLimits)
    }

    return next(e)
  })

  // Every request of the main loop renews the prompt cache; its lifetime counts
  // from the moment the request was sent.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) {
      return yield* next(e)
    }

    const sentAt = await $.clock.now()
    const result = yield* next(e)
    const usage = result.usage

    if (usage && usage.cache_read_input_tokens + usage.cache_creation_input_tokens > 0) {
      const wrote1h = (usage.ephemeral_1h_input_tokens ?? 0) > 0
      const wrote5m = (usage.ephemeral_5m_input_tokens ?? 0) > 0

      try {
        await update($, cache, prev => ({
          at: sentAt,
          // a read alone leaves the lifetime of the last write as it was
          ttlMs: wrote1h ? HOUR_MS : wrote5m ? FIVE_MIN_MS : prev.ttlMs,
        }))
        await update($, tick, () => sentAt)
      } catch {
        // the bar keeps the last reading; the response is not ours to lose
      }
    }

    return result
  })

  on('turn.complete', async ($, e, next) => {
    await refreshRepo($)

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.plugin !== 'cc-bezel') {
      return next(e)
    }

    const { project, branch, fiveHour, sevenDay, state, now } = await readBar($)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box position="absolute" top={0} left={0} right={0} height={1} paddingX={1}>
        {fillLayers(Box, e.surface, now, state)}
        <Box flexDirection="row" justifyContent="space-between" flexGrow={1}>
          <Box flexShrink={1}>
            <Text wrap="truncate-end" bold>
              {label(project, branch)}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Text>{limitsLine(fiveHour, sevenDay)}</Text>
          </Box>
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { project, branch, fiveHour, sevenDay, state, now } = await readBar($)
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" justifyContent="space-between" paddingX={1}>
        {fillLayers(Box, e.surface, now, state)}
        <Box flexShrink={1}>
          <Text wrap="truncate-end">
            <Text bold color="cyan">{project || '…'}</Text>
            {branch ? <Text dimColor>{'  ⎇ '}</Text> : null}
            {branch ? <Text color="magenta">{branch}</Text> : null}
          </Text>
        </Box>
        <Box flexShrink={0} flexDirection="row" gap={2}>
          <Button key="review" plain label="Review" onPress={() => run($, 'cc-bezel:review')} />
          <Button key="audit" plain label="Audit" onPress={() => run($, 'cc-bezel:audit')} />
          <Text>
            <Text dimColor>5h </Text>
            <Text bold color={colorFor(fiveHour)}>{formatPct(fiveHour)}</Text>
            <Text dimColor>{'  ·  '}</Text>
            <Text dimColor>Sem </Text>
            <Text bold color={colorFor(sevenDay)}>{formatPct(sevenDay)}</Text>
          </Text>
        </Box>
      </Box>
    )
  })
}
