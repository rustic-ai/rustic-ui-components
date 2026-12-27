/* eslint-disable no-magic-numbers */
import type { Meta } from '@storybook/react-webpack5'
import type React from 'react'

import CodeSnippet from '../codeSnippet/codeSnippet'
import { UniformsForm } from '../dynamicForm'
import MarkedMarkdown from '../markdown/markedMarkdown'
import Question from '../question/question'
import { optionalWsDescription, senderDescription } from '../sharedDescription'
import Table from '../table/table'
import Text from '../text/text'
import type { Message, MessageData } from '../types'
import MermaidViz from '../visualization/mermaidViz/mermaidViz'
import VegaLiteViz from '../visualization/vegaLiteViz/vegaLiteViz'
import Layout from './layout'

const meta: Meta<React.ComponentProps<typeof Layout>> = {
  title: 'Rustic UI/Layout/Layout',
  component: Layout,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
  },
}

meta.argTypes = {
  ws: optionalWsDescription,
  sender: senderDescription,
  messages: {
    description:
      'The layout’s messages in the order they arrived. The first is a complete layout: `updateId`, `arrangement` (`stack`, `columns`, `tabs` or `sections`), optional `title`, `description` and `widths`, and `parts`. Each part has an `id`, a `format`, the `data` that format takes, and for tabs and sections a `label` (sections also take `open`). A part whose format is `LayoutFormat` holds another layout in its `data`. Later messages are part updates (`updateId`, `partId`, `updateType`, `data`), replacement layouts, in which a part given by `id` alone is kept as it is, and replies (`inReplyTo`, `partId`, `data`).',
    table: {
      type: { summary: 'Message[]' },
    },
  },
}

export default meta

const supportedElements = {
  TextFormat: Text,
  MarkdownFormat: MarkedMarkdown,
  TableFormat: Table,
  VegaLiteFormat: VegaLiteViz,
  MermaidFormat: MermaidViz,
  CodeFormat: CodeSnippet,
  FormFormat: UniformsForm,
  QuestionFormat: Question,
  LayoutFormat: Layout,
}

const agent = { name: 'Agent', id: 'agent' }
const user = { name: 'Some User', id: 'gahjqj19' }

let count = 0
function message(format: string, data: MessageData, sender = agent): Message {
  count += 1
  return {
    id: `message-${count}`,
    timestamp: '2024-01-02T00:00:00.000Z',
    conversationId: '1',
    sender,
    format,
    data,
  }
}

function layout(data: MessageData) {
  return message('updateLayoutFormat', { updateId: 'layout-1', ...data })
}

const ws = {
  send: (msg: Message) => {
    alert('Message sent: ' + JSON.stringify(msg))
  },
  close: () => {},
  reconnect: () => {},
}

const common = { supportedElements, sender: user, conversationId: '1', ws }

const readings = [
  { minute: 1, bar: 3.2 },
  { minute: 2, bar: 3.4 },
  { minute: 3, bar: 3.9 },
  { minute: 4, bar: 4.1 },
]

const pressure = {
  id: 'pressure',
  format: 'VegaLiteFormat',
  data: {
    title: 'Pressure, bar',
    spec: {
      width: 'container',
      mark: 'line',
      data: { values: readings },
      encoding: {
        x: { field: 'minute', type: 'quantitative' },
        y: { field: 'bar', type: 'quantitative' },
      },
    },
  },
}

const alarms = {
  id: 'alarms',
  format: 'TableFormat',
  data: {
    title: 'Alarms',
    data: [{ time: '10:09:59', alarm: 'Pressure above 4 bar' }],
  },
}

const stop = {
  id: 'stop-1',
  format: 'QuestionFormat',
  data: {
    title: 'Stop pump 7?',
    options: ['Stop the pump', 'Keep it running'],
  },
}

export const Stack = {
  args: {
    ...common,
    messages: [
      layout({
        title: 'Pump 7',
        description: 'Pressure went above 4 bar.',
        arrangement: 'stack',
        parts: [pressure, alarms, stop],
      }),
    ],
  },
}

export const Columns = {
  args: {
    ...common,
    messages: [
      layout({
        title: 'Pump 7',
        arrangement: 'columns',
        widths: [2, 1],
        parts: [pressure, alarms],
      }),
    ],
  },
}

export const TabsWithNestedColumns = {
  args: {
    ...common,
    messages: [
      layout({
        title: 'Pump 7',
        arrangement: 'tabs',
        parts: [
          {
            id: 'signals',
            label: 'Signals',
            format: 'LayoutFormat',
            data: {
              arrangement: 'columns',
              widths: [2, 1],
              parts: [pressure, alarms],
            },
          },
          { ...stop, label: 'Decision' },
        ],
      }),
    ],
  },
}

export const Sections = {
  args: {
    ...common,
    messages: [
      layout({
        title: 'Pump 7',
        arrangement: 'sections',
        parts: [
          { ...alarms, label: 'Alarms', open: true },
          { ...pressure, label: 'Pressure' },
          {
            id: 'flow',
            label: 'How the alarm was raised',
            format: 'MermaidFormat',
            data: { diagram: 'graph LR; Sensor-->Monitor; Monitor-->Alarm' },
          },
        ],
      }),
    ],
  },
}

export const UpdatedAndAnswered = {
  args: {
    ...common,
    messages: [
      layout({
        title: 'Pump 7',
        arrangement: 'columns',
        widths: [2, 1],
        parts: [pressure, alarms],
      }),
      message('updateLayoutFormat', {
        updateId: 'layout-1',
        partId: 'alarms',
        updateType: 'append',
        data: { data: [{ time: '10:10:30', alarm: 'Pressure above 4 bar' }] },
      }),
      layout({
        updateType: 'replace',
        title: 'Pump 7 · pressure above 4 bar',
        arrangement: 'stack',
        parts: [
          {
            id: 'charts',
            format: 'LayoutFormat',
            data: {
              arrangement: 'columns',
              widths: [2, 1],
              parts: [{ id: 'pressure' }, { id: 'alarms' }],
            },
          },
          stop,
        ],
      }),
      message(
        'questionResponse',
        { inReplyTo: 'layout-1', partId: 'stop-1', data: 'Stop the pump' },
        user
      ),
    ],
  },
  parameters: {
    docs: {
      description: {
        story:
          'A layout, a part update, a replacement layout that keeps both parts and adds a question, and the answer to that question.',
      },
    },
  },
}
