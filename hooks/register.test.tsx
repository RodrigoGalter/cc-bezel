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

test('the band shows project, branch and both limits', async ($, on) => {
  on('state.get', (_, e) => {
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

test('the band draws on every surface', async ($, on) => {
  on('state.get', () => ({ value: { value: { project: 'p', branch: 'b', fiveHour: 1, sevenDay: 2 }, version: 1 } }))

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Sem/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('the backdrop scene draws the bar at the top on mobile', async ($, on) => {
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

test('the fill is full and green while the cache is fresh', async ($, on) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000)

  expect(fill?.width).toBe('100%')
  expect(fill?.backgroundColor).toBe('rgba(63, 185, 80, 0.35)')
  expect(track?.backgroundColor).toBe('rgba(128, 128, 128, 0.14)')
})

test('at half the time the fill is half and yellow', async ($, on) => {
  const { fill } = await barAt($, on, 'desktop', { at: 1000, ttlMs: HOUR }, 1000 + HOUR / 2)

  expect(fill?.width).toBe('50%')
  expect(fill?.backgroundColor).toBe('rgba(227, 179, 65, 0.35)')
})

test('the colour blends between the marks, no jumps', async ($, on) => {
  // 45 minutes left: halfway between green (full) and yellow (half)
  const { fill } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, 15 * 60_000)

  expect(fill?.width).toBe('75%')
  expect(fill?.backgroundColor).toBe('rgba(145, 182, 73, 0.35)')
})

test('with 5 minutes left the fill is red', async ($, on) => {
  const { fill } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR - 5 * 60_000)

  expect(fill?.width).toBe('8%')
  expect(fill?.backgroundColor).toBe('rgba(248, 81, 73, 0.35)')
})

test('at zero the fill is gone and only the gray track is left', async ($, on) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: 0, ttlMs: HOUR }, HOUR + 1)

  expect(fill).toBeUndefined()
  expect(track?.backgroundColor).toBe('rgba(128, 128, 128, 0.14)')
})

test('before any request there is only the track', async ($, on) => {
  const { fill, track } = await barAt($, on, 'desktop', { at: null, ttlMs: HOUR }, 5000)

  expect(fill).toBeUndefined()
  expect(track).toBeTruthy()
})

test('a terminal draws no alpha: the tint is blended onto a dark base', async ($, on) => {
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

test('a request that wrote a 1h cache starts the count for an hour', async ($, on) => {
  const cache = await stepWith($, on, { at: null, ttlMs: 300_000 }, {
    cache_creation_input_tokens: 10, ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10,
  })

  expect(cache).toEqual({ at: 7000, ttlMs: HOUR })
})

test('a request that wrote a 5m cache counts five minutes', async ($, on) => {
  const cache = await stepWith($, on, { at: null, ttlMs: HOUR }, {
    cache_creation_input_tokens: 10, ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 0,
  })

  expect(cache).toEqual({ at: 7000, ttlMs: 300_000 })
})

test('a request that only read the cache renews it and keeps its lifetime', async ($, on) => {
  const cache = await stepWith($, on, { at: 1000, ttlMs: HOUR }, { cache_read_input_tokens: 500 })

  expect(cache).toEqual({ at: 7000, ttlMs: HOUR })
})

test('a request that used no cache leaves the count alone', async ($, on) => {
  const cache = await stepWith($, on, { at: 1000, ttlMs: HOUR }, {})

  expect(cache).toEqual({ at: 1000, ttlMs: HOUR })
})
