import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { BezelLimits, BezelRepo } from '../types'

const repo = atom(
  { plugin: 'cc-bezel', key: 'repo' } as const,
  { project: '', branch: null } as BezelRepo,
)
const limits = atom(
  { plugin: 'cc-bezel', key: 'limits' } as const,
  { fiveHour: null, sevenDay: null } as BezelLimits,
)

const REFRESH_MS = 5000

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

const basename = (path: string) => path.replace(/\/+$/, '').split('/').pop() || path

let lastKey = ''

const run = ($: EngineInterface, command: string) => $.command.run({ command, args: '' })

const formatPct = (value: number | null) => (value === null ? '--' : `${Math.round(value)}%`)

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
    const where = branch ? `${project} ⎇ ${branch}` : project || '…'

    $.ui.status(`${where}  ·  5h ${formatPct(fiveHour)}  ·  Sem ${formatPct(sevenDay)}`)
  } catch {
    // the band still draws where the surface has it
  }
}

let isThemed = false

// A phone has no slot above its screen: draw the bar in the backdrop, at the
// top of the screen, behind the conversation, under a veil of opacity 0.
async function syncTheme($: EngineInterface) {
  try {
    const hasPhone = (await $.session.surfaces()).includes('mobile')

    if (hasPhone && !isThemed) {
      isThemed = true
      await $.theme.set({ backdrop: { scene: 'cc-bezel', glass: { blur: 0, opacity: 0 } } })
    } else if (!hasPhone && isThemed) {
      isThemed = false
      await $.theme.set({})
    }
  } catch {
    // the band and the status line still show it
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
      lastKey = key
      await update($, repo, () => ({ project, branch }))
      await syncStatus($)
    }
  } catch {
    // keep the previous reading
  }
}

async function refreshLimits($: EngineInterface, windows?: SessionRateLimit[]) {
  const next = toLimits(windows ?? (await $.session.usage()).rateLimits)
  await update($, limits, prev =>
    prev.fiveHour === next.fiveHour && prev.sevenDay === next.sevenDay ? prev : next,
  )
  await syncStatus($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await refreshRepo($)
    await refreshLimits($)
    await syncTheme($)
    // the branch can change under us (checkout in a shell, a tool): poll lightly
    $.clock.every(REFRESH_MS, () => refreshRepo($))

    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    await syncTheme($)
    await syncStatus($)

    return result
  })

  on('session.detach', async ($, e, next) => {
    const result = await next(e)
    await syncTheme($)
    await syncStatus($)

    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await refreshLimits($, e.rateLimits)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await refreshRepo($)

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.plugin !== 'cc-bezel') {
      return next(e)
    }

    const { project, branch } = await read($, repo)
    const { fiveHour, sevenDay } = await read($, limits)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box position="absolute" top={0} left={0} right={0} paddingX={1}>
        <Box flexDirection="row" justifyContent="space-between">
          <Box flexShrink={1}>
            <Text wrap="truncate-end" bold>
              {branch ? `${project || '…'} ⎇ ${branch}` : project || '…'}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Text>{`5h ${formatPct(fiveHour)} · Sem ${formatPct(sevenDay)}`}</Text>
          </Box>
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { project, branch } = await read($, repo)
    const { fiveHour, sevenDay } = await read($, limits)
    const { Box, Button, Text } = $.ui.resolve(e)

    const pct = formatPct

    return (
      <Box flexDirection="row" justifyContent="space-between" paddingX={1}>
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
            <Text bold color={colorFor(fiveHour)}>{pct(fiveHour)}</Text>
            <Text dimColor>{'  ·  '}</Text>
            <Text dimColor>Sem </Text>
            <Text bold color={colorFor(sevenDay)}>{pct(sevenDay)}</Text>
          </Text>
        </Box>
      </Box>
    )
  })
}
