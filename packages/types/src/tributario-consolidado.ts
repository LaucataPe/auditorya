// ─── Consolidado anual de cifras por impuesto ────────────────────────────────
// Vista "lo que se declaró mes a mes" de una obligación en la vigencia, como el
// consolidado de los programas contables: renglones del formulario en filas,
// períodos en columnas y el total del año. Sirve para revisar de un vistazo que
// se presentaron todos los períodos y que las cifras son coherentes entre sí.
// Solo lo declarado (no libros) y solo las filas con movimiento. Es lectura
// sobre `cifras` de cada revisión: no persiste nada.

import {
  CIFRAS_CATALOGO,
  periodosDeVigencia,
  resolverCifras,
  type CifrasRevision,
  type Periodicidad,
  type TipoImpuesto,
} from './tributario'

export type OpcionesConsolidado = {
  /** Matrices (350): una fila por beneficiario (jurídicas / naturales) en vez de sumarlos. */
  desglosar: boolean
  /** Matrices (350): incluye las columnas de base, no solo la retención. */
  bases: boolean
}

export type FilaConsolidado = {
  clave: string
  tipo: 'seccion' | 'renglon' | 'total'
  label: string
  /** Beneficiario y/o columna de la matriz ("personas jurídicas · base"); null si no aplica. */
  detalle: string | null
  /** Casillas del formulario que suma la fila (vacío si no son casillas). */
  casillas: string[]
  /** Un valor por período, en el orden de `periodos`; null = sin diligenciar. */
  valores: Array<number | null>
  total: number | null
}

export type Consolidado = {
  periodos: string[]
  /** Por período: tiene al menos un valor declarado (si no, el período está sin cifras). */
  conCifras: boolean[]
  filas: FilaConsolidado[]
}

/** Qué opciones aplican al impuesto: bases si tiene matrices, desglose si alguna tiene varios beneficiarios. */
export function opcionesConsolidadoDe(tipo: TipoImpuesto): { desglose: boolean; bases: boolean } {
  const matrices = CIFRAS_CATALOGO[tipo].filter((s) => s.matriz)
  return {
    desglose: matrices.some((s) => s.matriz!.grupos.length > 1),
    bases: matrices.some((s) => s.matriz!.grupos[0].columnas.length > 1),
  }
}

/** Suma que distingue "nada diligenciado" (null) de cero. */
function sumar(valores: Array<number | null>): number | null {
  let total = 0
  let alguno = false
  for (const v of valores) {
    if (v !== null) {
      alguno = true
      total += v
    }
  }
  return alguno ? total : null
}

export function consolidarCifras(
  tipo: TipoImpuesto,
  periodicidad: Periodicidad,
  revisiones: Array<{ periodo: string; cifras: CifrasRevision | null }>,
  opts: OpcionesConsolidado,
): Consolidado {
  const periodos = periodosDeVigencia(periodicidad)
  const resueltas = periodos.map((p) => {
    const r = revisiones.find((x) => x.periodo === p)
    return r ? resolverCifras(tipo, r.cifras ?? {}) : null
  })

  const valorDe = (i: number, id: string): number | null => resueltas[i]?.[id]?.declarado ?? null

  const conCifras = periodos.map((_, i) => {
    const r = resueltas[i]
    return !!r && Object.keys(r).some((id) => valorDe(i, id) !== null)
  })

  const filas: FilaConsolidado[] = []
  for (const seccion of CIFRAS_CATALOGO[tipo]) {
    const casillaDe = new Map(seccion.renglones.map((r) => [r.id, r.casilla]))
    // Filas candidatas de la sección como grupos de ids que se suman.
    const candidatas: Array<Omit<FilaConsolidado, 'valores' | 'total'> & { ids: string[] }> = []

    if (seccion.matriz) {
      const { grupos } = seccion.matriz
      const varios = grupos.length > 1
      const inicio = grupos.map((_, g) => grupos.slice(0, g).reduce((n, x) => n + x.columnas.length, 0))
      const agregar = (
        f: { label: string; celdas: Array<string | null> },
        tipoFila: 'renglon' | 'total',
        clave: string,
      ) => {
        // Las columnas de una matriz van por grupo (beneficiario) con la misma
        // forma: la última es el valor (retención), las anteriores bases.
        const ancho = grupos[0].columnas.length
        for (let pos = 0; pos < ancho; pos++) {
          const esValor = pos === ancho - 1
          if (!esValor && !opts.bases) continue
          const columna = grupos[0].columnas[pos].toLowerCase()
          const bloques = opts.desglosar && varios ? grupos.map((g, gi) => ({ g: [gi], etiqueta: g.label })) : [{ g: grupos.map((_, gi) => gi), etiqueta: null }]
          for (const b of bloques) {
            const ids = b.g.map((gi) => f.celdas[inicio[gi] + pos]).filter((x): x is string => !!x)
            if (!ids.length) continue
            const detalle = [b.etiqueta?.replace(/^A /, '') ?? null, opts.bases ? columna : null].filter(Boolean).join(' · ') || null
            candidatas.push({
              clave: `${clave}:${pos}:${b.g.join('+')}`,
              tipo: tipoFila,
              label: f.label,
              detalle,
              casillas: ids.map((id) => casillaDe.get(id)).filter((c): c is string => !!c),
              ids,
            })
          }
        }
      }
      seccion.matriz.filas.forEach((f, i) => agregar(f, 'renglon', `${seccion.titulo}:${i}`))
      if (seccion.matriz.total) agregar(seccion.matriz.total, 'total', `${seccion.titulo}:total`)
    } else {
      for (const r of seccion.renglones) {
        candidatas.push({
          clave: r.id,
          tipo: r.tipo === 'digitable' ? 'renglon' : 'total',
          label: r.label,
          detalle: null,
          casillas: r.casilla ? [r.casilla] : [],
          ids: [r.id],
        })
      }
    }

    // Solo las filas con movimiento: algún período con un valor distinto de cero.
    const visibles = candidatas
      .map(({ ids, ...c }) => {
        const valores = periodos.map((_, i) => sumar(ids.map((id) => valorDe(i, id))))
        return { ...c, valores, total: sumar(valores) }
      })
      .filter((c) => c.valores.some((v) => v !== null && v !== 0))

    if (visibles.length) {
      filas.push({ clave: `seccion:${seccion.titulo}`, tipo: 'seccion', label: seccion.titulo, detalle: null, casillas: [], valores: periodos.map(() => null), total: null })
      filas.push(...visibles)
    }
  }

  return { periodos, conCifras, filas }
}

// ─── Declaración presentada vs. lo revisado ──────────────────────────────────
// Lo que se firma son las cifras del borrador; la declaración que finalmente se
// presenta puede haber cambiado. Al leerla después de la firma se compara contra
// lo sellado (sin tocarlo) para avisar si no es lo mismo que se revisó.

export type DiferenciaPresentada = {
  id: string
  label: string
  casilla: string | null
  /** Lo que quedó en "Declarado" al firmar (null = no se diligenció). */
  revisado: number | null
  presentado: number
}

/** Renglones digitables donde la declaración presentada no coincide con lo revisado. */
export function compararConPresentada(
  tipo: TipoImpuesto,
  cifras: CifrasRevision | null,
  leidos: Record<string, number | null | undefined>,
): DiferenciaPresentada[] {
  const diferencias: DiferenciaPresentada[] = []
  for (const r of CIFRAS_CATALOGO[tipo].flatMap((s) => s.renglones)) {
    if (r.tipo !== 'digitable') continue
    const presentado = leidos[r.id]
    if (presentado === null || presentado === undefined) continue
    const revisado = cifras?.[r.id]?.declarado ?? null
    // Un renglón vacío al revisar y en cero en la presentada no es diferencia.
    if ((revisado ?? 0) === presentado) continue
    diferencias.push({ id: r.id, label: r.label, casilla: r.casilla ?? null, revisado, presentado })
  }
  return diferencias
}
