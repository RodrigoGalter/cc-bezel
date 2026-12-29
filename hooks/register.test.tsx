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

// The terminal draws the bar under the prompt (StatusLine); the other surfaces above it.
const STATUS = {
  plugin: 'cc-bezel',
  component: 'StatusLine',
  requestId: 'cc-bezel-status',
  props: { text: null, isManaged: false, isWorking: false, maxRows: 1, columns: 100 },
} as const

const mountBar = ($: any, surface: 'terminal' | 'desktop' | 'vscode') =>
  $.ui.mount(surface === 'terminal' ? { ...STATUS, surface } : { ...BAND, surface })

const HOUR = 3_600_000
const DEFAULTS: Record<string, unknown> = {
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
      return { value: { isSet: true, version: versions[key] } }
    },
  }
}

// Serves a store to the plugin: `state.get` reads it and `state.set` writes it.
function serve(on: any, state: ReturnType<typeof store>) {
  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) => state.set(e.key, e.value))
}

async function barAt(
  $: any,
  on: any,
  surface: 'terminal' | 'desktop',
  cache: { at: number | null; ttlMs: number },
  now: number,
) {
  const state = store({ cache, tick: now })
  serve(on, state)

  const ui = await mountBar($, surface)
  const texts = (await ui.findAll({ type: 'Text' })) as { text: string; props: Record<string, unknown> }[]
  await ui.unmount()

  // the exact match skips the outer text, which also starts with the icon
  const icon = texts.find(t => /^◷ (--|\d+m)$/.test(t.text.trim()))
  return { text: icon?.text.trim(), color: icon?.props.color }
}

test('the band shows project, branch and both limits', async ($: any, on: any) => {
  on('state.get', (_: unknown, e: any) => {
    const key = (e as { key?: string }).key
    if (key === 'repo') {
      return { value: { value: { project: 'cc-bezel', branch: 'main' }, version: 1 } }
    }
    return { value: { value: { fiveHour: 23.4, sevenDay: 91 }, version: 1 } }
  })

  const ui = await mountBar($, 'terminal')

  expect(await ui.find({ type: 'Text', text: /cc-bezel/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /main/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /23%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /91%/ })).toBeTruthy()
  await ui.unmount()
})

test('the band draws on every surface', async ($: any, on: any) => {
  on('state.get', () => ({ value: { value: { project: 'p', branch: 'b', fiveHour: 1, sevenDay: 2 }, version: 1 } }))

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await mountBar($, surface)
    expect(await ui.find({ type: 'Text', text: /Sem/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('the cache time sits left of the 5h limit, a dot between them', async ($: any, on: any) => {
  serve(on, store({ cache: { at: 0, ttlMs: HOUR }, tick: 0 }))

  const ui = await mountBar($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /◷ 60m  ·  5h 1%  ·  Sem 2%/ })).toBeTruthy()
  await ui.unmount()
})

test('the cache icon is green and shows 60m while the cache is fresh', async ($: any, on: any) => {
  const icon = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000)

  expect(icon.text).toBe('◷ 60m')
  expect(icon.color).toBe('#3fb950')
})

test('at half the time the icon shows 30m and is yellow', async ($: any, on: any) => {
  const icon = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000 + HOUR / 2)

  expect(icon.text).toBe('◷ 30m')
  expect(icon.color).toBe('#e3b341')
})

test('the colour blends between the marks, no jumps', async ($: any, on: any) => {
  // 45 minutes left: halfway between green (full) and yellow (half)
  const icon = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, 15 * 60_000)

  expect(icon.text).toBe('◷ 45m')
  expect(icon.color).toBe('#91b649')
})

test('with 5 minutes left the icon is red', async ($: any, on: any) => {
  const icon = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR - 5 * 60_000)

  expect(icon.text).toBe('◷ 5m')
  expect(icon.color).toBe('#f85149')
})

test('at zero the icon shows 0m in gray', async ($: any, on: any) => {
  const icon = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR + 1)

  expect(icon.text).toBe('◷ 0m')
  expect(icon.color).toBe('#808080')
})

test('before any request the icon shows -- in gray', async ($: any, on: any) => {
  const icon = await barAt($, on, 'desktop', { at: null, ttlMs: HOUR }, 5000)

  expect(icon.text).toBe('◷ --')
  expect(icon.color).toBe('#808080')
})

test('the bar has no background fill layers', async ($: any, on: any) => {
  serve(on, store({ cache: { at: 0, ttlMs: HOUR }, tick: HOUR / 2 }))

  const ui = await mountBar($, 'desktop')
  const boxes = (await ui.findAll({ type: 'Box' })) as { props: Record<string, unknown> }[]
  await ui.unmount()

  expect(boxes.some(b => b.props.position === 'absolute')).toBe(false)
})

async function stepWith($: any, on: any, initialCache: unknown, usage: Record<string, unknown>, agentId?: string) {
  const state = store({ cache: initialCache })
  serve(on, state)
  on('clock.now', () => ({ value: 7000 }))
  on('turn.step', async function* () {
    return {
      turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'm', ...usage },
    }
  })

  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1, agentId })) {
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

test("a subagent's request leaves the count alone", async ($: any, on: any) => {
  const cache = await stepWith($, on, { at: 1000, ttlMs: HOUR }, { cache_read_input_tokens: 500 }, 'agent-1')

  expect(cache).toEqual({ at: 1000, ttlMs: HOUR })
})

// --- limits: parsing and colour marks

test('a measure keeps the 5h and weekly windows and drops the others', async ($: any, on: any) => {
  const state = store({})
  serve(on, state)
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

    const ui = await mountBar($, 'desktop')
    const texts = (await ui.findAll({ type: 'Text' })) as { text: string; props: Record<string, unknown> }[]
    await ui.unmount()

    // the value right after the `5h` label (the model and effort can also read `--`)
    const shown = texts[texts.findIndex(t => t.text.trim() === '5h') + 1]
    return [shown?.text.trim(), shown?.props.color]
  }

  // the label and the colour agree, on both sides of each rounded mark
  expect(await colourOf(69.4)).toEqual(['69%', 'green'])
  expect(await colourOf(69.5)).toEqual(['70%', 'yellow'])
  expect(await colourOf(89.4)).toEqual(['89%', 'yellow'])
  expect(await colourOf(89.5)).toEqual(['90%', 'red'])
  expect(await colourOf(null)).toEqual(['--', undefined])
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

  const ui = await mountBar($, 'desktop')
  await ui.press({ key: 'review' })
  await ui.unmount()

  expect(toasts).toHaveLength(1)
  // the command and the reason the engine gave (it skips the throwing mock), not a guessed one
  expect(JSON.stringify(toasts[0])).toMatch(/Could not run \/cc-bezel:review: no implementation for command\.run/)
})

// --- the branch is read again after a failed write

test('a branch write that failed is tried again on the next beat', async ($: any, on: any) => {
  let isRefused = true
  const rig = sessionRig($, on, { branch: 'feature', isRefused: () => isRefused })

  await rig.start()
  expect(rig.values.repo).toEqual({ project: 'p', branch: 'b' })

  isRefused = false
  await rig.start()
  expect(rig.values.repo).toEqual({ project: 'cc-bezel', branch: 'feature' })
})

// --- a cache of five minutes, and the beat after a long gap

test('a 5-minute cache turns red with a quarter of its life left', async ($: any, on: any) => {
  // 75 s left of 300 s: the red mark is a quarter of a short lifetime, not 5 minutes
  const red = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 225_000)

  expect(red.text).toBe('◷ 2m')
  expect(red.color).toBe('#f85149')
})

test('a 5-minute cache is yellow at half its life', async ($: any, on: any) => {
  const half = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 150_000)

  expect(half.text).toBe('◷ 3m')
  expect(half.color).toBe('#e3b341')
})

test('a fresh 5-minute cache is green and full', async ($: any, on: any) => {
  const fresh = await barAt($, on, 'desktop', { at: 0, ttlMs: 300_000 }, 0)

  expect(fresh.text).toBe('◷ 5m')
  expect(fresh.color).toBe('#3fb950')
})

// The mocks a session start needs, in one place. `isRefused` makes writes of the repo
// lose to another writer; `noRepo` puts the folder outside a working copy.
function sessionRig(
  $: any,
  on: any,
  o: { initial?: Record<string, unknown>; nowMs?: number; root?: string; branch?: string; noRepo?: boolean; isRefused?: () => boolean } = {},
) {
  const state = store(o.initial ?? {})
  const root = o.root ?? '/work/cc-bezel'

  on('state.get', (_: unknown, e: any) => state.get(e.key))
  on('state.set', (_: unknown, e: any) =>
    o.isRefused?.() && e.key === 'repo' ? { value: { isSet: false, version: 0 } } : state.set(e.key, e.value),
  )
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: root }))
  on('vcs.detect', () =>
    o.noRepo
      ? null
      : { vcs: 'git', root: '/', mainRoot: '/work/cc-bezel', revision: 'abc1234def', branch: o.branch ?? 'main', defaultBranch: 'main', remote: null },
  )
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('clock.now', () => ({ value: o.nowMs ?? 1000 }))
  on('clock.every', () => ({ value: {} }))

  return {
    values: state.values,
    start: () => $.session.start({ cwd: root, surface: 'terminal', isInteractive: true }),
  }
}

// Starts a session with the clock at `nowMs`: the start runs one beat.
async function startAt($: any, on: any, initial: Record<string, unknown>, nowMs: number) {
  const rig = sessionRig($, on, { initial, nowMs })
  await rig.start()

  return rig.values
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
  // not in a working copy: the label falls back to the session's root
  const rig = sessionRig($, on, { root: 'C:\\Users\\me\\cc-bezel\\', noRepo: true })
  await rig.start()

  expect(rig.values.repo).toEqual({ project: 'cc-bezel', branch: null })
})

// --- the menu

const MENU = {
  plugin: 'cc-bezel',
  component: 'Pane',
  requestId: 'cc-bezel-menu',
  props: {
    title: 'CC Bezel',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('the ≡ button opens the menu panel', async ($: any, on: any) => {
  const state = store({})
  const opened: any[] = []
  serve(on, state)
  on('ui.open', (_: unknown, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })

  const ui = await mountBar($, 'desktop')
  await ui.press({ key: 'menu' })
  await ui.unmount()

  expect(opened).toHaveLength(1)
  expect(opened[0].id).toBe('cc-bezel-menu')
})

test('the menu lists STE Mode and runs the ste-dev skill', async ($: any, on: any) => {
  const ran: any[] = []
  on('command.run', (_: unknown, e: any) => {
    ran.push(e)
    return { text: '' }
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...MENU, surface })
    expect(await ui.find({ type: 'Button', props: { label: 'STE Mode' } })).toBeTruthy()
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...MENU, surface: 'terminal' })
  await ui.press({ key: 'ste-dev' })
  await ui.unmount()

  expect(ran.at(-1)?.command).toBe('cc-bezel:ste-dev')
})

// --- STE Mode left on

const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] }

test('the menu toggle turns STE Mode on, saves it and adds the rules to the prompt', async ($: any, on: any) => {
  const state = store({ steAuto: false })
  const saved: any[] = []
  serve(on, state)
  on('store.set', (_: unknown, e: any) => {
    saved.push(e)
    return { value: { isSet: true, version: 1 } }
  })

  const ui = await $.ui.mount({ ...MENU, surface: 'terminal' })
  expect(await ui.find({ type: 'Button', props: { label: 'STE Mode: always off' } })).toBeTruthy()
  await ui.press({ key: 'ste-auto' })
  await ui.unmount()

  expect(state.values.steAuto).toBe(true)
  expect(saved.at(-1)).toMatchObject({ key: 'ste-auto', value: true })
})

test('with STE Mode on the prompt gets the section; off, it does not', async ($: any, on: any) => {
  const state = store({ steAuto: true })
  serve(on, state)
  on('prompt.compose', () => ({ sections: [] }))

  const withRules = await $.prompt.compose(COMPOSE)
  expect(withRules.sections.some((s: any) => s.id === 'cc-bezel:ste-mode')).toBe(true)

  state.values.steAuto = false
  const without = await $.prompt.compose(COMPOSE)
  expect(without.sections.some((s: any) => s.id === 'cc-bezel:ste-mode')).toBe(false)
})

// --- the terminal bar under the prompt

test('on the terminal the bar draws under the prompt, with no buttons and no band above', async ($: any, on: any) => {
  serve(on, store({}))

  const below = await mountBar($, 'terminal')
  expect(await below.find({ type: 'Text', text: /5h/ })).toBeTruthy()
  expect(await below.find({ type: 'Button' })).toBeFalsy()
  await below.unmount()

  const above = await $.ui.mount({ ...BAND, surface: 'terminal' }).catch(() => null)
  expect(above ? await above.find({ type: 'Text', text: /5h/ }) : null).toBeFalsy()
})

test('/bezel opens the menu panel', async ($: any, on: any) => {
  const opened: any[] = []
  on('ui.open', (_: unknown, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })

  await $.command.run({ command: 'bezel', args: '' })

  expect(opened.at(-1)?.id).toBe('cc-bezel-menu')
})

// --- the model and the effort

test('the bar shows the first four letters of the model and the effort', async ($: any, on: any) => {
  serve(on, store({ model: { model: 'claude-opus-5-6', effort: 'xhigh' } }))

  const ui = await mountBar($, 'desktop')
  const texts = ((await ui.findAll({ type: 'Text' })) as { text: string }[]).map(t => t.text.trim())
  await ui.unmount()

  expect(texts).toContain('opus')
  expect(texts).toContain('xhig')
})

test('the first request of the main loop sets the model and the effort', async ($: any, on: any) => {
  const state = store({})
  serve(on, state)
  on('clock.now', () => ({ value: 7000 }))
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'm' } }
  })

  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-sonnet-5-6', effort: 'medium', messageCount: 1 })) {
    // drain
  }

  expect(state.values.model).toEqual({ model: 'claude-sonnet-5-6', effort: 'medium' })
})

// --- the context

test('the bar shows the context fill and the window size', async ($: any, on: any) => {
  serve(on, store({ context: { percent: 40, window: 500_000 } }))

  const ui = await mountBar($, 'desktop')
  const texts = ((await ui.findAll({ type: 'Text' })) as { text: string }[]).map(t => t.text.trim())
  await ui.unmount()

  expect(texts).toContain('ctx')
  expect(texts).toContain('40%')
  expect(texts).toContain('/ 500k')
})

test('a window of a million tokens reads 1M', async ($: any, on: any) => {
  serve(on, store({ context: { percent: 3, window: 1_000_000 } }))

  const ui = await mountBar($, 'desktop')
  const texts = ((await ui.findAll({ type: 'Text' })) as { text: string }[]).map(t => t.text.trim())
  await ui.unmount()

  expect(texts).toContain('/ 1M')
})
