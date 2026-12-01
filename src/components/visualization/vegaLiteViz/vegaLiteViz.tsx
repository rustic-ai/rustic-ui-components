import './vegaLiteViz.css'

import type { Theme } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import Box from '@mui/system/Box'
import Stack from '@mui/system/Stack'
import useTheme from '@mui/system/useTheme'
import axios from 'axios'
import { useEffect, useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as vega from 'vega'
import { default as VegaEmbed, type EmbedOptions } from 'vega-embed'

import { getLatestValue } from '../../helper'
import MarkedMarkdown from '../../markdown/markedMarkdown'
import PopoverMenu, { type PopoverMenuItem } from '../../menu/popoverMenu'
import { UpdateType } from '../../types'
import type { VegaLiteProps } from './vegaLiteViz.types'

const defaultSourceName = 'source_0'

type ImageFormat = 'svg' | 'png'

/** The `VegaLiteViz` component is a versatile tool for visualizing data using the Vega-Lite grammar.
 * With support for various graphic types, it empowers users to create engaging and informative data visualizations effortlessly.
 *
 * Note: `vega-embed` is not bundled, so please install the following package using npm:
 *
 * ```typescript
 * npm i vega-embed
 * ```
 */
function VegaLiteViz({
  theme = {
    dark: 'dark' as const,
  },
  refreshIntervalInMs = 0,
  ...props
}: VegaLiteProps) {
  const chartRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<vega.View | null>(null)
  const embedOptionsRef = useRef<EmbedOptions>({})
  const [hasError, setHasError] = useState<boolean>(false)

  const rusticTheme: Theme = useTheme()
  const isDarkTheme = rusticTheme.palette.mode === 'dark'
  const defaultFont = rusticTheme.typography.fontFamily

  const displayTitle = getLatestValue(props.updatedData, 'title', props.title)
  const displayDescription = getLatestValue(
    props.updatedData,
    'description',
    props.description
  )
  const alt = getLatestValue(props.updatedData, 'alt', props.alt)
  const customHttpLoader = (
    url: string,
    options: RequestInit
  ): Promise<string> => {
    const axiosOptions = {
      method: (options?.method as string) || 'GET',
      headers: (options?.headers as Record<string, string>) ?? {},
      responseType: 'text' as const,
      data: options?.body,
    }

    let updateRequestHeaders

    if (props.getAuthHeaders) {
      updateRequestHeaders = props.getAuthHeaders().then((authData) => {
        axiosOptions.headers = {
          ...axiosOptions.headers,
          ...authData.headers,
        }
        return axiosOptions
      })
    } else {
      updateRequestHeaders = Promise.resolve(axiosOptions)
    }

    return updateRequestHeaders
      .then((finalOptions) => {
        return axios(url, finalOptions)
      })
      .then((response) => {
        return response.data
      })
  }

  function createLoader(): vega.Loader {
    const loader = vega.loader()

    if (props.getAuthHeaders) {
      loader.http = customHttpLoader
    }

    return loader
  }

  function extractDataFromUpdates(updateData: VegaLiteProps['updatedData']) {
    let allData: Record<string, unknown>[] = []
    let isOldDataRemoved = false
    if (updateData) {
      if (props.updateType === UpdateType.Replace) {
        const lastUpdate = updateData.at(-1)
        if (
          lastUpdate &&
          lastUpdate.spec?.data &&
          'values' in lastUpdate.spec.data
        ) {
          const values = lastUpdate.spec.data.values
          if (Array.isArray(values)) {
            isOldDataRemoved = true
            allData = [...values]
          }
        }
      } else {
        updateData.forEach((format) => {
          if (format.spec?.data && 'values' in format.spec.data) {
            const values = format.spec.data.values
            if (Array.isArray(values)) {
              allData.push(...values)
            }
          }
        })
      }
    }
    return vega
      .changeset()
      .remove(() => isOldDataRemoved)
      .insert(allData)
  }

  const tooltipStyle = {
    backgroundColor: rusticTheme.palette.primary.main,
    color: rusticTheme.palette.background.paper,
    borderRadius: rusticTheme.shape.borderRadius + 'px',
    padding: '4px 8px',
    fontSize: rusticTheme.typography.caption.fontSize,
    fontFamily: defaultFont,
    fontWeight: rusticTheme.typography.caption.fontWeight,
  }

  const tooltipOptions = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    formatTooltip: (value: any, sanitize: (value: any) => string) =>
      renderToStaticMarkup(
        <div
          role="tooltip"
          className="rustic-vega-lite-tooltip-content"
          style={tooltipStyle}
        >
          {Object.entries(value).map(([key, val]) => (
            <div key={key}>
              <strong>{sanitize(key)}:</strong> {sanitize(val)}
            </div>
          ))}
        </div>
      ),
    disableDefaultStyle: true,
    //need this id to hide and show tooltip
    id: 'rustic-vega-lite-tooltip',
  }

  // Images are generated on click so the download reflects the data currently shown,
  // including streamed updates and auto-refreshed data.
  async function downloadImage(format: ImageFormat) {
    const view = viewRef.current
    if (!view) {
      return
    }
    const { downloadFileName, scaleFactor } = embedOptionsRef.current
    const formatScaleFactor =
      typeof scaleFactor === 'object' ? scaleFactor[format] : scaleFactor
    try {
      const url = await view.toImageURL(format, formatScaleFactor)
      const link = document.createElement('a')
      link.href = url
      link.download = `${downloadFileName || 'visualization'}.${format}`
      link.click()
      if (url.startsWith('blob:')) {
        // SVG exports are object URLs, release them once the download has started.
        setTimeout(() => URL.revokeObjectURL(url))
      }
    } catch (error) {
      console.error(`Failed to export the chart as ${format}:`, error)
    }
  }

  const menuItems: PopoverMenuItem[] = [
    {
      label: 'Save as SVG',
      onClick: () => downloadImage('svg'),
    },
    {
      label: 'Save as PNG',
      onClick: () => downloadImage('png'),
    },
  ]

  function renderChart() {
    if (chartRef.current && props.spec) {
      const options = {
        config: { font: defaultFont },
        ...props.options,
        theme: isDarkTheme ? theme.dark : theme.light,
        tooltip: tooltipOptions,
        actions: false,
        loader: createLoader(),
      }

      if (!props.options?.config?.font) {
        options.config.font = defaultFont
      }
      const specToRender = {
        ...props.spec,
        name: defaultSourceName,
      }
      delete specToRender.title
      VegaEmbed(chartRef.current, specToRender, options)
        .then((result) => {
          embedOptionsRef.current = result.embedOptions
          viewRef.current = result.view
          setHasError(false)

          // Set up auto-refresh for URL data sources
          if (refreshIntervalInMs > 0) {
            setupAutoRefresh()
          }
        })
        .catch(() => {
          setHasError(true)
        })
    }
  }

  useEffect(() => {
    if (!chartRef.current) {
      return
    }

    let resizeObserver: ResizeObserver | null = null

    // Check if container is visible
    const rect = chartRef.current.getBoundingClientRect()
    const isVisible = rect.width > 0

    if (isVisible) {
      // Container is already visible, render immediately
      requestAnimationFrame(() => {
        renderChart()
      })
    } else {
      // Container not visible yet, use ResizeObserver to detect when it becomes visible
      resizeObserver = new ResizeObserver((entries) => {
        const hasValidDimensions = entries.some(
          (entry) => entry.contentRect.width > 0
        )
        if (hasValidDimensions && resizeObserver) {
          // Render once and disconnect
          requestAnimationFrame(() => {
            renderChart()
          })
          resizeObserver.disconnect()
          resizeObserver = null
        }
      })

      resizeObserver.observe(chartRef.current)
    }

    function handleResize() {
      requestAnimationFrame(() => {
        renderChart()
      })
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      resizeObserver?.disconnect()
    }
  }, [props.spec, isDarkTheme])

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (
        props.updatedData &&
        props.updatedData.length > 0 &&
        viewRef.current
      ) {
        try {
          const changeSet = extractDataFromUpdates(props.updatedData)
          viewRef.current.change(defaultSourceName, changeSet).run()
        } catch (error) {
          console.error('Failed to update streaming data:', error)
        }
      }
    }, 1) // Small delay to ensure chart is ready

    return () => clearTimeout(timeoutId)
  }, [props.updatedData])

  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null)

  function setupAutoRefresh() {
    if (viewRef.current && props.spec) {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current)
        refreshIntervalRef.current = null
      }

      const specData = props.spec.data
      if (
        specData &&
        typeof specData === 'object' &&
        'url' in specData &&
        specData.url
      ) {
        const interval = setInterval(async () => {
          if (viewRef.current) {
            try {
              // Manually fetch fresh data
              const loader = createLoader()
              const freshDataText = await loader.load(specData.url)
              const freshData = JSON.parse(freshDataText)

              const changeSet = vega
                .changeset()
                .remove(() => true)
                .insert(freshData)

              viewRef.current.change(defaultSourceName, changeSet).run()
            } catch {
              setHasError(true)
            }
          }
        }, refreshIntervalInMs)

        refreshIntervalRef.current = interval
      }
    }
  }

  useEffect(() => {
    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current)
      }
    }
  }, [])

  if (hasError) {
    return <Typography variant="body2">Failed to load the chart.</Typography>
  } else {
    return (
      <Stack direction="column" className="rustic-vega-lite-container">
        <Box sx={{ display: 'flex', justifyContent: 'end' }}>
          <PopoverMenu menuItems={menuItems} ariaLabel="Download options" />
        </Box>

        {displayTitle && <Typography variant="h6">{displayTitle}</Typography>}
        {props.description && (
          <MarkedMarkdown
            text={props.description}
            updatedData={
              props.updateType === UpdateType.Replace &&
              props.updatedData &&
              props.updatedData?.length > 0 &&
              displayDescription
                ? [
                    {
                      text: displayDescription,
                    },
                  ]
                : undefined
            }
          />
        )}
        <Box sx={{ textAlign: 'center', mt: 1 }}>
          {typeof props.spec.title === 'string' && (
            <Typography variant="subtitle2">{props.spec.title}</Typography>
          )}
          {props.spec.description && (
            <Typography variant="caption">{props.spec.description}</Typography>
          )}
        </Box>
        <div
          ref={chartRef}
          className="rustic-vega-lite"
          data-cy="vega-lite"
          role={alt ? 'figure' : undefined}
          aria-label={alt}
        />
      </Stack>
    )
  }
}

export default VegaLiteViz
