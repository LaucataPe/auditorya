import { describe, expect, it } from 'vitest'
import type { CifrasRevision } from './tributario'
import { compararConPresentada, consolidarCifras, opcionesConsolidadoDe } from './tributario-consolidado'

const base = { desglosar: false, bases: false }

// Honorarios: PJ 42 (base 29), PN 95 (base 79). Total 138 = renta + IVA + timbre + sanciones.
const revisiones: Array<{ periodo: string; cifras: CifrasRevision }> = [
  { periodo: '01', cifras: { 'rf-pj-honorarios': { declarado: 100_000, libros: 100_000 }, 'rf-pn-honorarios': { declarado: 51_000, libros: 50_000 }, 'rf-pj-honorarios-base': { declarado: 1_000_000, libros: null } } },
  { periodo: '02', cifras: { 'rf-pj-honorarios': { declarado: 0, libros: null }, 'rf-pj-servicios': { declarado: 35_000, libros: null } } },
  { periodo: '03', cifras: {} },
]

const fila = (filas: ReturnType<typeof consolidarCifras>['filas'], label: string, detalle: string | null = null) =>
  filas.find((f) => f.label === label && f.detalle === detalle)

describe('consolidarCifras', () => {
  it('suma jurídicas y naturales en una fila por concepto y el total del año', () => {
    const c = consolidarCifras('retefuente', 'mensual', revisiones, base)
    expect(c.periodos).toHaveLength(12)
    const honorarios = fila(c.filas, 'Honorarios')!
    expect(honorarios.casillas).toEqual(['42', '95'])
    expect(honorarios.valores.slice(0, 3)).toEqual([151_000, 0, null])
    expect(honorarios.total).toBe(151_000)
    expect(fila(c.filas, 'Total retenciones más sanciones')!.valores.slice(0, 2)).toEqual([151_000, 35_000])
  })

  it('distingue un período sin cifras de uno declarado en cero', () => {
    const c = consolidarCifras('retefuente', 'mensual', revisiones, base)
    expect(c.conCifras.slice(0, 4)).toEqual([true, true, false, false])
  })

  it('muestra solo las filas con movimiento y oculta las bases por defecto', () => {
    const c = consolidarCifras('retefuente', 'mensual', [
      ...revisiones,
      { periodo: '04', cifras: { 'rf-pj-comisiones': { declarado: 0, libros: null }, 'rf-reteiva': { declarado: 0, libros: null } } },
    ], base)
    expect(fila(c.filas, 'Comisiones')).toBeUndefined()
    expect(c.filas.some((f) => f.label.startsWith('Retenciones de IVA'))).toBe(false)
    expect(c.filas.some((f) => f.detalle?.includes('base'))).toBe(false)
  })

  it('desglosa por beneficiario y muestra bases a pedido', () => {
    const c = consolidarCifras('retefuente', 'mensual', revisiones, { ...base, desglosar: true, bases: true })
    expect(fila(c.filas, 'Honorarios', 'personas jurídicas · retención')!.valores[0]).toBe(100_000)
    expect(fila(c.filas, 'Honorarios', 'personas naturales · retención')!.valores[0]).toBe(51_000)
    expect(fila(c.filas, 'Honorarios', 'personas jurídicas · base sujeta a retención')!.casillas).toEqual(['29'])
  })

  it('usa la periodicidad de la obligación para las columnas', () => {
    const c = consolidarCifras('iva', 'bimestral', [{ periodo: 'B2', cifras: { 'iva-ing-19': { declarado: 10, libros: null } } }], base)
    expect(c.periodos).toEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6'])
    expect(fila(c.filas, 'Operaciones gravadas a la tarifa general')!.valores).toEqual([null, 10, null, null, null, null])
    expect(c.filas[0].tipo).toBe('seccion')
  })

  it('ofrece desglose y bases solo donde aplican', () => {
    expect(opcionesConsolidadoDe('retefuente')).toEqual({ desglose: true, bases: true })
    expect(opcionesConsolidadoDe('ica')).toEqual({ desglose: false, bases: true })
    expect(opcionesConsolidadoDe('iva')).toEqual({ desglose: false, bases: false })
  })
})

describe('compararConPresentada', () => {
  it('lista solo los renglones donde la presentada no coincide con lo revisado', () => {
    const revisado = { 'rf-pj-honorarios': { declarado: 100_000, libros: null }, 'rf-pj-servicios': { declarado: 35_000, libros: null } }
    const d = compararConPresentada('retefuente', revisado, {
      'rf-pj-honorarios': 100_000,
      'rf-pj-servicios': 40_000,
      'rf-pj-compras': 0, // vacío al revisar y cero en la presentada: no es diferencia
      'rf-sanciones': 500_000, // no se diligenció al revisar
      'rf-pj-comisiones': null,
    })
    expect(d.map((x) => [x.id, x.revisado, x.presentado])).toEqual([
      ['rf-pj-servicios', 35_000, 40_000],
      ['rf-sanciones', null, 500_000],
    ])
    expect(d[0].casilla).toBe('44')
  })
})
