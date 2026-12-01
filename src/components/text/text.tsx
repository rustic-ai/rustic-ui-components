import './text.css'

import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import DOMPurify from 'dompurify'
import { useEffect, useState } from 'react'

import { applyTextUpdates } from '../helper'
import type { TextData } from '../types'

/**
 * The `Text` component renders text content in a simple and straightforward manner, without any additional features or capabilities.
 *
 * It is designed to handle streams of text data, allowing for dynamic updates to the displayed text content.
 * It supports real-time updates of text content through the `updatedData` attribute, enabling appending/replacing
 * of new text data to the existing content.
 *
 * Note: `dompurify` is not bundled, so please install the following package using npm:
 *
 * ```typescript
 * npm i dompurify
 * ``` */
const Text = (props: TextData) => {
  const [text, setText] = useState(DOMPurify.sanitize(props.text))
  const [errorMessage, setErrorMessage] = useState('')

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
    setText(
      DOMPurify.sanitize(
        applyTextUpdates(
          props.text,
          props.updatedData,
          props.updateType,
          getValidatedText
        )
      )
    )
  }, [props.text, props.updatedData, props.updateType])

  return (
    <>
      {props.title && <Typography variant="h6">{props.title}</Typography>}
      {props.description && <Typography>{props.description}</Typography>}
      <Typography variant="body1" className="rustic-text">
        {text}
      </Typography>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
    </>
  )
}

export default Text
