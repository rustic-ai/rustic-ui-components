import './markedMarkdown.css'

import Alert from '@mui/material/Alert'
import { useTheme } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useEffect, useState } from 'react'

import { applyTextUpdates, getLatestValue } from '../helper'
import type { TextData } from '../types'

/** The `MarkedMarkdown` component renders markdown-formatted text content into HTML.
 * It uses [Marked](https://marked.js.org/) markdown parsing library.
 * This component supports updates by appending/replacing the existing content through the `updatedData` attribute.
 */
const MarkedMarkdown = (props: TextData) => {
  const theme = useTheme()
  const [content, setContent] = useState(props.text)
  const [errorMessage, setErrorMessage] = useState('')

  const displayTitle = getLatestValue(props.updatedData, 'title', props.title)
  const displayDescription = getLatestValue(
    props.updatedData,
    'description',
    props.description
  )

  function getValidatedText(text: unknown): string {
    if (typeof text !== 'string') {
      setErrorMessage(
        'Some of the incoming text was not correctly formatted. Some data may be missing.'
      )
      return ' [MISSING TEXT]'
    }
    return text
  }

  useEffect(() => {
    setContent(
      applyTextUpdates(
        props.text,
        props.updatedData,
        props.updateType,
        getValidatedText
      )
    )
  }, [props.text, props.updatedData, props.updateType])

  function convertMarkdownToHtml(text: string): string {
    const textWithoutZeroWidthSpaces = text.replace(
      /^[\u200B-\u200F\uFEFF]/,
      ''
    )
    const parsedText = marked.parse(textWithoutZeroWidthSpaces, {
      async: false,
      breaks: true,
      gfm: true,
    })
    const sanitizedText = DOMPurify.sanitize(parsedText)

    return sanitizedText
  }

  function renderMarkdownToHtml(content: string) {
    return (
      <Typography
        component="div"
        className="rustic-markdown"
        dangerouslySetInnerHTML={{ __html: convertMarkdownToHtml(content) }}
        sx={{
          '& table, & th, & td': {
            border: `1px solid ${theme.palette.divider}`,
          },
        }}
      />
    )
  }

  return (
    <>
      {displayTitle && <Typography variant="h6">{displayTitle}</Typography>}
      {displayDescription && renderMarkdownToHtml(displayDescription)}
      {renderMarkdownToHtml(content)}
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
    </>
  )
}

export default MarkedMarkdown
