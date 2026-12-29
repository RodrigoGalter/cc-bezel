import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { BezelCache, BezelContext, BezelLimits, BezelModel, BezelRepo } from '../types'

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

// The model and effort the session runs on. Effort is known from the first request.
const modelAtom = atom(
  { plugin: 'cc-bezel', key: 'model' } as const,
  { model: null, effort: null } as BezelModel,
)

// How full the context window is, and its size in tokens.
const contextAtom = atom(
  { plugin: 'cc-bezel', key: 'context' } as const,
  { percent: null, window: null } as BezelContext,
)

// STE Mode left on: every prompt carries the rules until the person turns it off.
// The atom draws the menu; the plugin's store keeps the choice between sessions.
const steAuto = atom({ plugin: 'cc-bezel', key: 'steAuto' } as const, false)
const STE_STORE_KEY = 'ste-auto'
const STE_SECTION = {
  id: 'cc-bezel:ste-mode',
  scope: 'session',
  text: [
    'STE Mode is on (STE-Dev: simplified technical writing). Apply it to every answer, in the language of the conversation, until the user turns it off:',
    '- Write short sentences: 20 words at most for an instruction, 25 for a description.',
    '- Use the active voice. Never use the passive voice.',
    '- Give one idea per sentence. Put several steps in a numbered list.',
    '- Use the same word for the same concept. Do not vary technical terms with synonyms.',
    '- Start each instruction with an imperative verb.',
    '- Cut greetings, introductions, generic conclusions and filler.',
    '- Keep essential programming terms (deploy, endpoint, payload, hook) when they are the most exact word.',
  ].join('\n'),
} as const

const REFRESH_MS = 5000
const HOUR_MS = 3_600_000
const FIVE_MIN_MS = 300_000

type Rgb = readonly [number, number, number]

const GREEN: Rgb = [63, 185, 80]
const YELLOW: Rgb = [227, 179, 65]
const RED: Rgb = [248, 81, 73]
const GRAY: Rgb = [128, 128, 128]

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

// What is left of the cache's life, in minutes, and its colour. The colour runs
// green (full) to yellow (half) to red (5 minutes left) to gray (gone), blending
// all the way. The red mark is 5 minutes, or a quarter of a short lifetime.
function cacheView(now: number, state: BezelCache): { minutes: number | null; rgb: Rgb } {
  if (state.at === null) return { minutes: null, rgb: GRAY }

  const ttl = state.ttlMs
  const left = state.at + ttl - Math.max(now, state.at)
  const half = ttl / 2
  const red = Math.min(FIVE_MIN_MS, ttl / 4)

  if (left <= 0) return { minutes: 0, rgb: GRAY }

  const rgb =
    left >= half
      ? mix(YELLOW, GREEN, (left - half) / (ttl - half))
      : left >= red
        ? mix(RED, YELLOW, (left - red) / (half - red))
        : mix(GRAY, RED, left / red)

  return { minutes: Math.ceil(left / 60_000), rgb }
}

const toHex = (rgb: Rgb) =>
  `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`

const toLimits = (windows: SessionRateLimit[]): BezelLimits => ({
  fiveHour: windows.find(w => w.kind === 'five_hour')?.percentUsed ?? null,
  sevenDay: windows.find(w => w.kind === 'seven_day')?.percentUsed ?? null,
})

const colorFor = (percent: number | null) => {
  if (percent === null) return undefined
  // the mark follows the number on screen, which is rounded
  const shown = Math.round(percent)
  if (shown >= 90) return 'red'
  if (shown >= 70) return 'yellow'
  return 'green'
}

// a Windows path has backslashes
const basename = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path

let lastKey = ''

const MENU_PANE = 'cc-bezel-menu'
// The tools in the menu panel. Each one runs a skill of this plugin.
const TOOLS = [
  {
    id: 'ste-dev',
    name: 'STE Mode',
    hint: 'Simplified technical writing (STE-Dev)',
    command: 'cc-bezel:ste-dev',
  },
] as const

// A run can be refused for several reasons (a skill this session has not loaded, a
// Stop, a host limit). Show the real one, instead of a button that does nothing.
async function run($: EngineInterface, command: string) {
  try {
    await $.command.run({ command, args: '' })
  } catch (error) {
    $.ui.toast(`Could not run /${command}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

// The first four letters of the model family ('claude-opus-5-6' is 'opus') or of the effort.
const short = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return '--'
  const text = String(value).toLowerCase()
  const family = text.match(/opus|sonnet|haiku|fable/)?.[0]

  return (family ?? text.replace(/^claude-/, '')).slice(0, 4)
}

// 500000 is '500k', 1000000 is '1M'
const formatWindow = (tokens: number | null) => {
  if (tokens === null) return '--'
  if (tokens >= 1_000_000) return `${Math.round((tokens / 1_000_000) * 10) / 10}M`

  return `${Math.round(tokens / 1000)}k`
}

const formatPct = (value: number | null) => (value === null ? '--' : `${Math.round(value)}%`)

// One beat of the timer: the branch, and the clock the fill is drawn from.
async function pulse($: EngineInterface) {
  await refreshRepo($)
  await refreshModel($)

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

// Everything the bar draws. Read while drawing, so a write to
// any of the five values redraws them.
async function readBar($: EngineInterface) {
  const { project, branch } = await read($, repo)
  const { fiveHour, sevenDay } = await read($, limits)

  const { model, effort } = await read($, modelAtom)
  const context = await read($, contextAtom)

  return {
    project, branch, fiveHour, sevenDay, model, effort, context,
    state: await read($, cache), now: await read($, tick),
  }
}

async function refreshContext($: EngineInterface, context?: SessionContextUsage) {
  try {
    const { percent, window } = context ?? (await $.session.usage()).context
    const next: BezelContext = { percent: percent ?? null, window: window ?? null }

    await update($, contextAtom, prev =>
      prev.percent === next.percent && prev.window === next.window ? prev : next,
    )
  } catch {
    // keep the previous reading
  }
}

async function setModel($: EngineInterface, patch: Partial<BezelModel>) {
  try {
    await update($, modelAtom, prev => {
      const next = { ...prev, ...patch }

      return next.model === prev.model && next.effort === prev.effort ? prev : next
    })
  } catch {
    // keep the previous reading
  }
}

// The model can change between turns (/model): read it on every beat.
async function refreshModel($: EngineInterface) {
  try {
    await setModel($, { model: await $.session.model() })
  } catch {
    // the session has no model yet
  }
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
  } catch {
    // keep the previous reading, and let the hook that called go on to `next(e)`
  }
}

// The bar itself. `border` is the width of the line drawn over it, or 0 for none.
async function bar($: EngineInterface, e: Parameters<EngineInterface['ui']['resolve']>[0], border: number) {
  // StatusLine draws only Box, Text and Link: a Link opens an address, it runs nothing.
  const hasButtons = e.surface !== 'terminal'
    const { project, branch, fiveHour, sevenDay, model, effort, context, state, now } = await readBar($)
    const { Box, Button, Text } = $.ui.resolve(e)
    const { minutes, rgb } = cacheView(now, state)

    return (
      <Box flexDirection="column">
        {/* the top border: Box has no one-sided border, so draw the line */}
        {border ? <Text dimColor wrap="truncate-end">{'─'.repeat(border)}</Text> : null}
        <Box flexDirection="row" justifyContent="space-between" paddingX={1}>
          <Box flexShrink={1}>
            <Text wrap="truncate-end">
              <Text bold color="cyan">{project || '…'}</Text>
              {branch ? <Text dimColor>{'  ⎇ '}</Text> : null}
              {branch ? <Text color="magenta">{branch}</Text> : null}
            </Text>
          </Box>
          <Box flexShrink={0} flexDirection="row" gap={2}>
            <Text>
              <Text dimColor>ctx </Text>
              <Text bold>{formatPct(context.percent)}</Text>
              <Text dimColor>{` / ${formatWindow(context.window)}`}</Text>
              <Text dimColor>{'  ·  '}</Text>
              <Text color="cyan">{short(model)}</Text>
              <Text dimColor>{' '}{short(effort)}</Text>
              <Text dimColor>{'  ·  '}</Text>
              <Text color={toHex(rgb)}>{minutes === null ? '◷ --' : `◷ ${minutes}m`}</Text>
              <Text dimColor>{'  ·  '}</Text>
              <Text dimColor>5h </Text>
              <Text bold color={colorFor(fiveHour)}>{formatPct(fiveHour)}</Text>
              <Text dimColor>{'  ·  '}</Text>
              <Text dimColor>Sem </Text>
              <Text bold color={colorFor(sevenDay)}>{formatPct(sevenDay)}</Text>
            </Text>
            {hasButtons ? <Button key="review" plain label="Review" onPress={() => run($, 'cc-bezel:review')} /> : null}
            {hasButtons ? <Button key="audit" plain label="Audit" onPress={() => run($, 'cc-bezel:audit')} /> : null}
            {hasButtons ? (
              <Button
                key="menu"
                plain
                label=" ≡ "
                onPress={() => void $.ui.open({ id: MENU_PANE, title: 'CC Bezel' })}
              />
            ) : (
              <Text dimColor>/cc-bezel:review  /cc-bezel:audit  /bezel</Text>
            )}
          </Box>
        </Box>
      </Box>
    )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      const saved = await $.store.get(STE_STORE_KEY)
      await update($, steAuto, () => saved === true)
    } catch {
      // keep the default: off
    }
    try {
      await $.command.register({ name: 'bezel', description: 'Open the CC Bezel menu' })
    } catch {
      // the bar still draws; only the command is missing
    }
    await pulse($)
    await refreshLimits($)
    await refreshContext($)
    // the branch can change under us (checkout in a shell, a tool): poll lightly
    $.clock.every(REFRESH_MS, () => pulse($))

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await refreshLimits($, e.rateLimits)
    }

    if (e.changed.includes('context')) {
      await refreshContext($, e.context)
    }

    return next(e)
  })

  // Every request of the main loop renews the prompt cache; its lifetime counts
  // from the moment the request was sent.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) {
      return yield* next(e)
    }

    await setModel($, {
      model: e.model,
      effort: e.effort === undefined ? null : String(e.effort),
    })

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

  // The terminal bar has no buttons: the menu opens by command.
  on('command.run', { command: 'bezel' }, async $ => {
    await $.ui.open({ id: MENU_PANE, title: 'CC Bezel' })

    return { text: 'CC Bezel menu opened.' }
  })

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)

    return (await read($, steAuto))
      ? { ...result, sections: [...result.sections, STE_SECTION] }
      : result
  })

  // Above the prompt where the surface is not the terminal (mobile, desktop, VS Code).
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.surface === 'terminal') {
      return next(e)
    }

    return bar($, e, e.props.bodyColumns)
  })

  // The terminal draws it under the prompt, in the status line's place.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    return bar($, e, 0)
  })

  on('ui.render', { component: 'Pane', requestId: MENU_PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const auto = await read($, steAuto)

    // The new value shows at once; a failed save leaves it for this session only.
    const toggle = async () => {
      const next = !(await read($, steAuto))
      await update($, steAuto, () => next)
      try {
        await $.store.set(STE_STORE_KEY, next)
      } catch {
        $.ui.toast('Could not save the STE Mode choice: it lasts for this session only')
      }
    }

    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Text dimColor>Tools</Text>
        {TOOLS.map(tool => (
          <Box flexDirection="column">
            <Button key={tool.id} plain label={tool.name} onPress={() => run($, tool.command)} />
            <Text dimColor>{tool.hint}</Text>
          </Box>
        ))}
        <Box flexDirection="column">
          <Button key="ste-auto" plain label={`STE Mode: always ${auto ? 'on' : 'off'}`} onPress={toggle} />
          <Text dimColor>
            {auto ? 'Every answer follows STE until you turn it off' : 'Turn on to apply STE to every answer'}
          </Text>
        </Box>
      </Box>
    )
  })
}
