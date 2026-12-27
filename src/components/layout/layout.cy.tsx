/* eslint-disable no-magic-numbers */
import 'cypress-real-events'

import { useState } from 'react'

import {
  botUser,
  supportedViewports,
  testUser,
} from '../../../cypress/support/variables'
import {
  CodeSnippet,
  ElementRenderer,
  MarkedMarkdown,
  type Message,
  type MessageData,
  Question,
  Table,
  Text,
  UniformsForm,
  VegaLiteViz,
} from '..'
import { getCombinedMessages } from '../helper'
import Layout from './layout'

const supportedElements = {
  TextFormat: Text,
  MarkdownFormat: MarkedMarkdown,
  TableFormat: Table,
  VegaLiteFormat: VegaLiteViz,
  CodeFormat: CodeSnippet,
  FormFormat: UniformsForm,
  QuestionFormat: Question,
  LayoutFormat: Layout,
}

let count = 0
function message(format: string, data: MessageData, sender = botUser): Message {
  count += 1
  return {
    id: `m${count}`,
    timestamp: '2024-01-02T00:00:00.000Z',
    conversationId: 'c',
    sender,
    format,
    data,
  }
}

function layout(data: MessageData) {
  return message('updateLayoutFormat', { updateId: 'L', ...data })
}

function update(partId: string, updateType: string, data: MessageData) {
  return message('updateLayoutFormat', {
    updateId: 'L',
    partId,
    updateType,
    data,
  })
}

function reply(format: string, partId: string, data: unknown) {
  return message(format, { inReplyTo: 'L', partId, data }, testUser)
}

function text(id: string, value: string, extra: MessageData = {}) {
  return { id, format: 'TextFormat', data: { text: value }, ...extra }
}

function question(id: string, title: string) {
  return {
    id,
    format: 'QuestionFormat',
    data: { title, options: ['Stop', 'Keep running'] },
  }
}

function form(id: string) {
  return {
    id,
    format: 'FormFormat',
    data: {
      title: 'Settings',
      schema: {
        type: 'object',
        properties: { city: { type: 'string' } },
      },
    },
  }
}

function chart(values: object[]) {
  return {
    spec: {
      mark: 'point',
      data: { values },
      encoding: {
        x: { field: 't', type: 'quantitative' },
        y: { field: 'v', type: 'quantitative' },
      },
    },
  }
}

// Lets a test send further messages to a layout that is already on screen.
let send: ((next: Message) => void) | undefined

function Chat(props: { messages: Message[]; ws?: boolean }) {
  const [groups, setGroups] = useState(() =>
    props.messages.reduce(getCombinedMessages, {})
  )
  send = (next) => setGroups((previous) => getCombinedMessages(previous, next))
  const ws = {
    send: cy.stub().as('sendStub'),
    close: cy.stub(),
    reconnect: cy.stub(),
  }
  return (
    <div style={{ padding: 16 }}>
      {groups.L && (
        <ElementRenderer
          messages={groups.L}
          supportedElements={supportedElements}
          sender={testUser}
          ws={props.ws === false ? undefined : ws}
        />
      )}
    </div>
  )
}

function mount(...messages: Message[]) {
  mountChat(<Chat messages={messages} />)
}

function mountChat(chat: React.ReactElement) {
  // The chat sets `send` when it first draws, which can be after `cy.mount` returns.
  cy.then(() => {
    send = undefined
  })
  cy.mount(chat)
}

function push(next: Message) {
  cy.wrap(null)
    .should(() => expect(send).to.be.a('function'))
    .then(() => send?.(next))
}

const part = (id: string) => `[data-cy=layout-part-${id}]`

describe('Layout', () => {
  supportedViewports.forEach((viewport) => {
    const narrow = viewport === 'iphone-6'

    it(`shows a stack in order, under the layout's title, on ${viewport} screen`, () => {
      cy.viewport(viewport)
      mount(
        layout({
          title: 'Pump 7',
          description: 'Signals from the last hour',
          arrangement: 'stack',
          parts: [text('a', 'First'), text('b', 'Second')],
        })
      )
      cy.get('[data-cy=layout] h5').should('have.text', 'Pump 7')
      cy.get('[data-cy=layout]').should('contain', 'Signals from the last hour')
      cy.get(part('a')).should('contain', 'First')
      cy.get(part('b')).should('contain', 'Second')
      cy.get(part('a')).then(($a) => {
        cy.get(part('b')).then(($b) => {
          expect($b[0].getBoundingClientRect().top).to.be.at.least(
            $a[0].getBoundingClientRect().bottom
          )
        })
      })
    })

    it(`shows columns ${narrow ? 'as a stack' : 'side by side at the widths given'} on ${viewport} screen`, () => {
      cy.viewport(viewport)
      mount(
        layout({
          arrangement: 'columns',
          widths: [2, 1],
          parts: [text('a', 'Wide'), text('b', 'Narrow')],
        })
      )
      cy.get(part('a')).then(($a) => {
        cy.get(part('b')).then(($b) => {
          const a = $a[0].getBoundingClientRect()
          const b = $b[0].getBoundingClientRect()
          if (narrow) {
            expect(b.top).to.be.at.least(a.bottom)
            expect(Math.abs(a.width - b.width)).to.be.below(1)
          } else {
            expect(b.left).to.be.at.least(a.right)
            expect(Math.abs(a.top - b.top)).to.be.below(1)
            expect(a.width / b.width).to.be.closeTo(2, 0.1)
          }
        })
      })
    })

    it(`shows one tab at a time on ${viewport} screen`, () => {
      cy.viewport(viewport)
      mount(
        layout({
          arrangement: 'tabs',
          parts: [
            text('a', 'Board content', { label: 'Board' }),
            text('b', 'Evidence content', { label: 'Evidence' }),
          ],
        })
      )
      cy.contains('[role=tab]', 'Board').should(
        'have.attr',
        'aria-selected',
        'true'
      )
      cy.contains('Board content').should('be.visible')
      cy.contains('Evidence content').should('not.be.visible')
      cy.contains('[role=tab]', 'Evidence').click()
      cy.contains('Evidence content').should('be.visible')
      cy.contains('Board content').should('not.be.visible')
    })

    it(`shows sections closed unless the app opens them on ${viewport} screen`, () => {
      cy.viewport(viewport)
      mount(
        layout({
          arrangement: 'sections',
          parts: [
            text('a', 'Open content', { label: 'Summary', open: true }),
            text('b', 'Closed content', { label: 'Trace' }),
          ],
        })
      )
      cy.contains('Open content').should('be.visible')
      cy.contains('Closed content').should('not.be.visible')
      cy.contains('button', 'Trace')
        .should('have.attr', 'aria-expanded', 'false')
        .click()
      cy.contains('Closed content').should('be.visible')
      cy.contains('button', 'Summary').click()
      cy.contains('Open content').should('not.be.visible')
    })

    it(`shows a layout nested two levels down on ${viewport} screen`, () => {
      cy.viewport(viewport)
      mount(
        layout({
          arrangement: 'tabs',
          parts: [
            {
              id: 'board',
              label: 'Board',
              format: 'LayoutFormat',
              data: {
                arrangement: 'stack',
                parts: [
                  {
                    id: 'figures',
                    format: 'LayoutFormat',
                    data: {
                      title: 'Figures',
                      arrangement: 'columns',
                      parts: [text('x', 'Cash'), text('y', 'Margin')],
                    },
                  },
                  text('z', 'Below the figures'),
                ],
              },
            },
            text('other', 'Other tab', { label: 'Other' }),
          ],
        })
      )
      cy.get(part('figures')).find('h6').should('have.text', 'Figures')
      cy.get(part('figures')).find(part('x')).should('contain', 'Cash')
      cy.get(part('figures')).find(part('y')).should('contain', 'Margin')
      cy.get(part('board')).find(part('z')).should('be.visible')
    })
  })

  it('shows the other parts when one part’s format is not supported', () => {
    mount(
      layout({
        arrangement: 'stack',
        parts: [
          { id: 'a', format: 'HologramFormat', data: {} },
          text('b', 'Still here'),
        ],
      })
    )
    cy.get(part('a')).should(
      'contain',
      'Unsupported element format: HologramFormat'
    )
    cy.get(part('b')).should('contain', 'Still here')
  })

  it('shows nothing until the layout arrives, then applies the update that came first', () => {
    mount(update('a', 'append', { text: ' and more' }))
    cy.get('[data-cy=layout]').should('not.exist')
    push(layout({ arrangement: 'stack', parts: [text('a', 'Start')] }))
    cy.get(part('a')).should('contain', 'Start and more')
  })

  it('updates one part and leaves the others as they are', () => {
    mount(
      layout({
        arrangement: 'columns',
        parts: [
          text('log', 'one'),
          { id: 'rows', format: 'TableFormat', data: { data: [{ n: 1 }] } },
          {
            id: 'code',
            format: 'CodeFormat',
            data: { code: 'a = 1', language: 'python' },
          },
        ],
      })
    )
    push(update('log', 'append', { text: ' two' }))
    push(update('rows', 'append', { data: [{ n: 2 }] }))
    push(update('log', 'append', { text: ' three' }))
    cy.get(part('log')).should('contain', 'one two three')
    cy.get(part('rows')).find('tbody tr').should('have.length', 2)

    push(update('rows', 'replace', { data: [{ n: 9 }] }))
    cy.get(part('rows')).find('tbody tr').should('have.length', 1)
    cy.get(part('rows')).should('contain', '9')
    cy.get(part('log')).should('contain', 'one two three')

    push(update('code', 'append', { code: 'ignored' }))
    push(update('code', 'replace', { code: 'b = 2' }))
    cy.get(part('code')).should('contain', 'b = 2')
    cy.get(part('code')).should('not.contain', 'a = 1')
  })

  it('sends an answer with the layout’s ID and the part’s id, and locks only that part', () => {
    mount(
      layout({
        arrangement: 'columns',
        parts: [
          question('stop-1', 'Stop pump 7?'),
          question('call-1', 'Call the site?'),
        ],
      })
    )
    cy.get(part('stop-1')).contains('Keep running').click()
    cy.get('@sendStub').should('be.calledOnce')
    cy.get('@sendStub').should(
      'be.calledWithMatch',
      Cypress.sinon.match({
        format: 'questionResponse',
        data: { data: 'Keep running', inReplyTo: 'L', partId: 'stop-1' },
      })
    )
    cy.get(part('stop-1'))
      .contains('.rustic-option', 'Stop')
      .should('have.attr', 'aria-disabled', 'true')
    cy.get(part('call-1'))
      .contains('.rustic-option', 'Stop')
      .should('have.attr', 'aria-disabled', 'false')
  })

  it('shows the answers when the chat is opened again', () => {
    mount(
      layout({
        arrangement: 'stack',
        parts: [
          question('stop-1', 'Stop pump 7?'),
          form('settings'),
          question('call-1', 'Call the site?'),
        ],
      }),
      update('nope', 'replace', { text: 'x' }),
      reply('questionResponse', 'stop-1', 'Stop'),
      reply('formResponse', 'settings', { city: 'Vancouver' })
    )
    cy.get(part('stop-1'))
      .contains('.rustic-option', 'Keep running')
      .should('have.attr', 'aria-disabled', 'true')
    cy.get(part('settings')).find('input').should('have.value', 'Vancouver')
    cy.get(part('settings')).find('input').should('be.disabled')
    cy.get(part('call-1'))
      .contains('.rustic-option', 'Stop')
      .should('have.attr', 'aria-disabled', 'false')
  })

  it('asks again with a part that has a new id', () => {
    mount(
      layout({
        arrangement: 'stack',
        parts: [question('decision-r1', 'Approve revision 1?')],
      }),
      reply('questionResponse', 'decision-r1', 'Stop')
    )
    push(
      layout({
        updateType: 'replace',
        arrangement: 'stack',
        parts: [
          { id: 'decision-r1' },
          question('decision-r2', 'Approve revision 2?'),
        ],
      })
    )
    cy.get(part('decision-r1'))
      .contains('.rustic-option', 'Stop')
      .should('have.attr', 'aria-disabled', 'true')
    cy.get(part('decision-r2')).contains('.rustic-option', 'Stop').click()
    cy.get('@sendStub').should(
      'be.calledWithMatch',
      Cypress.sinon.match({ data: { partId: 'decision-r2', inReplyTo: 'L' } })
    )
  })

  it('keeps what a person has typed when a replacement keeps the form and moves it', () => {
    mount(
      layout({
        title: 'Run',
        arrangement: 'stack',
        parts: [form('settings'), text('status', 'Waiting')],
      })
    )
    cy.get(part('settings')).find('input').type('Vanc')
    push(
      layout({
        updateType: 'replace',
        title: 'Run',
        arrangement: 'stack',
        parts: [
          text('status-2', 'Running'),
          {
            id: 'side',
            format: 'LayoutFormat',
            data: {
              arrangement: 'columns',
              parts: [{ id: 'settings' }, text('help', 'Help')],
            },
          },
        ],
      })
    )
    cy.get(part('status-2')).should('contain', 'Running')
    cy.get(part('status')).should('not.exist')
    cy.get(part('side'))
      .find(part('settings'))
      .find('input')
      .should('have.value', 'Vanc')
  })

  it('keeps a chart’s appended points when a replacement moves the chart', () => {
    mount(
      layout({
        arrangement: 'stack',
        parts: [
          {
            id: 'pressure',
            format: 'VegaLiteFormat',
            data: chart([{ t: 0, v: 1 }]),
          },
        ],
      })
    )
    push(update('pressure', 'append', chart([{ t: 1, v: 2 }])))
    push(update('pressure', 'append', chart([{ t: 2, v: 3 }])))
    cy.get(part('pressure'))
      .find('path[aria-roledescription=point]')
      .should('have.length', 3)
    push(
      layout({
        updateType: 'replace',
        arrangement: 'stack',
        parts: [
          {
            id: 'charts',
            format: 'LayoutFormat',
            data: {
              arrangement: 'columns',
              parts: [{ id: 'pressure' }, text('note', 'Alarm')],
            },
          },
          question('stop-1', 'Stop pump 7?'),
        ],
      })
    )
    cy.get(part('stop-1')).should('be.visible')
    cy.get(part('charts'))
      .find(part('pressure'))
      .find('path[aria-roledescription=point]')
      .should('have.length', 3)
    push(update('pressure', 'append', chart([{ t: 3, v: 4 }])))
    cy.get(part('pressure'))
      .find('path[aria-roledescription=point]')
      .should('have.length', 4)
  })

  it('opens or closes a kept section when the app says so, and otherwise leaves the person’s choice', () => {
    mount(
      layout({
        arrangement: 'sections',
        parts: [text('a', 'Evidence text', { label: 'Evidence' })],
      })
    )
    cy.contains('button', 'Evidence').click()
    cy.contains('Evidence text').should('be.visible')
    push(
      layout({
        updateType: 'replace',
        arrangement: 'sections',
        parts: [{ id: 'a' }, text('b', 'More', { label: 'More' })],
      })
    )
    cy.contains('button', 'More').should('exist')
    cy.contains('Evidence text').should('be.visible')
    push(
      layout({
        updateType: 'replace',
        arrangement: 'sections',
        parts: [{ id: 'a', open: true, label: 'Evidence now' }],
      })
    )
    cy.contains('button', 'Evidence now').click()
    cy.contains('Evidence text').should('not.be.visible')
  })

  it('works from the keyboard', () => {
    mount(
      layout({
        arrangement: 'tabs',
        parts: [
          text('a', 'Board content', { label: 'Board' }),
          {
            id: 'more',
            label: 'More',
            format: 'LayoutFormat',
            data: {
              arrangement: 'sections',
              parts: [text('s', 'Section content', { label: 'Trace' })],
            },
          },
        ],
      })
    )
    cy.contains('[role=tab]', 'Board').focus()
    cy.realPress('ArrowRight')
    cy.realPress('Enter')
    cy.contains('[role=tab]', 'More').should(
      'have.attr',
      'aria-selected',
      'true'
    )
    cy.realPress('Tab')
    cy.focused().should('contain', 'Trace')
    cy.realPress('Enter')
    cy.contains('Section content').should('be.visible')
  })

  it('moves focus to the layout when a replacement removes the focused part', () => {
    mount(
      layout({
        arrangement: 'stack',
        parts: [question('ask-1', 'Stop?'), text('t', 'Text')],
      })
    )
    cy.get(part('ask-1')).contains('.rustic-option', 'Stop').focus()
    push(
      layout({
        updateType: 'replace',
        arrangement: 'stack',
        parts: [{ id: 't' }],
      })
    )
    cy.get(part('ask-1')).should('not.exist')
    cy.focused().should('have.attr', 'data-cy', 'layout')
  })

  it('shows forms and questions as not interactive without a connection', () => {
    mountChat(
      <Chat
        ws={false}
        messages={[
          layout({ arrangement: 'stack', parts: [question('ask', 'Stop?')] }),
        ]}
      />
    )
    cy.get(part('ask'))
      .contains('.rustic-option', 'Stop')
      .should('have.attr', 'aria-disabled', 'true')
  })
})
