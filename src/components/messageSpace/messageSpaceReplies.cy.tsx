/* eslint-disable no-magic-numbers */
import { botUser, testUser } from '../../../cypress/support/variables'
import {
  Layout,
  MarkedMarkdown,
  type Message,
  type MessageData,
  Question,
  Text,
  UniformsForm,
} from '..'
import { getCombinedMessages } from '../helper'
import MessageArchive from '../messageArchive/messageArchive'
import MessageSpace from './messageSpace'

const supportedElements = {
  TextFormat: Text,
  MarkdownFormat: MarkedMarkdown,
  FormFormat: UniformsForm,
  QuestionFormat: Question,
  LayoutFormat: Layout,
}

let count = 0
function message(
  format: string,
  data: MessageData,
  minute: string,
  sender = botUser
): Message {
  count += 1
  return {
    id: `m${count}`,
    timestamp: `2024-01-02T00:${minute}:00.000Z`,
    conversationId: 'c',
    sender,
    format,
    data,
  }
}

function ws() {
  return { send: cy.stub(), close: cy.stub(), reconnect: cy.stub() }
}

function mountSpace(messages: Message[]) {
  cy.mount(
    <MessageSpace
      ws={ws()}
      sender={testUser}
      receivedMessages={messages}
      supportedElements={supportedElements}
      getProfileComponent={(shown: Message) => <span>{shown.sender.name}</span>}
    />
  )
}

const card = '[data-cy=message-canvas]'

describe('getCombinedMessages with replies', () => {
  function group(messages: Message[]) {
    return messages.reduce(getCombinedMessages, {})
  }

  it('keeps the updates a group holds when a reply arrives', () => {
    const groups = group([
      message('updateFormFormat', { updateId: 'f', schema: {} }, '01'),
      message('updateFormFormat', { updateId: 'f', title: 'New' }, '02'),
      message(
        'formResponse',
        { inReplyTo: 'f', data: { n: 1 } },
        '03',
        testUser
      ),
      message('updateFormFormat', { updateId: 'f', title: 'Newer' }, '04'),
    ])

    expect(Object.keys(groups)).to.deep.equal(['f'])
    expect(groups.f.map((entry) => entry.format)).to.deep.equal([
      'updateFormFormat',
      'updateFormFormat',
      'formResponse',
      'updateFormFormat',
    ])
    expect(groups.f[0].data.data).to.deep.equal({ n: 1 })
    expect(groups.f[1].data.title).to.equal('New')
  })

  it('merges a reply onto the message it answers, as before', () => {
    const question = message('QuestionFormat', { options: ['Yes', 'No'] }, '01')
    const groups = group([
      question,
      message(
        'questionResponse',
        { inReplyTo: question.id, data: 'Yes' },
        '02',
        testUser
      ),
    ])

    expect(groups[question.id]).to.have.length(2)
    expect(groups[question.id][0].data).to.deep.equal({
      options: ['Yes', 'No'],
      inReplyTo: question.id,
      data: 'Yes',
    })
  })

  it('leaves a reply that names a part for the layout to apply', () => {
    const layout = message(
      'updateLayoutFormat',
      { updateId: 'L', arrangement: 'stack', parts: [] },
      '01'
    )
    const groups = group([
      layout,
      message(
        'questionResponse',
        { inReplyTo: 'L', partId: 'ask', data: 'Yes' },
        '02',
        testUser
      ),
    ])

    expect(groups.L).to.have.length(2)
    expect(groups.L[0]).to.equal(layout)
  })
})

describe('A message that is answered', () => {
  it('shows a question’s answer, with the question’s sender and time above and the answer’s below', () => {
    const question = message(
      'QuestionFormat',
      { title: 'Stop the pump?', options: ['Stop', 'Keep running'] },
      '01'
    )
    mountSpace([
      question,
      message(
        'questionResponse',
        { inReplyTo: question.id, data: 'Stop' },
        '12',
        testUser
      ),
    ])

    cy.get(card).should('have.length', 1)
    cy.get(card).find('.rustic-header').should('contain', botUser.name)
    cy.get(card).find('.rustic-header').should('contain', '4:01')
    cy.get(card)
      .find('.rustic-footer')
      .should('contain', `Submitted by ${testUser.name}`)
      .and('contain', '4:12')
    cy.get(card)
      .contains('.rustic-option', 'Keep running')
      .should('have.attr', 'aria-disabled', 'true')
  })

  it('shows a form’s answer when the chat is opened again', () => {
    const form = message(
      'FormFormat',
      {
        title: 'Address',
        schema: { type: 'object', properties: { city: { type: 'string' } } },
      },
      '01'
    )
    cy.mount(
      <MessageArchive
        getHistoricMessages={() =>
          Promise.resolve([
            form,
            message(
              'formResponse',
              { inReplyTo: form.id, data: { city: 'Vancouver' } },
              '12',
              testUser
            ),
          ])
        }
        supportedElements={supportedElements}
        getProfileComponent={(shown: Message) => (
          <span>{shown.sender.name}</span>
        )}
      />
    )

    cy.get(card).should('have.length', 1)
    cy.get(card).find('input').should('have.value', 'Vancouver')
    cy.get(card).find('.rustic-header').should('contain', botUser.name)
    cy.get(card)
      .find('.rustic-footer')
      .should('contain', `Submitted by ${testUser.name}`)
  })

  it('heads a message with its first sender and time while updates arrive', () => {
    mountSpace([
      message('updateTextFormat', { updateId: 't', text: 'one' }, '01'),
      message('updateTextFormat', { updateId: 't', text: ' two' }, '05'),
    ])

    cy.get(card).should('contain', 'one two')
    cy.get(card).find('.rustic-header').should('contain', '4:01')
    cy.get(card).find('.rustic-header').should('not.contain', '4:05')
    cy.get(card).find('.rustic-footer').should('not.exist')
  })

  it('keeps a layout’s updates around an answer, and keeps the layout’s sender above', () => {
    mountSpace([
      message(
        'updateLayoutFormat',
        {
          updateId: 'L',
          title: 'Pump 7',
          arrangement: 'stack',
          parts: [
            { id: 'log', format: 'TextFormat', data: { text: 'one' } },
            {
              id: 'ask',
              format: 'QuestionFormat',
              data: { title: 'Stop?', options: ['Stop', 'Keep running'] },
            },
          ],
        },
        '01'
      ),
      message(
        'updateLayoutFormat',
        {
          updateId: 'L',
          partId: 'log',
          updateType: 'append',
          data: { text: ' two' },
        },
        '02'
      ),
      message(
        'questionResponse',
        { inReplyTo: 'L', partId: 'ask', data: 'Stop' },
        '03',
        testUser
      ),
      message(
        'updateLayoutFormat',
        {
          updateId: 'L',
          partId: 'log',
          updateType: 'append',
          data: { text: ' three' },
        },
        '04'
      ),
    ])

    cy.get(card).should('have.length', 1)
    cy.get(card).should('contain', 'Pump 7')
    cy.get(card).should('contain', 'one two three')
    cy.get(card).find('.rustic-header').should('contain', botUser.name)
    cy.get(card).find('.rustic-header').should('contain', '4:01')
    cy.get(card)
      .find('.rustic-footer')
      .should('contain', `Submitted by ${testUser.name}`)
    cy.get(card)
      .contains('.rustic-option', 'Keep running')
      .should('have.attr', 'aria-disabled', 'true')
  })
})
