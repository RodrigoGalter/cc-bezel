import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'cc-bezel',
  component: 'AbovePrompt',
  requestId: 'cc-bezel',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 5,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 5 },
    view: {},
  },
} as const

const HOUR = 3_600_000
const DEFAULTS: Record<string, unknown> = {
  themed: false,
  repo: { project: 'p', branch: 'b' },
  limits: { fiveHour: 1, sevenDay: 2 },
  cache: { at: null, ttlMs: HOUR },
  tick: 0,
}

// A tiny state store: `state.get` reads it, `state.set` writes it and bumps the version.
function store(initial: Record<string, unknown>) {
  const values = { ...DEFAULTS, ...initial }
  const versions: Record<string, number> = {}

  return {
    values,
    get: (key: string) => ({ value: { value: values[key], version: versions[key] ?? 0 } }),
    set: (key: string, value: unknown) => {
      values[key] = value
      versions[key] = (versions[key] ?? 0) + 1
      return { value: { version: versions[key] } }
    },
  }
}

async function barAt(
  $: any,
  on: any,
  surface: 'terminal' | 'desktop',
  cache: { at: number | null; ttlMs: number },
  now: number,
) {
  const state = store({ cache, tick: now })
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))

  const ui = await $.ui.mount({ ...BAND, surface })
  const boxes = (await ui.findAll({ type: 'Box' })) as { props: Record<string, unknown> }[]
  await ui.unmount()

  const layers = boxes.filter(b => b.props.position === 'absolute')
  return {
    track: layers.find(b => b.props.width === undefined)?.props,
    fill: layers.find(b => typeof b.props.width === 'string')?.props,
  }
}

test('the band shows project, branch and both limits', async ($: any, on: any) => {
  on('state.get', (_: unknown, e: any) => {
    const key = (e as { key?: string }).key
    if (key === 'repo') {
      return { value: { value: { project: 'cc-bezel', branch: 'main' }, version: 1 } }
    }
    return { value: { value: { fiveHour: 23.4, sevenDay: 91 }, version: 1 } }
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  expect(await ui.find({ type: 'Text', text: /cc-bezel/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /main/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /23%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /91%/ })).toBeTruthy()
  await ui.unmount()
})

test('the band draws on every surface', async ($: any, on: any) => {
  on('state.get', () => ({ value: { value: { project: 'p', branch: 'b', fiveHour: 1, sevenDay: 2 }, version: 1 } }))

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Sem/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('the backdrop scene draws the bar at the top on mobile', async ($: any, on: any) => {
  on('state.get', () => ({ value: { value: { project: 'p', branch: 'b', fiveHour: 12, sevenDay: 34 }, version: 1 } }))

  const ui = await $.ui.mount({
    plugin: 'cc-bezel',
    component: 'Backdrop',
    requestId: 'cc-bezel',
    surface: 'mobile',
    props: { scene: 'cc-bezel', plugin: 'cc-bezel', glass: false },
  })

  expect(await ui.find({ type: 'Text', text: /5h 12%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Sem 34%/ })).toBeTruthy()
  await ui.unmount()
})

test('the fill is full and green while the cache is fresh', async ($: any, on: any) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000)

  expect(fill?.width).toBe('100%')
  expect(fill?.backgroundColor).toBe('rgba(63, 185, 80, 0.35)')
  expect(track?.backgroundColor).toBe('rgba(128, 128, 128, 0.14)')
})

test('at half the time the fill is half and yellow', async ($: any, on: any) => {
  const { fill } = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000 + HOUR / 2)

  expect(fill?.width).toBe('50%')
  expect(fill?.backgroundColor).toBe('rgba(227, 179, 65, 0.35)')
})

test('the colour blends between the marks, no jumps', async ($: any, on: any) => {
  // 45 minutes left: halfway between green (full) and yellow (half)
  const { fill } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, 15 * 60_000)

  expect(fill?.width).toBe('75%')
  expect(fill?.backgroundColor).toBe('rgba(145, 182, 73, 0.35)')
})

test('with 5 minutes left the fill is red', async ($: any, on: any) => {
  const { fill } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR - 5 * 60_000)

  expect(fill?.width).toBe('8%')
  expect(fill?.backgroundColor).toBe('rgba(248, 81, 73, 0.35)')
})

test('at zero the fill is gone and only the gray track is left', async ($: any, on: any) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR + 1)

  expect(fill).toBeUndefined()
  expect(track?.backgroundColor).toBe('rgba(128, 128, 128, 0.14)')
})

test('before any request there is only the track', async ($: any, on: any) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: null, ttlMs: HOUR }, 5000)

  expect(fill).toBeUndefined()
  expect(track).toBeTruthy()
})

test('a terminal draws no alpha: the tint is blended onto a dark base', async ($: any, on: any) => {
  const { fill } = await barAt($, on, 'terminal', { at: 0, ttlMs: HOUR }, HOUR / 2)

  expect(fill?.backgroundColor).toBe('#5f4e26')
})

async function stepWith($: any, on: any, initialCache: unknown, usage: Record<string, unknown>) {
  const state = store({ cache: initialCache })
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
  on('clock.now', () => ({ value: 7000 }))
  on('turn.step', async function* () {
    return {
      turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'm', ...usage },
    }
  })

  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1 })) {
    // the chunks are not needed
  }

  return state.values.cache
}

test('a request that wrote a 1h cache starts the count for an hour', async ($: any, on: any) => {
  const cache = await stepWith($, on, { at: null, ttlMs: 300_000 }, {
    cache_creation_input_tokens: 10, ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10,
  })

  expect(cache).toEqual({ at: 7000, ttlMs: HOUR })
})

test('a request that wrote a 5m cache counts five minutes', async ($: any, on: any) => {
  const cache = await stepWith($, on, { at: null, ttlMs: HOUR }, {
    cache_creation_input_tokens: 10, ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 0,
  })

  expect(cache).toEqual({ at: 7000, ttlMs: 300_000 })
})

test('a request that only read the cache renews it and keeps its lifetime', async ($: any, on: any) => {
  const cache = await stepWith($, on, { at: 1000, ttlMs: HOUR }, { cache_read_input_tokens: 500 })

  expect(cache).toEqual({ at: 7000, ttlMs: HOUR })
})

test('a request that used no cache leaves the count alone', async ($: any, on: any) => {
  const cache = await stepWith($, on, { at: 1000, ttlMs: HOUR }, {})

  expect(cache).toEqual({ at: 1000, ttlMs: HOUR })
})

// --- theme: set when a phone attaches, cleared only by the mod that set it

function phoneRig($: any, on: any, initial: Record<string, unknown> = {}) {
  const state = store(initial)
  const themes: unknown[] = []
  const clears: unknown[] = []
  let surfaces: string[] = ['terminal']

  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
  on('session.surfaces', () => ({ value: surfaces }))
  on('theme.set', (_: unknown, e: any) => {
    themes.push(e)
    return { value: {} }
  })
  on('theme.clear', () => {
    clears.push(1)
    return { value: {} }
  })
  on('ui.status', () => ({ value: undefined }))
  on('session.attach', (_: unknown, e: any) => ({ clientId: e.clientId }))
  on('session.detach', (_: unknown, e: any) => ({ clientId: e.clientId }))

  return {
    state,
    themes,
    clears,
    attach: async () => {
      surfaces = ['terminal', 'mobile']
      await $.session.attach({ surface: 'mobile', clientId: 'phone' })
    },
    detach: async () => {
      surfaces = ['terminal']
      await $.session.detach({ clientId: 'phone', reason: 'detach' })
    },
  }
}

test('a phone attaching sets the backdrop once, leaving clears it', async ($: any, on: any) => {
  const rig = phoneRig($, on)

  await rig.attach()
  await rig.attach()
  expect(rig.themes).toHaveLength(1)
  expect((rig.themes[0] as any).backdrop.scene).toBe('cc-bezel')
  expect(rig.state.values.themed).toBe(true)

  await rig.detach()
  expect(rig.themes).toHaveLength(1)
  expect(rig.clears).toHaveLength(1)
  expect(rig.state.values.themed).toBe(false)
})

test('a detach does not wipe a theme this mod never set', async ($: any, on: any) => {
  const rig = phoneRig($, on)

  await rig.detach()
  expect(rig.themes).toHaveLength(0)
  expect(rig.clears).toHaveLength(0)
})

test('a reload does not forget it set the theme: the detach still clears it', async ($: any, on: any) => {
  // what an earlier load stored: this mod set the theme
  const rig = phoneRig($, on, { themed: true })

  await rig.detach()
  expect(rig.clears).toHaveLength(1)
})

test('with the phoneBackdrop option off the theme is never touched', { options: { phoneBackdrop: false } }, async ($: any, on: any) => {
  const rig = phoneRig($, on)

  await rig.attach()
  await rig.detach()
  expect(rig.themes).toHaveLength(0)
  expect(rig.clears).toHaveLength(0)
})

// --- limits: parsing and colour marks

test('a measure keeps the 5h and weekly windows and drops the others', async ($: any, on: any) => {
  const state = store({})
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('ui.status', () => ({ value: undefined }))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))

  await $.session.measure({
    context: { window: 200_000 },
    rateLimits: [
      { kind: 'spend_limit', percentUsed: 5 },
      { kind: 'five_hour', percentUsed: 23.4 },
      { kind: 'seven_day', percentUsed: 91 },
    ],
    changed: ['rateLimits'],
  })

  expect(state.values.limits).toEqual({ fiveHour: 23.4, sevenDay: 91 })
})

test('a measure that fails to store still reaches the engine', async ($: any, on: any) => {
  on('state.get', () => ({ value: { value: { fiveHour: null, sevenDay: null }, version: 0 } }))
  on('state.set', () => {
    throw new Error('store refused')
  })
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))

  const result = await $.session.measure({
    context: { window: 200_000 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 10 }],
    changed: ['rateLimits'],
  })

  expect(result).toEqual({ changed: ['rateLimits'] })
})

test('the limits turn green, yellow at 70% and red at 90%', async ($: any, on: any) => {
  let fiveHour: number | null = null
  on('state.get', (_: unknown, e: any) => store({ limits: { fiveHour, sevenDay: null } }).get(e.key))

  const colourOf = async (value: number | null) => {
    fiveHour = value

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const texts = (await ui.findAll({ type: 'Text' })) as { text: string; props: Record<string, unknown> }[]
    await ui.unmount()

    return texts.find(t => /^\d+%$|^--$/.test(t.text.trim()))?.props.color
  }

  expect(await colourOf(69.9)).toBe('green')
  expect(await colourOf(70)).toBe('yellow')
  expect(await colourOf(89.9)).toBe('yellow')
  expect(await colourOf(90)).toBe('red')
  expect(await colourOf(null)).toBeUndefined()
})

// --- the buttons

test('a Review button the session cannot run says so in a toast', async ($: any, on: any) => {
  const state = store({})
  const toasts: unknown[] = []
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('command.run', () => {
    throw new Error('unknown command')
  })
  on('ui.toast', (_: unknown, e: any) => {
    toasts.push(e)
    return { value: undefined }
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'review' })
  await ui.unmount()

  expect(toasts).toHaveLength(1)
})

// --- the branch is read again after a failed write

test('a branch write that failed is tried again on the next beat', async ($: any, on: any) => {
  const state = store({})
  let isRefused = true

  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => {
    if (isRefused && e.key === 'repo') {
      // another write keeps beating this one: nothing is stored
      return { value: { isSet: false, version: 0 } }
    }
    return state.set(e.key, e.value)
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work/cc-bezel' }))
  on('vcs.detect', () => ({
    vcs: 'git', root: '/', mainRoot: '/work/cc-bezel', revision: 'abc1234def', branch: 'feature', defaultBranch: 'main', remote: null,
  }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: {} }))
  on('ui.status', () => ({ value: undefined }))

  await $.session.start({ cwd: '/work/cc-bezel', surface: 'terminal', isInteractive: true })
  expect(state.values.repo).toEqual({ project: 'p', branch: 'b' })

  isRefused = false
  await $.session.start({ cwd: '/work/cc-bezel', surface: 'terminal', isInteractive: true })
  expect(state.values.repo).toEqual({ project: 'cc-bezel', branch: 'feature' })
})

// --- a cache of five minutes, and the beat after a long gap

test('a 5-minute cache turns red with a quarter of its life left', async ($: any, on: any) => {
  // 75 s left of 300 s: the red mark is a quarter of a short lifetime, not 5 minutes
  const red = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 225_000)

  expect(red.fill?.width).toBe('25%')
  expect(red.fill?.backgroundColor).toBe('rgba(248, 81, 73, 0.35)')
})

test('a 5-minute cache is yellow at half its life', async ($: any, on: any) => {
  const half = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 150_000)

  expect(half.fill?.width).toBe('50%')
  expect(half.fill?.backgroundColor).toBe('rgba(227, 179, 65, 0.35)')
})

test('a fresh 5-minute cache is green and full', async ($: any, on: any) => {
  const fresh = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 0)

  expect(fresh.fill?.width).toBe('100%')
  expect(fresh.fill?.backgroundColor).toBe('rgba(63, 185, 80, 0.35)')
})

// Starts a session the way the engine does, with the clock at `nowMs`: the start runs one beat.
async function startAt($: any, on: any, initial: Record<string, unknown>, nowMs: number) {
  const state = store(initial)

  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work/cc-bezel' }))
  on('vcs.detect', () => ({
    vcs: 'git', root: '/', mainRoot: '/work/cc-bezel', revision: 'abc1234def', branch: 'main', defaultBranch: 'main', remote: null,
  }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('clock.now', () => ({ value: nowMs }))
  on('clock.every', () => ({ value: {} }))
  on('ui.status', () => ({ value: undefined }))

  await $.session.start({ cwd: '/work/cc-bezel', surface: 'terminal', isInteractive: true })

  return state.values
}

test('after a long gap the first beat draws the expired cache, not the old reading', async ($: any, on: any) => {
  // the machine slept with half the cache left, and woke two hours later
  const values = await startAt($, on, { cache: { at: 0, ttlMs: HOUR }, tick: HOUR / 2 }, 2 * HOUR)

  expect(values.tick).toBe(2 * HOUR)
})

test('once the drawn clock has reached the expiry the beat leaves it alone', async ($: any, on: any) => {
  const values = await startAt($, on, { cache: { at: 0, ttlMs: HOUR }, tick: HOUR + 10 }, 5 * HOUR)

  expect(values.tick).toBe(HOUR + 10)
})

test('a cache not seen yet draws nothing to catch up on', async ($: any, on: any) => {
  const values = await startAt($, on, { cache: { at: null, ttlMs: HOUR }, tick: 0 }, 2 * HOUR)

  expect(values.tick).toBe(0)
})

// --- the project name on Windows

test('a Windows project path gives the folder name, not the whole path', async ($: any, on: any) => {
  const state = store({})
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: 'C:\\Users\\me\\cc-bezel\\' }))
  // not in a working copy: the label falls back to the session's root
  on('vcs.detect', () => null)
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: {} }))
  on('ui.status', () => ({ value: undefined }))

  await $.session.start({ cwd: 'C:\\Users\\me\\cc-bezel', surface: 'terminal', isInteractive: true })

  expect(state.values.repo).toEqual({ project: 'cc-bezel', branch: null })
})
