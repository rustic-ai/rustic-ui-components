import './layout.css'

import Accordion from '@mui/material/Accordion'
import AccordionDetails from '@mui/material/AccordionDetails'
import AccordionSummary from '@mui/material/AccordionSummary'
import Box from '@mui/material/Box'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import Typography from '@mui/material/Typography'
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

import Icon from '../icon/icon'
import type {
  ComponentMap,
  LayoutProps,
  Message,
  Sender,
  WebSocketClient,
} from '../types'
import {
  type LayoutCache,
  NESTED_LAYOUT_FORMAT,
  type ResolvedLayout,
  type ResolvedPart,
  resolveLayout,
} from './layoutState'

interface PartContext {
  /** The element a part is drawn into. The layout puts it wherever the part sits now. */
  getHost: (part: ResolvedPart) => HTMLElement
}

interface PartSharedProps {
  /** The layout's ID. Parts reply to it in place of a message ID. */
  updateId: string
  supportedElements: ComponentMap
  sender?: Sender
  conversationId?: string
  getPartWs: (partId: string) => WebSocketClient | undefined
}

interface PartViewProps extends PartSharedProps {
  part: ResolvedPart
}

const PartView = React.memo(function PartView(props: PartViewProps) {
  const { part } = props
  const Element = props.supportedElements[part.format]
  // A layout nested deeper than the limit reaches here, and is not shown.
  if (!Element || !part.data || part.format === NESTED_LAYOUT_FORMAT) {
    return (
      <Typography variant="body2">
        Unsupported element format: {part.format}
      </Typography>
    )
  }
  return (
    <Element
      key={part.revision ?? 0}
      sender={props.sender}
      ws={props.getPartWs(part.id)}
      messageId={props.updateId}
      conversationId={props.conversationId}
      {...part.data}
      {...(part.updatedData && {
        updateType: part.updateType,
        updatedData: part.updatedData,
      })}
    />
  )
})

interface BodyViewProps extends PartContext {
  layout: ResolvedLayout
}

function renderPart(part: ResolvedPart, context: PartContext) {
  if (part.layout) {
    return (
      <Box className="rustic-layout-nested" data-cy={`layout-part-${part.id}`}>
        {part.layout.title && (
          <Typography variant="h6" className="rustic-layout-title">
            {part.layout.title}
          </Typography>
        )}
        {part.layout.description && (
          <Typography variant="body2">{part.layout.description}</Typography>
        )}
        <BodyView {...context} layout={part.layout} />
      </Box>
    )
  }
  return <Slot host={context.getHost(part)} partId={part.id} />
}

/** The place of one part in the layout. The part's own element is moved into it, so the part's component stays mounted when a replacement moves it. */
function Slot(props: { host: HTMLElement; partId: string }) {
  const place = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = place.current
    element?.appendChild(props.host)
    return () => {
      if (element && props.host.parentNode === element) {
        element.removeChild(props.host)
      }
    }
  }, [props.host])
  return (
    <div
      ref={place}
      className="rustic-layout-part"
      data-cy={`layout-part-${props.partId}`}
    />
  )
}

function partKey(part: ResolvedPart) {
  return `${part.id}:${part.format}`
}

function leaves(layout: ResolvedLayout): ResolvedPart[] {
  return layout.parts.flatMap((part) =>
    part.layout ? leaves(part.layout) : [part]
  )
}

function TabsView(props: BodyViewProps) {
  const { layout, ...context } = props
  const [selectedId, setSelectedId] = useState(layout.parts[0]?.id)
  const baseId = React.useId()
  const selected =
    layout.parts.find((part) => part.id === selectedId) ?? layout.parts[0]

  return (
    <Box className="rustic-layout-tabs" data-cy="layout-tabs">
      <Tabs
        value={selected?.id ?? false}
        onChange={(_event, id: string) => setSelectedId(id)}
        variant="scrollable"
        scrollButtons="auto"
      >
        {layout.parts.map((part) => (
          <Tab
            key={part.id}
            value={part.id}
            label={part.label ?? part.id}
            id={`${baseId}-tab-${part.id}`}
            aria-controls={`${baseId}-panel-${part.id}`}
          />
        ))}
      </Tabs>
      {layout.parts.map((part) => (
        // Every panel stays mounted, so a part keeps what was typed and keeps taking updates while hidden.
        <Box
          key={partKey(part)}
          role="tabpanel"
          id={`${baseId}-panel-${part.id}`}
          aria-labelledby={`${baseId}-tab-${part.id}`}
          hidden={part.id !== selected?.id}
          className="rustic-layout-tab-panel"
        >
          {renderPart(part, context)}
        </Box>
      ))}
    </Box>
  )
}

function SectionsView(props: BodyViewProps) {
  const { layout, ...context } = props
  // What the person chose, remembered against the app's value at the time. A new value from the app wins.
  const [chosen, setChosen] = useState<{
    [id: string]: { from: boolean; value: boolean }
  }>({})

  return (
    <Box className="rustic-layout-sections" data-cy="layout-sections">
      {layout.parts.map((part) => {
        const fromApp = !!part.open
        const choice = chosen[part.id]
        const expanded = choice?.from === fromApp ? choice.value : fromApp
        return (
          <Accordion
            key={partKey(part)}
            expanded={expanded}
            onChange={(_event, value) =>
              setChosen((previous) => ({
                ...previous,
                [part.id]: { from: fromApp, value },
              }))
            }
            disableGutters
            variant="outlined"
            className="rustic-layout-section"
            slotProps={{ heading: { component: 'div' } }}
          >
            <AccordionSummary expandIcon={<Icon name="expand_more" />}>
              <Typography variant="subtitle2">
                {part.label ?? part.id}
              </Typography>
            </AccordionSummary>
            <AccordionDetails>{renderPart(part, context)}</AccordionDetails>
          </Accordion>
        )
      })}
    </Box>
  )
}

function BodyView(props: BodyViewProps) {
  const { layout, ...context } = props
  if (layout.arrangement === 'tabs') {
    return <TabsView {...props} />
  }
  if (layout.arrangement === 'sections') {
    return <SectionsView {...props} />
  }
  if (layout.arrangement === 'columns') {
    const columns = layout.parts
      .map((_part, index) => `minmax(0, ${layout.widths?.[index] || 1}fr)`)
      .join(' ')
    return (
      <Box className="rustic-layout-columns-container">
        <Box
          className="rustic-layout-columns"
          data-cy="layout-columns"
          style={{ '--rustic-layout-columns': columns } as React.CSSProperties}
        >
          {layout.parts.map((part) => (
            <React.Fragment key={partKey(part)}>
              {renderPart(part, context)}
            </React.Fragment>
          ))}
        </Box>
      </Box>
    )
  }
  return (
    <Box className="rustic-layout-stack" data-cy="layout-stack">
      {layout.parts.map((part) => (
        <React.Fragment key={partKey(part)}>
          {renderPart(part, context)}
        </React.Fragment>
      ))}
    </Box>
  )
}

/**
 * The `Layout` component arranges other components in one message, as a stack, columns, tabs or collapsible sections.
 * Each part is shown by the component its format has in `supportedElements`, and a part can be another layout.
 *
 * A layout is sent as `updateLayoutFormat` from its first message, with an `updateId` the app chooses. After that:
 * - a message with the same `updateId` and a `partId` updates that part alone
 * - a complete layout with the same `updateId` replaces the one shown, and keeps any part it names by `id` alone
 * - a form or a question inside the layout replies with the layout's `updateId` as `inReplyTo` and its own `partId`
 *
 * On a narrow card, columns become a stack. Tabs and sections keep their state in the browser.
 */
export default function Layout(props: LayoutProps) {
  const cache = useRef<LayoutCache>(new Map())
  const view = useMemo(
    () => resolveLayout(props.messages, cache.current),
    [props.messages]
  )

  // Each part gets its own connection, which adds the part's id to what the part sends.
  const partConnections = useRef(new Map<string, WebSocketClient>())
  const ws = props.ws
  const getPartWs = useMemo(() => {
    partConnections.current = new Map()
    return (partId: string) => {
      if (!ws) {
        return undefined
      }
      let connection = partConnections.current.get(partId)
      if (!connection) {
        connection = {
          send: (message: Message) =>
            ws.send({ ...message, data: { ...message.data, partId } }),
          close: () => ws.close(),
          reconnect: () => ws.reconnect(),
        }
        partConnections.current.set(partId, connection)
      }
      return connection
    }
  }, [ws])

  // When a replacement removes the element that had focus, focus moves to the top of the layout.
  const root = useRef<HTMLDivElement>(null)
  const hadFocus = useRef(false)
  useEffect(() => {
    const active = document.activeElement
    if (hadFocus.current && (!active || active === document.body)) {
      root.current?.focus()
    }
  }, [view])
  function trackFocus() {
    hadFocus.current = !!root.current?.contains(document.activeElement)
  }

  // Each part is drawn into an element of its own, kept for as long as the part's id and format are unchanged.
  const hosts = useRef(new Map<string, HTMLElement>())
  const getHost = useCallback((part: ResolvedPart) => {
    const key = partKey(part)
    let host = hosts.current.get(key)
    if (!host) {
      host = document.createElement('div')
      host.className = 'rustic-layout-part-content'
      hosts.current.set(key, host)
    }
    return host
  }, [])
  const shownParts = view ? leaves(view.layout) : []
  useEffect(() => {
    const shown = new Set(shownParts.map(partKey))
    for (const key of hosts.current.keys()) {
      if (!shown.has(key)) {
        hosts.current.delete(key)
      }
    }
  })

  if (!view) {
    return null
  }

  return (
    <Box
      className="rustic-layout"
      data-cy="layout"
      ref={root}
      tabIndex={-1}
      onFocus={trackFocus}
      onBlur={(event) => {
        // A removed element blurs with nothing taking focus: keep the mark so the effect above can act.
        if (event.relatedTarget) {
          trackFocus()
        }
      }}
    >
      {view.layout.title && (
        <Typography variant="h5" className="rustic-layout-title">
          {view.layout.title}
        </Typography>
      )}
      {view.layout.description && (
        <Typography variant="body2">{view.layout.description}</Typography>
      )}
      <BodyView layout={view.layout} getHost={getHost} />
      {shownParts.map((part) =>
        createPortal(
          <PartView
            part={part}
            updateId={view.updateId}
            supportedElements={props.supportedElements}
            sender={props.sender}
            conversationId={props.conversationId}
            getPartWs={getPartWs}
          />,
          getHost(part),
          partKey(part)
        )
      )}
    </Box>
  )
}
