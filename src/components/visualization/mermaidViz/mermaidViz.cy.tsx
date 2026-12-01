import { supportedViewports } from '../../../../cypress/support/variables'
import MermaidViz from './mermaidViz'

describe('MermaidViz', () => {
  const codeExample = `
    flowchart TD
    A[Christmas] -->|Get money| B(Go shopping)
    B --> C{Let me think}
    C -->|One| D[Laptop]
    C -->|Two| E[iPhone]
    C -->|Three| F[fa:fa-car Car]`
  const mermaidContainer = '[data-cy="mermaid-container"]'

  supportedViewports.forEach((viewport) => {
    it(`should display the diagram on ${viewport} screen`, () => {
      cy.viewport(viewport)
      cy.mount(
        <MermaidViz
          diagram={codeExample}
          title="Christmas Shopping"
          description="A flow chart"
        />
      )

      cy.get(mermaidContainer).should('exist')
      cy.get(mermaidContainer).should('contain', 'Christmas Shopping')
      cy.get(mermaidContainer).should('contain', 'A flow chart')
    })
  })

  it('applies the alt prop to the diagram', () => {
    cy.mount(<MermaidViz diagram={codeExample} alt="Shopping flow chart" />)
    cy.get('.rustic-mermaid')
      .find('svg')
      .first()
      .should('have.attr', 'role', 'graphics-document document')
      .and('have.attr', 'aria-labelledby', 'Shopping flow chart')
  })
})
