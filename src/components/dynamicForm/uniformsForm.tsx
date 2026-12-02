import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Ajv, { type JSONSchemaType } from 'ajv'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'uniforms'
import { JSONSchemaBridge } from 'uniforms-bridge-json-schema'
import { v4 as getUUID } from 'uuid'

import { AutoForm, SubmitField } from '../../vendor/uniforms-mui'
import MarkedMarkdown from '../markdown/markedMarkdown'
import type { DynamicFormProps, Message } from '../types'

/**
 * The `UniformsForm` component provides a user interface for rendering a dynamic form using [uniforms](https://uniforms.tools/) and sending the response as a message on the websocket.
 * It is designed to facilitate interactive decision-making and response submission within a conversation or messaging context.
 *
 * Note: `uuid`, `uniforms` and `ajv` are not bundled, so please install the following package using npm:
 *
 * ```typescript
 * npm i uniforms uniforms-bridge-json-schema ajv uuid
 * ```
 */
export default function UniformsForm(props: DynamicFormProps) {
  const [data, setData] = useState(props.data)

  useEffect(() => {
    if (props.data) {
      setData(props.data)
    }
  }, [props.data])

  const { bridge, isComplete } = useMemo(() => {
    const ajv = new Ajv({
      allErrors: true,
      useDefaults: true,
      keywords: ['uniforms'],
    })
    const validator = ajv.compile(props.schema as JSONSchemaType<unknown>)

    function schemaValidator(model: Record<string, unknown>) {
      validator(model)
      return validator.errors?.length ? { details: validator.errors } : null
    }

    return {
      bridge: new JSONSchemaBridge({
        schema: props.schema,
        validator: schemaValidator,
      }),
      // Validates a copy, since `useDefaults` fills in the model it checks.
      isComplete: (model: Record<string, unknown>) =>
        validator(structuredClone(model)),
    }
  }, [props.schema])

  // Keeps Submit disabled until every required field is filled in and valid.
  const SubmitWhenComplete = useMemo(
    () =>
      function SubmitWhenComplete() {
        const { model, state } = useForm<Record<string, unknown>>()
        return <SubmitField disabled={state.disabled || !isComplete(model)} />
      },
    [isComplete]
  )

  function handleSubmit(model: any) {
    const currentTime = new Date().toISOString()

    const formattedMessage: Message = {
      id: getUUID(),
      timestamp: currentTime,
      sender: props.sender,
      conversationId: props.conversationId,
      format: 'formResponse',
      data: { data: model, inReplyTo: props.messageId },
    }
    setData(model)
    props.ws?.send(formattedMessage)
  }

  return (
    <Box className="rustic-form">
      {props.title && <Typography variant="h6">{props.title}</Typography>}
      {props.description && <MarkedMarkdown text={props.description} />}
      <AutoForm
        schema={bridge}
        onSubmit={(model) => handleSubmit(model)}
        model={data}
        disabled={!!data || !props.ws}
        submitField={SubmitWhenComplete}
      />
    </Box>
  )
}
