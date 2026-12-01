/* eslint-disable no-magic-numbers */
import { useState } from 'react'
import type { VisualizationSpec } from 'vega-embed'

import { supportedViewports } from '../../../../cypress/support/variables'
import { UpdateType } from '../../types'
import VegaLiteViz from './vegaLiteViz'
import type { VegaLiteProps } from './vegaLiteViz.types'

describe('VegaLiteViz', () => {
  beforeEach(() => {
    cy.mount(
      <VegaLiteViz
        spec={{
          $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
          width: 'container',
          data: {
            values: [
              { a: 'A', b: 28 },
              { a: 'B', b: 55 },
              { a: 'C', b: 43 },
            ],
          },
          mark: 'bar',
          encoding: {
            x: { field: 'a', type: 'nominal', axis: { labelAngle: 0 } },
            y: { field: 'b', type: 'quantitative' },
          },
        }}
        theme={{
          dark: 'dark',
        }}
      />
    )
  })

  supportedViewports.forEach((viewport) => {
    it(`should display the graphic on ${viewport} screen`, () => {
      cy.viewport(viewport)

      cy.get('[data-cy="vega-lite"]').should('exist')
    })

    it(`should show the menu options properly on ${viewport} screen`, () => {
      cy.viewport(viewport)

      cy.get('[data-cy="vega-lite"]').should('exist')
      cy.get('.rustic-vega-lite').should('exist')
      cy.get('[data-cy="menu-icon-button"]').click()
      cy.contains('Save as SVG').should('exist')
      cy.contains('Save as PNG').should('exist')
    })

    const invalidSpec = {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      data: {
        values: [
          { a: 'A', b: 28 },
          { a: 'B', b: 55 },
        ],
      },
      encoding: {
        x: { field: 'a', type: 'nominal', axis: { labelAngle: 0 } },
        y: { field: 'b', type: 'quantitative' },
      },
    } as VisualizationSpec

    it(`displays an error message if the spec is wrong on ${viewport} screen`, () => {
      cy.viewport(viewport)
      cy.mount(
        <VegaLiteViz
          spec={invalidSpec}
          theme={{
            dark: 'dark',
          }}
        />
      )
      cy.get('p').contains('Failed to load the chart.')
    })

    it(`should render chart correctly when toggled from hidden to visible on ${viewport} screen`, () => {
      cy.viewport(viewport)

      // Mount with chart initially hidden
      cy.mount(
        <div>
          <button id="toggle-btn">Toggle</button>
          <div
            id="chart-container"
            style={{ display: 'none', width: '500px', height: '300px' }}
          >
            <VegaLiteViz
              spec={{
                $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
                width: 'container',
                height: 'container',
                data: {
                  values: [
                    { a: 'A', b: 28 },
                    { a: 'B', b: 55 },
                    { a: 'C', b: 43 },
                  ],
                },
                mark: 'bar',
                encoding: {
                  x: { field: 'a', type: 'nominal', axis: { labelAngle: 0 } },
                  y: { field: 'b', type: 'quantitative' },
                },
              }}
              theme={{
                dark: 'dark',
              }}
            />
          </div>
        </div>
      ).then(() => {
        // Set up toggle functionality
        cy.get('#toggle-btn').then(($btn) => {
          $btn.on('click', () => {
            const container = document.getElementById('chart-container')
            if (container) {
              container.style.display =
                container.style.display === 'none' ? 'block' : 'none'
            }
          })
        })
      })

      cy.get('#chart-container').should('not.be.visible')
      cy.get('#toggle-btn').click()
      cy.get('#chart-container').should('be.visible')

      // Wait for chart canvas/SVG to render with proper dimensions
      cy.get('.rustic-vega-lite canvas, .rustic-vega-lite svg', {
        timeout: 10000,
      })
        .should('exist')
        .and(($el) => {
          const width = $el.width()
          const height = $el.height()
          expect(width).to.be.greaterThan(0)
          expect(height).to.be.greaterThan(0)
        })
    })
  })
})

describe('VegaLiteViz sizing', () => {
  it('redraws at the new width when its container narrows', () => {
    cy.viewport(1000, 800)
    cy.mount(
      <div data-cy="vega-box" style={{ width: 600 }}>
        <VegaLiteViz
          spec={{
            $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
            width: 'container',
            data: {
              values: [
                { a: 'A', b: 28 },
                { a: 'B', b: 55 },
              ],
            },
            mark: 'bar',
            encoding: {
              x: { field: 'a', type: 'nominal' },
              y: { field: 'b', type: 'quantitative' },
            },
          }}
          theme={{ dark: 'dark' }}
        />
      </div>
    )
    // A should() callback re-reads the element until the width matches.
    const expectChartWidthWithin = (min: number, max: number) =>
      cy.get('[data-cy="vega-lite"] svg.marks').should(($svg) => {
        expect($svg[0].getBoundingClientRect().width).to.be.within(min, max)
      })
    expectChartWidthWithin(550, 601)
    cy.get('[data-cy=vega-box]').invoke('css', 'width', '300px')
    expectChartWidthWithin(250, 301)
  })
})

describe('VegaLiteViz download options', () => {
  const streamingSpec: VisualizationSpec = {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    width: 'container',
    data: { values: [{ x: 0, y: 10 }] },
    mark: 'line',
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
    },
  }

  function StreamingViz() {
    const [updatedData, setUpdatedData] = useState<
      VegaLiteProps['updatedData']
    >([])
    return (
      <>
        <button
          data-cy="send-update"
          onClick={() =>
            setUpdatedData([
              {
                spec: {
                  ...streamingSpec,
                  data: { values: [{ x: updatedData!.length + 1, y: 20 }] },
                } as VisualizationSpec,
                theme: { dark: 'dark' },
              },
            ])
          }
        >
          send update
        </button>
        <VegaLiteViz
          spec={streamingSpec}
          theme={{ dark: 'dark' }}
          updatedData={updatedData}
          updateType={UpdateType.Append}
        />
      </>
    )
  }

  beforeEach(() => {
    cy.mount(<StreamingViz />)
    cy.get('.rustic-vega-lite svg, .rustic-vega-lite canvas').should('exist')
  })

  it('keeps the download options enabled after the chart is updated', () => {
    cy.get('[data-cy="send-update"]').click()
    cy.get('[data-cy="send-update"]').click()
    cy.get('[data-cy="menu-icon-button"]').click()
    cy.contains('li', 'Save as SVG').should('not.have.class', 'Mui-disabled')
    cy.contains('li', 'Save as PNG').should('not.have.class', 'Mui-disabled')
  })

  it('exports the chart when a download option is clicked', () => {
    cy.window().then((win) => {
      cy.stub(win.HTMLAnchorElement.prototype, 'click')
        .callsFake(function (this: HTMLAnchorElement) {
          win.document.body.setAttribute('data-downloaded', this.download)
          win.document.body.setAttribute('data-download-href', this.href)
        })
        .as('anchorClick')
    })
    cy.get('[data-cy="send-update"]').click()
    cy.get('[data-cy="menu-icon-button"]').click()
    cy.contains('li', 'Save as SVG').click()
    cy.get('body').should('have.attr', 'data-downloaded', 'visualization.svg')
    cy.get('body')
      .invoke('attr', 'data-download-href')
      .should('match', /^(blob|data):/)
  })

  it('applies the alt prop to the chart', () => {
    cy.mount(
      <VegaLiteViz
        spec={{
          data: { values: [{ a: 'A', b: 28 }] },
          mark: 'bar',
          encoding: {
            x: { field: 'a', type: 'nominal' },
            y: { field: 'b', type: 'quantitative' },
          },
        }}
        theme={{ dark: 'dark' }}
        alt="Bar chart of b by a"
      />
    )
    cy.get('[data-cy="vega-lite"]')
      .should('have.attr', 'role', 'figure')
      .and('have.attr', 'aria-label', 'Bar chart of b by a')
  })
})
