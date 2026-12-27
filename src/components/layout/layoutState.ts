import { resolveDataUpdates } from '../elementRenderer/elementRenderer'
import { isReplyMessage } from '../helper'
import {
  type LayoutArrangement,
  type Message,
  type MessageData,
  UpdateType,
} from '../types'

export const NESTED_LAYOUT_FORMAT = 'LayoutFormat'

/** How many levels down a nested layout is shown. */
export const MAX_LAYOUT_DEPTH = 2

/**
 * Formats whose component applies `updateType` and `updatedData` itself, with the field each one reads from an
 * update. A replace can carry other fields too, such as a new title.
 */
const UPDATED_FIELD: { [format: string]: string } = {
  TextFormat: 'text',
  MarkdownFormat: 'text',
  TableFormat: 'data',
  VegaLiteFormat: 'spec',
}
const READS_UPDATES = new Set(Object.keys(UPDATED_FIELD))

/** Formats that take an answer. Their id is their identity, so they are not updated. */
const TAKES_ANSWER = new Set(['FormFormat', 'QuestionFormat'])

/** One part as it should be shown now. */
export interface ResolvedPart {
  id: string
  format: string
  label?: string
  open?: boolean
  /** Set for a nested layout, in place of `data`. */
  layout?: ResolvedLayout
  /** What the part's component takes, with the latest answer merged in. */
  data?: MessageData
  updateType?: UpdateType
  updatedData?: MessageData[]
  /** How many times the part's data was replaced, for a format whose component doesn't read updates. Such a component may read its data only when it is first drawn, so the layout draws it again when this changes. */
  revision?: number
}

export interface ResolvedLayout {
  title?: string
  description?: string
  arrangement: LayoutArrangement
  widths?: number[]
  parts: ResolvedPart[]
}

export interface LayoutView {
  /** The layout's ID. Its parts reply to it. */
  updateId: string
  layout: ResolvedLayout
}

// The layout's structure while messages are applied. A leaf's data lives in `PartState`.
interface Node {
  id: string
  format: string
  label?: string
  open?: boolean
  body?: Body
}

interface Body {
  title?: string
  description?: string
  arrangement: LayoutArrangement
  widths?: number[]
  parts: Node[]
}

interface PartState {
  format: string
  base: MessageData
  /** The update messages' data, as they arrived. */
  sources: MessageData[]
}

interface CachedPart {
  base: MessageData
  count: number
  last?: MessageData
  answer?: MessageData
  label?: string
  open?: boolean
  part: ResolvedPart
}

/** Keeps a part's object the same between calls while nothing about it changed, so its component isn't drawn again. */
export type LayoutCache = Map<string, CachedPart>

function withInside(node: Node): Node[] {
  return node.body ? [node, ...flatten(node.body)] : [node]
}

function flatten(body: Body): Node[] {
  return body.parts.flatMap(withInside)
}

/**
 * Works out what a layout shows from the messages of its group, in the order they arrived.
 *
 * - A complete layout sets the structure. A part given by its id alone keeps the part that has that id now.
 * - An update that names a part is added to that part's own list, so a replace for one part leaves the others alone.
 * - A reply that names a part is that part's answer.
 *
 * Returns `undefined` until a complete layout has arrived.
 */
export function resolveLayout(
  messages: Message[],
  cache: LayoutCache = new Map()
): LayoutView | undefined {
  let structure: Body | undefined
  let updateId = ''
  let state = new Map<string, PartState>()
  let early: MessageData[] = []
  const answers = new Map<string, MessageData>()

  function setLayout(data: MessageData) {
    const oldNodes = new Map(
      structure ? flatten(structure).map((node) => [node.id, node]) : []
    )
    const newState = new Map<string, PartState>()
    const seen = new Set<string>()

    function keep(node: Node) {
      const kept = state.get(node.id)
      if (kept) {
        newState.set(node.id, kept)
      }
      node.body?.parts.forEach(keep)
    }

    function resolveBody(body: MessageData, depth: number): Body {
      const parts: Node[] = []
      const given = Array.isArray(body.parts) ? body.parts : []
      for (const part of given) {
        if (!part || typeof part.id !== 'string' || seen.has(part.id)) {
          continue
        }
        const shown = {
          ...(part.label !== undefined && { label: part.label }),
          ...(part.open !== undefined && { open: part.open }),
        }
        if (part.format === undefined) {
          // A kept part. One that isn't in the layout now is left out.
          const old = oldNodes.get(part.id)
          if (!old || withInside(old).some((n) => seen.has(n.id))) {
            continue
          }
          const node = { ...old, ...shown }
          withInside(node).forEach((n) => seen.add(n.id))
          keep(node)
          parts.push(node)
        } else if (
          part.format === NESTED_LAYOUT_FORMAT &&
          depth < MAX_LAYOUT_DEPTH
        ) {
          seen.add(part.id)
          parts.push({
            id: part.id,
            format: part.format,
            ...shown,
            body: resolveBody(part.data ?? {}, depth + 1),
          })
        } else {
          seen.add(part.id)
          newState.set(part.id, {
            format: part.format,
            base: part.data ?? {},
            sources: [],
          })
          parts.push({ id: part.id, format: part.format, ...shown })
        }
      }
      return {
        title: body.title,
        description: body.description,
        arrangement: body.arrangement,
        widths: body.widths,
        parts,
      }
    }

    structure = resolveBody(data, 0)
    state = newState
  }

  function addPartUpdate(data: MessageData) {
    const part = state.get(data.partId)
    if (!part || TAKES_ANSWER.has(part.format)) {
      return
    }
    if (
      data.updateType !== UpdateType.Replace &&
      !READS_UPDATES.has(part.format)
    ) {
      return
    }
    part.sources.push(data)
  }

  for (const message of messages) {
    const data = message.data
    if (isReplyMessage(message)) {
      if (data.partId) {
        answers.set(data.partId, data)
      }
    } else if (data.partId) {
      if (structure) {
        addPartUpdate(data)
      } else {
        early.push(data)
      }
    } else if (
      data.updateType !== UpdateType.Append &&
      Array.isArray(data.parts)
    ) {
      updateId = data.updateId
      setLayout(data)
      early.forEach(addPartUpdate)
      early = []
    }
  }

  if (!structure) {
    return undefined
  }

  const used = new Set<string>()

  function showLeaf(node: Node): ResolvedPart {
    const part = state.get(node.id) as PartState
    const answer = answers.get(node.id)
    const last = part.sources[part.sources.length - 1]
    const cached = cache.get(node.id)
    if (
      cached &&
      cached.part.format === node.format &&
      cached.base === part.base &&
      cached.count === part.sources.length &&
      cached.last === last &&
      cached.answer === answer &&
      cached.label === node.label &&
      cached.open === node.open
    ) {
      return cached.part
    }

    const resolved = resolveDataUpdates(
      part.base,
      part.sources.map((source) => ({
        ...source.data,
        updateType: source.updateType,
      }))
    )
    let data = resolved.baseData
    let updates: Pick<ResolvedPart, 'updateType' | 'updatedData' | 'revision'> =
      {}
    if (READS_UPDATES.has(node.format)) {
      if (resolved.updatedData) {
        updates = {
          updateType: resolved.updateType,
          updatedData: resolved.updatedData,
        }
        if (resolved.updateType === UpdateType.Replace) {
          // The component takes its content from the replace. The rest of the new data is given as its data, as
          // it is once an append follows the replace.
          const rest = { ...resolved.updatedData[0] }
          delete rest.updateType
          delete rest[UPDATED_FIELD[node.format]]
          data = { ...data, ...rest }
        }
      }
    } else if (resolved.updatedData) {
      // Only replaces reach here. The component doesn't read updates, so the new data is given as its data.
      const replacement = { ...resolved.updatedData[0] }
      delete replacement.updateType
      data = { ...data, ...replacement }
      updates = { revision: part.sources.length }
    }
    if (answer) {
      data = { ...data, data: answer.data }
    }

    const shown: ResolvedPart = {
      id: node.id,
      format: node.format,
      label: node.label,
      open: node.open,
      data,
      ...updates,
    }
    cache.set(node.id, {
      base: part.base,
      count: part.sources.length,
      last,
      answer,
      label: node.label,
      open: node.open,
      part: shown,
    })
    return shown
  }

  function show(body: Body): ResolvedLayout {
    return {
      title: body.title,
      description: body.description,
      arrangement: body.arrangement,
      widths: body.widths,
      parts: body.parts.map((node) => {
        used.add(node.id)
        return node.body
          ? {
              id: node.id,
              format: node.format,
              label: node.label,
              open: node.open,
              layout: show(node.body),
            }
          : showLeaf(node)
      }),
    }
  }

  const layout = show(structure)
  for (const id of cache.keys()) {
    if (!used.has(id)) {
      cache.delete(id)
    }
  }
  return { updateId, layout }
}
