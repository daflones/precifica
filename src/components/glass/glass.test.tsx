import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { KpiCard } from './KpiCard'
import { DeltaArrow } from './DeltaArrow'
import { ProgressRing } from './ProgressRing'
import { DropZone } from './DropZone'

describe('KpiCard', () => {
  it('renderiza rótulo e delta', () => {
    render(<KpiCard rotulo="Margem média" valor={42} formatar={(v) => `${v}%`} delta={5} />)
    expect(screen.getByText('Margem média')).toBeInTheDocument()
  })
})

describe('DeltaArrow', () => {
  it('seta de custo: alta é ruim (vermelho), queda é boa (verde)', () => {
    const { container, rerender } = render(<DeltaArrow delta={10} />)
    expect(container.firstChild).toHaveClass('text-red-600')
    rerender(<DeltaArrow delta={-10} />)
    expect(container.firstChild).toHaveClass('text-verde-700')
  })

  it('semântica invertida para margem (bomQuandoSobe)', () => {
    const { container } = render(<DeltaArrow delta={10} bomQuandoSobe />)
    expect(container.firstChild).toHaveClass('text-verde-700')
  })
})

describe('ProgressRing', () => {
  it('renderiza o valor percentual', () => {
    render(<ProgressRing pct={25} rotulo="DF%" />)
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('DF%')).toBeInTheDocument()
  })
})

describe('DropZone', () => {
  it('chama onArquivo ao soltar um arquivo', () => {
    const onArquivo = vi.fn()
    render(<DropZone onArquivo={onArquivo} />)
    const zone = screen.getByRole('button')
    const file = new File(['x'], 'nota.xml', { type: 'text/xml' })
    fireEvent.drop(zone, { dataTransfer: { files: [file] } })
    expect(onArquivo).toHaveBeenCalledWith(file)
  })
})
