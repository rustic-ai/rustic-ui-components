import 'cypress-real-events'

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
import MessageArchive from './messageArchive'

describe('MessageArchive Component', () => {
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

  const messageArchive = '[data-cy=message-archive]'
  const messageContainer = '[data-cy=message-container]'

  supportedViewports.forEach((viewport) => {
    it(`renders correctly with provided messages on ${viewport} screen`, () => {
      cy.viewport(viewport)
      cy.mount(
        <MessageArchive
          getHistoricMessages={() => {
            return new Promise((resolve) => {
              resolve(messages)
            })
          }}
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
      const messageCanvas = '[data-cy=message-canvas]'
      cy.get(messageArchive).should('exist')

      messages.forEach((message, index) => {
        cy.get(messageArchive).should('contain', message.data.text)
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

    // Cypress 16's default 'modern' visibility check treats a message scrolled out of
    // the container as visible; this test relies on the earlier behavior.
    it(
      `scrolls to bottom when "Go to bottom" button is clicked on ${viewport} screen`,
      { visibilityStrategy: 'legacy' },
      () => {
        // The button returns once scrolling has settled.
        const waitTime = 1000
        const edgeTolerance = 16

        cy.viewport(viewport)
        cy.mount(
          <div style={{ height: '200px', display: 'flex' }}>
            <MessageArchive
              getHistoricMessages={() => {
                return new Promise((resolve) => {
                  resolve(messages)
                })
              }}
              supportedElements={supportedElements}
            />
          </div>
        )

        cy.get('p').contains('message 3').should('be.visible')
        cy.get(messageArchive).contains('message 1').should('not.be.visible')
        cy.get(messageContainer).scrollTo('top', { duration: 500 })
        // eslint-disable-next-line cypress/no-unnecessary-waiting
        cy.wait(waitTime)
        cy.get('[data-cy=scroll-down-button]')
          .should('be.visible')
          .and('have.attr', 'aria-label', 'Scroll down')
          .and('not.contain.text', 'Scroll down')
        // Docked at the right edge, not over the middle of the messages.
        cy.get(messageContainer).then((container) => {
          const containerRight = container[0].getBoundingClientRect().right
          cy.get('[data-cy=scroll-down-button]').then((button) => {
            const buttonRight = button[0].getBoundingClientRect().right
            expect(containerRight - buttonRight).to.be.within(0, edgeTolerance)
          })
        })
        cy.get('[data-cy=scroll-down-button]').realClick()

        cy.get(messageArchive).then((messageList) => {
          cy.wrap(messageList).within(() => {
            cy.contains('message 3').should('be.visible')
          })
        })
      }
    )

    it(`displays info message when provided on ${viewport} screen`, () => {
      const infoMessageText =
        'This is an important notice about this conversation'
      cy.viewport(viewport)
      cy.mount(
        <MessageArchive
          getHistoricMessages={() => {
            return new Promise((resolve) => {
              resolve(messages)
            })
          }}
          supportedElements={supportedElements}
          infoMessage={infoMessageText}
        />
      )
      const infoMessage = '[data-cy=info-message]'

      cy.get(infoMessage).should('exist')
      cy.get(infoMessage).should('contain', infoMessageText)
    })
  })

  describe('anchor', () => {
    const width = 1000
    const height = 600
    const tolerance = 2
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
          <MessageArchive
            getHistoricMessages={() => Promise.resolve(many)}
            supportedElements={supportedElements}
            initialAnchorMessageId="anchor-10"
          />
        </div>
      )
      expectAtTop('anchor-10')
    })
  })

  describe('grouping', () => {
    const text = (id: string): Message => ({
      sender: botUser,
      conversationId: '1',
      id,
      timestamp: '2024-01-02T00:00:00.000Z',
      format: 'TextFormat',
      data: { text: `text ${id}` },
    })

    it('groups a stopped chat the same way', () => {
      cy.mount(
        <MessageArchive
          getHistoricMessages={() =>
            Promise.resolve([
              text('question'),
              text('step-1'),
              text('step-2'),
              text('answer'),
            ])
          }
          supportedElements={supportedElements}
          groupMessages={(entries: MessageEntry[]): MessageListItem[] => [
            'question',
            {
              key: 'fold',
              messageKeys: entries
                .filter((entry) => entry.key.startsWith('step'))
                .map((entry) => entry.key),
            },
            'answer',
          ]}
          renderGroup={(group: MessageGroup, rendered: ReactNode[]) => (
            <div data-cy="fold">
              <span data-cy="fold-label">{group.messageKeys.length} steps</span>
              {rendered}
            </div>
          )}
        />
      )
      cy.get('[data-cy=message-container] > *').then(($items) => {
        expect([...$items].map((item) => item.id)).to.deep.equal([
          'question',
          'fold',
          'answer',
        ])
      })
      cy.get('[data-cy=fold-label]').should('have.text', '2 steps')
    })
  })
})
