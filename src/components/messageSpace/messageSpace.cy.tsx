import 'cypress-real-events'

import { Server } from 'mock-socket'
import type { ReactNode } from 'react'
import { v4 as getUUID } from 'uuid'

import {
  botUser,
  supportedViewports,
  testUser,
} from '../../../cypress/support/variables'
import {
  FCCalendar,
  Image,
  MarkedMarkdown,
  type Message,
  type MessageEntry,
  type MessageGroup,
  type MessageListItem,
  OpenLayersMap,
  Prompts,
  Table,
  Text,
  UniformsForm,
} from '..'
import Icon from '../icon/icon'
import { getMockWebSocketClient } from '../mockWebSocket'
import MessageSpace from './messageSpace'

describe('MessageSpace Component', () => {
  const messageCanvas = '[data-cy=message-canvas]'

  const supportedElements = {
    TextFormat: Text,
    MarkdownFormat: MarkedMarkdown,
    ImageFormat: Image,
    LocationFormat: OpenLayersMap,
    TableFormat: Table,
    CalendarFormat: FCCalendar,
    FormFormat: UniformsForm,
    PromptsFormat: Prompts,
  }

  const conversationId = '1'

  const agentMessageData = {
    sender: botUser,
    conversationId,
  }

  const humanMessageData = {
    sender: testUser,
    conversationId,
  }

  const messages = [
    {
      ...humanMessageData,
      id: getUUID(),
      timestamp: '2024-01-02T00:00:00.000Z',
      format: 'updateMarkdownFormat',
      data: {
        text: 'message 1',
        updateId: 'someMarkdown',
      },
    },
    {
      ...agentMessageData,
      id: getUUID(),
      timestamp: '2024-01-02T00:01:00.000Z',
      format: 'TextFormat',
      data: {
        text: 'message 2',
      },
    },
    {
      ...humanMessageData,
      id: getUUID(),
      timestamp: '2024-01-02T00:12:00.000Z',
      format: 'TextFormat',
      data: {
        text: 'message 3',
      },
    },
  ]

  const messageSpace = '[data-cy=message-space]'
  const messageContainer = '[data-cy=message-container]'

  const webSocketUrl = 'ws://localhost:8082'
  const updateIdentifier = getUUID()
  const messagesToBeSent = [
    {
      ...humanMessageData,
      id: getUUID(),
      timestamp: new Date().toISOString(),
      format: 'TextFormat',
      data: {
        text: 'Could you show me an example of the streaming text component?',
      },
    },
    {
      ...agentMessageData,
      id: getUUID(),
      timestamp: new Date().toISOString(),
      format: 'updateTextFormat',
      data: {
        text: 'Sure!',
        updateId: updateIdentifier,
      },
    },
    {
      ...agentMessageData,
      id: getUUID(),
      timestamp: new Date().toISOString(),
      format: 'updateTextFormat',
      data: {
        text: ' The text',
        updateId: updateIdentifier,
      },
    },
    {
      ...agentMessageData,
      id: updateIdentifier,
      timestamp: new Date().toISOString(),
      format: 'updateTextFormat',
      data: {
        text: ' is displayed',
        updateId: updateIdentifier,
      },
    },
    {
      ...agentMessageData,
      id: updateIdentifier,
      timestamp: new Date().toISOString(),
      format: 'updateTextFormat',
      data: {
        text: ' progressively.',
        updateId: updateIdentifier,
      },
    },
  ]

  let server: Server | null

  const setupWebSocketServer = () => {
    server = new Server(webSocketUrl)
    const serverDelay = 50
    server.on('connection', (socket) => {
      messagesToBeSent.forEach((message, index) => {
        setTimeout(
          () => socket.send(JSON.stringify(message)),
          serverDelay + index * serverDelay
        )
      })
    })
  }

  const teardownWebSocketServer = () => {
    if (server) {
      server.stop()
      server = null
    }
  }
  supportedViewports.forEach((viewport) => {
    it(`renders correctly with provided messages on ${viewport} screen`, () => {
      const mockWsClient = {
        send: cy.stub(),
        close: cy.stub(),
        reconnect: cy.stub(),
      }

      cy.viewport(viewport)
      cy.mount(
        <MessageSpace
          ws={mockWsClient}
          sender={testUser}
          receivedMessages={messages}
          supportedElements={supportedElements}
          getProfileComponent={(message: Message) => {
            if (message.sender.name?.includes('Agent')) {
              return <Icon name="smart_toy" />
            } else {
              return <Icon name="account_circle" />
            }
          }}
        />
      )
      const messageSpace = '[data-cy=message-space]'
      const messageCanvas = '[data-cy=message-canvas]'
      cy.get(messageSpace).should('exist')

      messages.forEach((message, index) => {
        cy.get(messageSpace).should('contain', message.data.text)
        if (message.sender.name?.includes('Agent')) {
          cy.get(messageCanvas)
            .eq(index)
            .within(() => {
              cy.get('span[data-cy="smart-toy-icon"]').should('exist')
            })
        } else {
          cy.get(messageCanvas)
            .eq(index)
            .within(() => {
              cy.get('span[data-cy="account-circle-icon"]').should('exist')
            })
        }
      })
    })

    it(`can receive and render messages from websocket on ${viewport} screen`, () => {
      setupWebSocketServer()
      cy.viewport(viewport)
      cy.mount(
        <MessageSpace
          ws={getMockWebSocketClient(webSocketUrl)}
          sender={testUser}
          receivedMessages={[
            {
              ...humanMessageData,
              id: getUUID(),
              timestamp: '2024-01-02T00:00:00.000Z',
              format: 'TextFormat',
              data: {
                text: 'Existing message',
              },
            },
          ]}
          supportedElements={supportedElements}
          getProfileComponent={(message: Message) => {
            if (message.sender.name?.includes('Agent')) {
              return <Icon name="smart_toy" />
            } else {
              return <Icon name="account_circle" />
            }
          }}
        />
      )
      const messageSpace = '[data-cy=message-space]'
      cy.get(messageSpace).should('exist')
      cy.get(messageSpace).should('contain', 'Existing message')
      cy.get(messageSpace).should(
        'not.contain',
        'Sure! The text is displayed progressively.'
      )
      cy.get(messageCanvas).should('have.length', 1)
      messagesToBeSent.forEach((message) => {
        cy.get(messageSpace).should('contain', message.data.text)
      })
      cy.get(messageSpace).should(
        'contain',
        'Sure! The text is displayed progressively.'
      )
      const totalDisplayedMessages = 3
      cy.get(messageCanvas).should('have.length', totalDisplayedMessages)
      teardownWebSocketServer()
    })

    // Cypress 16's default 'modern' visibility check treats a message scrolled out of
    // the container as visible; this test relies on the earlier behavior.
    it(
      `scrolls to bottom when "Go to bottom" button is clicked on ${viewport} screen`,
      { visibilityStrategy: 'legacy' },
      () => {
        // The button returns once scrolling has settled.
        const waitTime = 1000

        const mockWsClient = {
          send: cy.stub(),
          close: cy.stub(),
          reconnect: cy.stub(),
        }

        cy.viewport(viewport)
        cy.mount(
          <div style={{ height: '200px', display: 'flex' }}>
            <MessageSpace
              ws={mockWsClient}
              sender={testUser}
              receivedMessages={messages}
              supportedElements={supportedElements}
            />
          </div>
        )

        cy.get('p').contains('message 3').should('be.visible')
        cy.get(messageSpace).contains('message 1').should('not.be.visible')
        cy.get(messageContainer).scrollTo('top', { duration: 500 })
        // eslint-disable-next-line cypress/no-unnecessary-waiting
        cy.wait(waitTime)
        cy.get('[data-cy=scroll-down-button]').should('be.visible').realClick()

        cy.get(messageSpace).then((messageList) => {
          cy.wrap(messageList).within(() => {
            cy.contains('message 3').should('be.visible')
          })
        })
      }
    )

    it(
      `keeps the scroll button compact until a message arrives below on ${viewport} screen`,
      { visibilityStrategy: 'legacy' },
      () => {
        let deliver: (message: Message) => void = () => undefined
        const mockWsClient = {
          send: cy.stub(),
          close: cy.stub(),
          reconnect: cy.stub(),
          onReceive: (handler: (message: Message) => void) => {
            deliver = handler
          },
        }
        const scrollButton = '[data-cy=scroll-down-button]'

        cy.viewport(viewport)
        cy.mount(
          <div style={{ height: '200px', display: 'flex' }}>
            <MessageSpace
              ws={mockWsClient}
              sender={testUser}
              receivedMessages={messages}
              supportedElements={supportedElements}
            />
          </div>
        )

        cy.get(messageContainer).scrollTo('top', { duration: 300 })
        cy.get(scrollButton)
          .should('be.visible')
          .and('have.attr', 'aria-label', 'Scroll down')
          .and('not.contain', 'New messages')

        cy.then(() =>
          deliver({
            ...messages[1],
            id: getUUID(),
            timestamp: '2024-01-03T00:00:00.000Z',
            data: { text: 'A message below' },
          })
        )
        cy.get(scrollButton).should('contain', 'New messages').realClick()
        cy.contains('A message below').should('be.visible')
        cy.get(scrollButton).should('not.exist')
      }
    )

    it(`renders form response correctly on ${viewport} screen`, () => {
      const mockWsClient = {
        send: cy.stub(),
        close: cy.stub(),
        reconnect: cy.stub(),
      }

      cy.viewport(viewport)
      cy.mount(
        <MessageSpace
          ws={mockWsClient}
          sender={testUser}
          receivedMessages={[
            {
              ...agentMessageData,
              id: 'formId',
              timestamp: '2024-01-02T00:01:00.000Z',
              format: 'FormFormat',
              data: {
                title: 'Choose the days',
                schema: {
                  title: 'Address',
                  type: 'object',
                  properties: {
                    city: { type: 'string' },
                    state: { type: 'string' },
                    street: { type: 'string' },
                    zip: { type: 'string', pattern: '[0-9]{5}' },
                  },
                  required: ['street', 'zip', 'state'],
                },
              },
            },
            {
              ...humanMessageData,
              id: getUUID(),
              timestamp: '2024-01-02T00:12:00.000Z',
              inReplyTo: 'formId',
              format: 'formResponse',
              data: {
                inReplyTo: 'formId',
                data: {
                  city: 'Vancouver',
                  state: 'BC',
                  street: '1575 W Georgia St',
                  zip: 'V6G 2V3',
                },
              },
            },
          ]}
          supportedElements={supportedElements}
          getProfileComponent={(message: Message) => {
            if (message.sender.name?.includes('Agent')) {
              return <Icon name="smart_toy" />
            } else {
              return <Icon name="account_circle" />
            }
          }}
        />
      )
      const messageSpace = '[data-cy=message-space]'
      cy.get(messageSpace).should('exist')
      cy.get(messageSpace)
        .find('input')
        .first()
        .should('have.value', 'Vancouver')
      cy.get(messageSpace).find('input').last().should('have.value', 'V6G 2V3')
    })

    it(`renders prompts properly in the correct position on ${viewport} screen`, () => {
      cy.viewport(viewport)
      const mockWsClient = {
        send: cy.stub(),
        close: cy.stub(),
        reconnect: cy.stub(),
      }
      cy.mount(
        <div style={{ height: '200px', display: 'flex' }}>
          <MessageSpace
            ws={mockWsClient}
            sender={testUser}
            receivedMessages={[
              ...messages,
              {
                id: getUUID(),
                format: 'PromptsFormat',
                conversationId: conversationId,
                timestamp: new Date().toISOString(),
                data: {
                  prompts: ['top prompt'],
                  position: 'inConversation',
                },
                sender: botUser,
              },
              {
                id: getUUID(),
                format: 'PromptsFormat',
                conversationId: conversationId,
                timestamp: new Date().toISOString(),
                data: {
                  prompts: ['bottom prompt'],
                },
                sender: botUser,
              },
            ]}
            supportedElements={supportedElements}
          />
        </div>
      )
      cy.get(messageContainer).should('contain', 'top prompt')
      cy.get(messageSpace).contains('bottom prompt')
      cy.get(messageContainer).should('not.contain', 'bottom prompt')
    })

    it(`only renders bottom prompts when it's the last message in the receivedMessages on ${viewport} screen`, () => {
      cy.viewport(viewport)
      const mockWsClient = {
        send: cy.stub(),
        close: cy.stub(),
        reconnect: cy.stub(),
      }
      cy.mount(
        <div style={{ height: '200px', display: 'flex' }}>
          <MessageSpace
            ws={mockWsClient}
            sender={testUser}
            receivedMessages={[
              ...messages,
              {
                id: getUUID(),
                format: 'PromptsFormat',
                conversationId: conversationId,
                timestamp: new Date().toISOString(),
                data: {
                  prompts: ['bottom prompt'],
                },
                sender: botUser,
              },
              {
                id: getUUID(),
                format: 'PromptsFormat',
                conversationId: conversationId,
                timestamp: new Date().toISOString(),
                data: {
                  prompts: ['top prompt'],
                  position: 'inConversation',
                },
                sender: botUser,
              },
            ]}
            supportedElements={supportedElements}
          />
        </div>
      )
      cy.get(messageContainer).should('contain', 'top prompt')
      cy.get(messageSpace).should('not.contain', 'bottom prompt')
    })
  })

  describe('anchor', () => {
    const width = 1000
    const height = 600
    const tolerance = 2
    const sliver = 4
    const many: Message[] = Array.from({ length: 40 }, (_, index) => ({
      sender: botUser,
      conversationId: '1',
      id: `anchor-${index}`,
      timestamp: '2024-01-02T00:00:00.000Z',
      format: 'TextFormat',
      data: { text: `long message ${index}` },
    }))

    function expectAtTop(messageId: string) {
      cy.get('[data-cy=message-container]').should(($container) => {
        const message = $container[0].querySelector(`[id="${messageId}"]`)
        expect(message).not.to.equal(null)
        expect(message!.getBoundingClientRect().top).to.be.closeTo(
          $container[0].getBoundingClientRect().top,
          tolerance
        )
      })
    }

    it('starts with the anchor message at the top', () => {
      cy.viewport(width, height)
      cy.mount(
        <div style={{ height: '300px', display: 'flex' }}>
          <MessageSpace
            ws={{ send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }}
            sender={testUser}
            receivedMessages={many}
            supportedElements={supportedElements}
            initialAnchorMessageId="anchor-10"
          />
        </div>
      )
      expectAtTop('anchor-10')
    })

    it(
      'scrolls to the bottom when the anchor is not in the list',
      { visibilityStrategy: 'legacy' },
      () => {
        cy.viewport(width, height)
        cy.mount(
          <div style={{ height: '300px', display: 'flex' }}>
            <MessageSpace
              ws={{ send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }}
              sender={testUser}
              receivedMessages={many}
              supportedElements={supportedElements}
              initialAnchorMessageId="missing"
            />
          </div>
        )
        cy.get('#anchor-39').should('be.visible')
      }
    )

    it('reports the message at the top when scrolled', () => {
      const onTop = cy.stub().as('onTop')
      cy.viewport(width, height)
      cy.mount(
        <div style={{ height: '300px', display: 'flex' }}>
          <MessageSpace
            ws={{ send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }}
            sender={testUser}
            receivedMessages={many}
            supportedElements={supportedElements}
            onTopMessageChange={onTop}
          />
        </div>
      )
      cy.get('#anchor-39').should('be.visible')
      cy.get('[data-cy=message-container]').scrollTo('top')
      // The list scrolls smoothly, and Cypress's scrollTo may end without a last scroll event.
      cy.get('[data-cy=message-container]').then(($container) => {
        $container[0].dispatchEvent(new Event('scroll'))
      })
      cy.get('@onTop').should('have.been.calledWith', 'anchor-0')
      // A sliver of the previous message does not make it the top one.
      cy.get('[data-cy=message-container]').then(($container) => {
        const container = $container[0]
        const second = container.querySelector('[id="anchor-1"]')!
        container.scrollTop +=
          second.getBoundingClientRect().top -
          container.getBoundingClientRect().top -
          sliver
      })
      cy.get('@onTop').should('have.been.calledWith', 'anchor-1')
    })
  })

  describe('grouping', () => {
    const text = (id: string, sender = botUser): Message => ({
      sender,
      conversationId: '1',
      id,
      timestamp: '2024-01-02T00:00:00.000Z',
      format: 'TextFormat',
      data: { text: `text ${id}` },
    })
    const prompts: Message = {
      sender: botUser,
      conversationId: '1',
      id: 'prompts',
      timestamp: '2024-01-02T00:00:00.000Z',
      format: 'PromptsFormat',
      data: { prompts: ['next question'] },
    }
    // The steps of every message whose id starts with "step" go in one group, where the first step arrived.
    const groupSteps = (entries: MessageEntry[]): MessageListItem[] => {
      const steps = entries
        .filter((entry) => entry.key.startsWith('step'))
        .map((entry) => entry.key)
      const items: MessageListItem[] = []
      entries.forEach((entry) => {
        if (!entry.key.startsWith('step')) {
          items.push(entry.key)
        } else if (entry.key === steps[0]) {
          items.push({ key: 'fold', messageKeys: steps })
        }
      })
      return items
    }
    const renderFold = (group: MessageGroup, rendered: ReactNode[]) => (
      <div data-cy="fold">
        <span data-cy="fold-label">{group.messageKeys.length} steps</span>
        {rendered}
      </div>
    )

    function mount(messages: Message[], grouped = true) {
      cy.mount(
        <MessageSpace
          ws={{ send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }}
          sender={testUser}
          receivedMessages={messages}
          supportedElements={supportedElements}
          {...(grouped && {
            groupMessages: groupSteps,
            renderGroup: renderFold,
          })}
        />
      )
    }

    it('shows a group where its first message arrived, through renderGroup', () => {
      mount([
        text('question', testUser),
        text('step-1'),
        text('step-2'),
        text('answer'),
      ])
      cy.get('[data-cy=message-container] > *').then(($items) => {
        expect([...$items].map((item) => item.id)).to.deep.equal([
          'question',
          'fold',
          'answer',
        ])
      })
      cy.get('[data-cy=fold-label]').should('have.text', '2 steps')
      cy.get('[data-cy=fold] #step-1').should('exist')
      cy.get('[data-cy=fold] #step-2').should('exist')
    })

    it('keeps the prompts at the bottom when a message joins a group after them', () => {
      mount([
        text('question', testUser),
        text('step-1'),
        text('answer'),
        prompts,
        text('step-2'),
      ])
      cy.get('[data-cy=fold-label]').should('have.text', '2 steps')
      cy.contains('next question').should('exist')
    })

    it('shows every message on its own without groupMessages', () => {
      const messageCount = 3
      mount([text('question', testUser), text('step-1'), text('answer')], false)
      cy.get('[data-cy=fold]').should('not.exist')
      cy.get('[data-cy=message-container] > .rustic-message-canvas').should(
        'have.length',
        messageCount
      )
    })

    it('shows a message the grouping leaves out at the end', () => {
      cy.mount(
        <MessageSpace
          ws={{ send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }}
          sender={testUser}
          receivedMessages={[text('first'), text('second')]}
          supportedElements={supportedElements}
          groupMessages={() => ['second']}
        />
      )
      cy.get('[data-cy=message-container] > *').then(($items) => {
        expect([...$items].map((item) => item.id)).to.deep.equal([
          'second',
          'first',
        ])
      })
    })
  })
})
