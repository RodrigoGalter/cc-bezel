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
