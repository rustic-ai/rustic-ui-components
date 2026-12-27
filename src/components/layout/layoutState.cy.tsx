/* eslint-disable no-magic-numbers */
import { botUser, testUser } from '../../../cypress/support/variables'
import { getCombinedMessages } from '../helper'
import type { Message, MessageData } from '../types'
import {
  type LayoutCache,
  type ResolvedPart,
  resolveLayout,
} from './layoutState'

const otherAgent = { id: 'other-agent', name: 'Other agent' }

/** Feeds messages through the chat's grouping, then resolves the layout's group as the component does. */
class Chat {
  groups: { [key: string]: Message[] } = {}
  cache: LayoutCache = new Map()
  private count = 0

  receive(format: string, data: MessageData, sender = botUser) {
    this.count += 1
    this.groups = getCombinedMessages(this.groups, {
      id: `m${this.count}`,
      timestamp: '2024-01-02T00:00:00.000Z',
      conversationId: 'c',
      sender,
      format,
      data,
    })
  }

  layout(data: MessageData) {
    this.receive('updateLayoutFormat', { updateId: 'L', ...data })
  }

  update(
    partId: string,
    updateType: string,
    data: MessageData,
    sender = botUser
  ) {
    this.receive(
      'updateLayoutFormat',
      { updateId: 'L', partId, updateType, data },
      sender
    )
  }

  reply(format: string, partId: string, data: unknown) {
    this.receive(format, { inReplyTo: 'L', partId, data }, testUser)
  }

  cards() {
    return Object.keys(this.groups)
  }

  view() {
    return resolveLayout(this.groups.L ?? [], this.cache)?.layout
  }

  part(id: string): ResolvedPart {
    const find = (parts: ResolvedPart[]): ResolvedPart | undefined => {
      for (const part of parts) {
        if (part.id === id) {
          return part
        }
        const inside = part.layout && find(part.layout.parts)
        if (inside) {
          return inside
        }
      }
    }
    return find(this.view()?.parts ?? []) as ResolvedPart
  }

  ids() {
    return this.view()?.parts.map((part) => part.id)
  }
}

function text(id: string, value = 'x', extra: MessageData = {}) {
  return { id, format: 'TextFormat', data: { text: value }, ...extra }
}

function chart(values: object[]) {
  return { spec: { mark: 'line', data: { values } } }
}

function chartPart(id: string, values: object[]) {
  return { id, format: 'VegaLiteFormat', data: chart(values) }
}

function tablePart(id: string, rows: object[]) {
  return { id, format: 'TableFormat', data: { data: rows } }
}

function question(id: string) {
  return {
    id,
    format: 'QuestionFormat',
    data: { title: 'Stop the pump?', options: ['Stop', 'Keep running'] },
  }
}

/** The points a chart part ends up with, the way the chart component reads them. */
function points(part: ResolvedPart) {
  const base = part.data?.spec.data.values
  const updates = (part.updatedData ?? []).flatMap(
    (update) => update.spec.data.values
  )
  return part.updateType === 'replace' ? updates : [...base, ...updates]
}

function twoColumns() {
  return {
    arrangement: 'columns',
    parts: [chartPart('c', [{ t: 0 }]), tablePart('t', [{ r: 0 }])],
  }
}

describe('resolveLayout', () => {
  it('shows nothing until a complete layout arrives', () => {
    const chat = new Chat()
    chat.update('t', 'append', { data: [{ r: 1 }] })
    expect(chat.view()).to.equal(undefined)
  })

  it('applies an update that arrived before its layout', () => {
    const chat = new Chat()
    chat.update('t', 'append', { data: [{ r: 1 }] })
    chat.layout(twoColumns())
    expect(chat.part('t').updatedData).to.deep.equal([
      { data: [{ r: 1 }], updateType: 'append' },
    ])
    expect(chat.cards()).to.deep.equal(['L'])
  })

  it('keeps one part’s appends when another part is replaced', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.update('t', 'replace', { data: [{ r: 9 }] })
    chat.update('c', 'append', chart([{ t: 2 }]))

    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }, { t: 2 }])
    expect(chat.part('t').updateType).to.equal('replace')
    expect(chat.part('t').updatedData).to.deep.equal([
      { data: [{ r: 9 }], updateType: 'replace' },
    ])
    expect(chat.cards()).to.deep.equal(['L'])
  })

  it('makes a part replace the base for the appends after it', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.update('c', 'replace', chart([{ t: 7 }, { t: 8 }]))
    chat.update('c', 'append', chart([{ t: 9 }]))

    expect(points(chat.part('c'))).to.deep.equal([{ t: 7 }, { t: 8 }, { t: 9 }])
    expect(chat.part('c').data?.spec.mark).to.equal('line')
  })

  it('gives a replaced part its new title along with its new content', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [text('gain', 'Business gain', { label: 'Gain' })],
    })
    chat.update('gain', 'replace', { title: '$64k net', text: 'Business gain' })

    expect(chat.part('gain').data).to.deep.equal({
      text: 'Business gain',
      title: '$64k net',
    })
    expect(chat.part('gain').updatedData).to.deep.equal([
      { title: '$64k net', text: 'Business gain', updateType: 'replace' },
    ])

    chat.update('gain', 'append', { text: ' after credits' })
    expect(chat.part('gain').data?.title).to.equal('$64k net')
    expect(chat.part('gain').updateType).to.equal('append')
  })

  it('keeps a part named by its id alone, with its updates, and lets it take more', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [{ id: 'c' }, { id: 't' }, question('ask')],
    })

    expect(chat.view()?.arrangement).to.equal('stack')
    expect(chat.ids()).to.deep.equal(['c', 't', 'ask'])
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }])

    chat.update('c', 'append', chart([{ t: 2 }]))
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }, { t: 2 }])
  })

  it('keeps a nested layout with everything inside it', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [
        {
          id: 'compare',
          format: 'LayoutFormat',
          data: twoColumns(),
        },
        text('note'),
      ],
    })
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [text('heading', 'Revision 2'), { id: 'compare' }],
    })

    expect(chat.ids()).to.deep.equal(['heading', 'compare'])
    expect(chat.part('compare').layout?.arrangement).to.equal('columns')
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }])
    chat.update('t', 'append', { data: [{ r: 1 }] })
    expect(chat.part('t').updatedData).to.have.length(1)
  })

  it('moves a kept part into and out of a nested layout', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [
        {
          id: 'charts',
          format: 'LayoutFormat',
          data: { arrangement: 'columns', parts: [{ id: 'c' }, text('new')] },
        },
        { id: 't' },
      ],
    })
    expect(chat.part('charts').layout?.parts.map((p) => p.id)).to.deep.equal([
      'c',
      'new',
    ])
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }])

    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [{ id: 'c' }],
    })
    expect(chat.ids()).to.deep.equal(['c'])
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }])
  })

  it('gives a kept part its new label and open state', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'sections',
      parts: [text('a', 'x', { label: 'Evidence', open: true })],
    })
    chat.layout({
      updateType: 'replace',
      arrangement: 'sections',
      parts: [{ id: 'a', label: 'Evidence (2)', open: false }],
    })
    expect(chat.part('a').label).to.equal('Evidence (2)')
    expect(chat.part('a').open).to.equal(false)
    expect(chat.part('a').data).to.deep.equal({ text: 'x' })
  })

  it('starts a part again when a replacement gives it in full, and removes one left out', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [chartPart('c', [])],
    })
    expect(points(chat.part('c'))).to.deep.equal([])
    expect(chat.ids()).to.deep.equal(['c'])

    chat.update('t', 'append', { data: [{ r: 1 }] })
    expect(chat.ids()).to.deep.equal(['c'])
  })

  it('leaves out a kept part that the layout doesn’t have', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [{ id: 'ghost' }, { id: 't' }],
    })
    expect(chat.ids()).to.deep.equal(['t'])
  })

  it('ignores an update for a part the layout doesn’t have', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    chat.update('nope', 'replace', { text: 'x' })
    expect(chat.ids()).to.deep.equal(['c', 't'])
  })

  it('replaces the layout when a complete one arrives with the same ID and no update type', () => {
    const chat = new Chat()
    chat.layout({ arrangement: 'stack', parts: [text('a', 'first')] })
    chat.layout({ arrangement: 'stack', parts: [text('a', 'second')] })
    expect(chat.part('a').data).to.deep.equal({ text: 'second' })
    expect(chat.cards()).to.deep.equal(['L'])
  })

  it('ignores a complete layout marked append', () => {
    const chat = new Chat()
    chat.layout({ arrangement: 'stack', parts: [text('a', 'first')] })
    chat.layout({
      updateType: 'append',
      arrangement: 'stack',
      parts: [text('a', 'second')],
    })
    expect(chat.part('a').data).to.deep.equal({ text: 'first' })
  })

  it('replaces a part whose component reads no updates by giving it the new data', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [
        {
          id: 'g',
          format: 'MermaidFormat',
          data: { title: 'Flow', diagram: 'graph TD; A-->B' },
        },
      ],
    })
    chat.update('g', 'append', { diagram: '; B-->C' })
    expect(chat.part('g').data?.diagram).to.equal('graph TD; A-->B')

    chat.update('g', 'replace', { diagram: 'graph TD; A-->B; B-->C' })
    expect(chat.part('g').data).to.deep.equal({
      title: 'Flow',
      diagram: 'graph TD; A-->B; B-->C',
    })
    expect(chat.part('g').updatedData).to.equal(undefined)
    expect(chat.part('g').revision).to.equal(1)
  })

  it('doesn’t let another sender change the layout', () => {
    const chat = new Chat()
    chat.layout({ arrangement: 'stack', parts: [text('a')] })
    chat.update('a', 'append', { text: '!' }, otherAgent)
    expect(chat.part('a').updatedData).to.equal(undefined)
    expect(chat.cards()).to.have.length(2)
  })

  it('shows an answer on its part and keeps the updates around it', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [chartPart('c', [{ t: 0 }]), question('ask')],
    })
    chat.update('c', 'append', chart([{ t: 1 }]))
    chat.reply('questionResponse', 'ask', 'Stop')
    chat.update('c', 'append', chart([{ t: 2 }]))

    expect(chat.part('ask').data?.data).to.equal('Stop')
    expect(points(chat.part('c'))).to.deep.equal([{ t: 0 }, { t: 1 }, { t: 2 }])
    expect(chat.cards()).to.deep.equal(['L'])
    // The reply is not merged onto the layout's own data.
    expect(chat.groups.L[0].data.data).to.equal(undefined)
  })

  it('shows an answer only on the part that was answered', () => {
    const form = (id: string) => ({
      id,
      format: 'FormFormat',
      data: {
        schema: { type: 'object', properties: { n: { type: 'number' } } },
      },
    })
    const chat = new Chat()
    chat.layout({ arrangement: 'columns', parts: [form('f1'), form('f2')] })
    chat.reply('formResponse', 'f2', { n: 2 })

    expect(chat.part('f1').data?.data).to.equal(undefined)
    expect(chat.part('f2').data?.data).to.deep.equal({ n: 2 })
  })

  it('keeps a kept question’s answer, and asks again with a new id', () => {
    const chat = new Chat()
    chat.layout({ arrangement: 'stack', parts: [question('decision-r1')] })
    chat.reply('questionResponse', 'decision-r1', 'Stop')
    chat.layout({
      updateType: 'replace',
      arrangement: 'stack',
      parts: [{ id: 'decision-r1' }, question('decision-r2')],
    })

    expect(chat.part('decision-r1').data?.data).to.equal('Stop')
    expect(chat.part('decision-r2').data?.data).to.equal(undefined)
  })

  it('doesn’t update a form or a question', () => {
    const chat = new Chat()
    chat.layout({ arrangement: 'stack', parts: [question('ask')] })
    chat.update('ask', 'replace', { options: ['Other'] })
    expect(chat.part('ask').data?.options).to.deep.equal([
      'Stop',
      'Keep running',
    ])
  })

  it('shows a layout nested two levels down and no deeper', () => {
    const nest = (id: string, inside: object) => ({
      id,
      format: 'LayoutFormat',
      data: { arrangement: 'stack', parts: [inside] },
    })
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [nest('one', nest('two', nest('three', text('leaf'))))],
    })

    expect(chat.part('two').layout).to.not.equal(undefined)
    expect(chat.part('three').layout).to.equal(undefined)
    expect(chat.part('three').format).to.equal('LayoutFormat')
  })

  it('shows a part once when an id is used twice', () => {
    const chat = new Chat()
    chat.layout({
      arrangement: 'stack',
      parts: [text('a', '1'), text('a', '2')],
    })
    expect(chat.ids()).to.deep.equal(['a'])
    expect(chat.part('a').data).to.deep.equal({ text: '1' })
  })

  it('gives an unchanged part the same object, so its component isn’t drawn again', () => {
    const chat = new Chat()
    chat.layout(twoColumns())
    const before = chat.part('t')
    chat.update('c', 'append', chart([{ t: 1 }]))
    expect(chat.part('t')).to.equal(before)
    expect(chat.part('c').updatedData).to.have.length(1)
  })
})
