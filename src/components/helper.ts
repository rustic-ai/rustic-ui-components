/* eslint-disable no-magic-numbers */

import {
  type ChatCompletionRequest,
  type Content,
  type Message,
  type Sender,
  type TextFormat,
  UpdateType,
} from './types'

export function calculateTimeDiffInSeconds(isoDate: string): number {
  const currentDate = new Date()
  const convertedDate = new Date(isoDate)
  return Math.floor((currentDate.getTime() - convertedDate.getTime()) / 1000)
}

export function formatDateAndTime(isoDateTimeInUtc: string): string {
  const convertedDate = new Date(isoDateTimeInUtc)
  const userLocale = navigator.language
  const dateOptions: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
  }

  const timeOptions: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }

  const currentDate = new Date()
  const isDifferentYear =
    convertedDate.getFullYear() !== currentDate.getFullYear()

  const dateAndTimeConnector = isDifferentYear ? ' at ' : ', '

  if (isDifferentYear) {
    dateOptions.year = 'numeric'
  }

  const formattedDateTime =
    convertedDate.toLocaleDateString(userLocale, dateOptions) +
    dateAndTimeConnector +
    convertedDate.toLocaleTimeString(userLocale, timeOptions)
  return formattedDateTime
}

export const capitalizeFirstLetter = (str: string): string => {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

export enum TimeFormat {
  HOUR,
  MONTH_DATE,
}

export function formatTimestamp(
  timestampInMillis: number,
  format: TimeFormat
): string {
  const date = new Date(timestampInMillis)

  let options: Intl.DateTimeFormatOptions
  const userLocale = navigator.language

  if (format === TimeFormat.HOUR) {
    // example: 10:20 PM
    options = {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }
  } else {
    // example: Sep 25
    options = {
      month: 'short',
      day: 'numeric',
    }
  }

  return date.toLocaleString(userLocale, options)
}

export function calculateTimeDiffInDays(
  startTimestampInMillis: number,
  endTimestampInMillis: number
): number {
  const oneDay = 24 * 60 * 60 * 1000 // hours*minutes*seconds*milliseconds
  const startDate = new Date(startTimestampInMillis)
  const endDate = new Date(endTimestampInMillis)
  const differenceInDays = Math.round(
    Math.abs((endDate.getTime() - startDate.getTime()) / oneDay)
  )

  return differenceInDays
}

export function formatTimestampLabel(
  timestampInMillis: number,
  timeDiffInDays: number
) {
  if (timeDiffInDays <= 1) {
    return formatTimestamp(timestampInMillis, TimeFormat.HOUR)
  } else {
    return formatTimestamp(timestampInMillis, TimeFormat.MONTH_DATE)
  }
}

export function formatDurationTime(durationInSeconds: number): string {
  // A media element reports NaN (unknown) or Infinity (live stream) until it
  // knows its duration; show 0:00 instead of NaN:NaN.
  if (!Number.isFinite(durationInSeconds) || durationInSeconds < 0) {
    durationInSeconds = 0
  }
  const hours = Math.floor(durationInSeconds / 3600)
  const minutes = Math.floor((durationInSeconds % 3600) / 60)
  const seconds = Math.floor(durationInSeconds % 60)

  const formattedHours = hours > 0 ? `${hours}:` : ''
  // Prefix with 0 when less than 10 minutes and there's an hour part, or no hour but need to format as MM:SS
  const formattedMinutes =
    hours > 0 ? `${minutes.toString().padStart(2, '0')}` : `${minutes}`
  const formattedSeconds = seconds.toString().padStart(2, '0')

  // Conditionally include the hours in the final string
  return `${formattedHours}${formattedMinutes}:${formattedSeconds}`
}

export function getSizeStyles(
  maybeWidth: number | undefined,
  maybeHeight: number | undefined
): { width?: number; height?: number; className?: string } {
  let stylingAttributes = {}

  if (maybeWidth) {
    stylingAttributes = {
      width: maybeWidth,
    }
  }
  if (maybeHeight) {
    stylingAttributes = {
      ...stylingAttributes,
      height: maybeHeight,
    }
  }
  if (!maybeWidth && !maybeHeight) {
    stylingAttributes = {
      className: 'rustic-fit-container',
    }
  }

  return stylingAttributes
}

export function shortenString(str: string, maxLength: number) {
  if (str.length <= maxLength) {
    return str
  }
  return str.substring(0, maxLength - 3) + '...'
}

export function getDayFromUnixTime(unixTime: number): {
  shortName: string
  fullName: string
} {
  const daysOfWeek: { [short: string]: string } = {
    Sun: 'Sunday',
    Mon: 'Monday',
    Tues: 'Tuesday',
    Wed: 'Wednesday',
    Thurs: 'Thursday',
    Fri: 'Friday',
    Sat: 'Saturday',
  }

  const shortDays = ['Sun', 'Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat']

  const unixTimeInMilliseconds = unixTime * 1000
  const date = new Date(unixTimeInMilliseconds)

  const dayOfWeekShort = shortDays[date.getDay()]
  const dayOfWeekFull = daysOfWeek[dayOfWeekShort]

  return { shortName: dayOfWeekShort, fullName: dayOfWeekFull }
}

export function toChatRequest(
  sender: Sender,
  msg?: string,
  files?: { url: string; name?: string }[]
): ChatCompletionRequest {
  const name = sender.id
  const content: Content[] = []
  if (msg && msg?.trim().length) {
    content.push({
      type: 'text',
      text: msg,
    })
  }
  if (files && files.length > 0) {
    for (let i = 0; i < files?.length; i++) {
      content.push({
        type: 'file_url',
        file_url: {
          url: files[i].url,
          name: files[i].name,
        },
      })
    }
  }
  return {
    messages: [{ content: content, role: 'user', name: name }],
  }
}

/** True for a reply to a message, such as `formResponse` or `questionResponse`. */
export function isReplyMessage(message: Message): boolean {
  return message.format.includes('Response')
}

export function getCombinedMessages(
  messages: { [key: string]: Message[] },
  message: Message
) {
  let key

  if (message.format.startsWith('update')) {
    key = message.data.updateId
  } else if (isReplyMessage(message)) {
    key = message.data.inReplyTo
  } else {
    key = message.id
  }

  if (!key) {
    return messages
  }

  const newMessages = { ...messages }
  const existingMessages = newMessages[key] || []
  const originalMessage = existingMessages[0]

  if (
    message.format.startsWith('update') &&
    originalMessage &&
    originalMessage.sender.id !== message.sender.id
  ) {
    key = message.id
  }

  // Initialize the key in newMessages if it doesn't exist
  if (!newMessages[key]) {
    newMessages[key] = []
  }

  // A reply keeps the updates the group already holds. A reply that names a part of a layout is left for the
  // layout to apply. Any other reply is merged onto the original message.
  if (isReplyMessage(message) && originalMessage) {
    const answered = message.data.partId
      ? originalMessage
      : {
          ...originalMessage,
          data: { ...originalMessage.data, ...message.data },
        }
    newMessages[key] = [answered, ...existingMessages.slice(1), message]
  } else {
    newMessages[key] = [...newMessages[key], message]
  }

  return newMessages
}

export function getLatestValue<T, K extends keyof T>(
  updatedData: T[] | undefined,
  key: K,
  fallbackValue: T[K]
): T[K] {
  if (updatedData && updatedData.length > 0) {
    const latestUpdate = updatedData[updatedData.length - 1]
    return (latestUpdate[key] ?? fallbackValue) as T[K]
  }
  return fallbackValue
}

/** Applies `updatedData` to `text` following the `Updates` contract: `Replace` uses the last entry, `Append` appends every entry. */
export function applyTextUpdates(
  text: string,
  updatedData: TextFormat[] | undefined,
  updateType: UpdateType | undefined,
  getValidatedText: (text: unknown) => string
): string {
  if (!updatedData || updatedData.length === 0) {
    return text
  }
  if (updateType === UpdateType.Replace) {
    return getValidatedText(updatedData.at(-1)?.text)
  }
  return text + updatedData.map((data) => getValidatedText(data.text)).join('')
}
