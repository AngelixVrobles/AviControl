import { describe, expect, it } from 'vitest'
import {
  claveNombre,
  dmyAIso,
  esFechaIso,
  fmtRnc,
  infoNcf,
  infoRnc,
  leerMonto,
  leerQrDgii,
  normNcf,
  rncValido,
} from './rd'

describe('el NCF', () => {
  it('se limpia de espacios, guiones y minúsculas', () => {
    expect(normNcf(' b01-0000-4521 ')).toBe('B0100004521')
    expect(normNcf('E31 0000 0001 23')).toBe('E310000000123')
  })

  it('impreso con ceros delante, se toma desde la B', () => {
    expect(normNcf('00000000B0100003467')).toBe('B0100003467')
  })

  it('dice su tipo, si es electrónico y si da crédito fiscal', () => {
    expect(infoNcf('B0100004521')).toEqual({
      valor: 'B0100004521',
      valido: true,
      electronico: false,
      codigo: '01',
      tipo: 'Crédito fiscal',
      consumo: false,
      notaCredito: false,
    })
    expect(infoNcf('B0200001234')).toMatchObject({ valido: true, tipo: 'Consumo', consumo: true })
    expect(infoNcf('E340000000012')).toMatchObject({ valido: true, electronico: true, notaCredito: true })
    expect(infoNcf('B9900001234')).toMatchObject({ valido: true, tipo: 'Tipo 99' })
  })

  it('con dígitos de más o de menos no es un NCF', () => {
    expect(infoNcf('B01000045').valido).toBe(false)
    expect(infoNcf('E3100000001').valido).toBe(false)
    expect(infoNcf('').valido).toBe(false)
    expect(infoNcf(undefined).valido).toBe(false)
  })
})

describe('el RNC', () => {
  it('revisa el dígito verificador', () => {
    expect(rncValido('101012341')).toBe(true)
    expect(rncValido('131246796')).toBe(true)
    expect(rncValido('101012342')).toBe(false)
    expect(rncValido('10101234')).toBe(false)
  })

  it('distingue el RNC de la cédula, que no se verifica', () => {
    expect(infoRnc('1-01-01234-1')).toEqual({ valor: '101012341', tipo: 'rnc', verificado: true })
    expect(infoRnc('101012342')).toEqual({ valor: '101012342', tipo: 'rnc', verificado: false })
    expect(infoRnc('001-1234567-8')).toEqual({ valor: '00112345678', tipo: 'cedula' })
    expect(infoRnc('123')).toEqual({ valor: '123' })
  })

  it('se escribe con sus guiones', () => {
    expect(fmtRnc('101012341')).toBe('1-01-01234-1')
    expect(fmtRnc('00112345678')).toBe('001-1234567-8')
    expect(fmtRnc('12')).toBe('12')
  })
})

describe('las fechas', () => {
  it('de DD/MM/AAAA a AAAA-MM-DD', () => {
    expect(dmyAIso('5/3/2026')).toBe('2026-03-05')
    expect(dmyAIso('05-03-2026')).toBe('2026-03-05')
    expect(dmyAIso('05.03.2026 10:30')).toBe('2026-03-05')
    expect(dmyAIso('2026-03-05')).toBe('')
    expect(dmyAIso(undefined)).toBe('')
  })

  it('con el mes en letras, en español o en inglés', () => {
    // Hay sistemas que la imprimen así, con la hora pegada.
    expect(dmyAIso('30-Nov-2026 11:26 am')).toBe('2026-11-30')
    expect(dmyAIso('05-Dec-2026')).toBe('2026-12-05')
    expect(dmyAIso('30/nov./2026')).toBe('2026-11-30')
    expect(dmyAIso('1 ene 2027')).toBe('2027-01-01')
    expect(dmyAIso('30 de noviembre de 2026')).toBe('2026-11-30')
    expect(dmyAIso('7 de Agosto, 2026')).toBe('2026-08-07')
    expect(dmyAIso('15 setiembre 2026')).toBe('2026-09-15')
    expect(dmyAIso('30-Foo-2026')).toBe('')
    expect(dmyAIso('Nov-2026')).toBe('')
  })

  it('solo una fecha que existe', () => {
    expect(esFechaIso('2026-03-05')).toBe(true)
    expect(esFechaIso('2028-02-29')).toBe(true)
    expect(esFechaIso('2026-02-29')).toBe(false)
    expect(esFechaIso('2026-13-01')).toBe(false)
    expect(esFechaIso('2026-3-05')).toBe(false)
    expect(esFechaIso(undefined)).toBe(false)
  })
})

describe('el código QR de la factura electrónica', () => {
  const url =
    'https://ecf.dgii.gov.do/ecf/ConsultaTimbre?RncEmisor=101012341&RncComprador=131246796&ENCF=E310000000012&FechaEmision=05-03-2026&MontoTotal=47031.00&CodigoSeguridad=abc123'

  it('lee el emisor, el e-NCF, la fecha y el total', () => {
    expect(leerQrDgii(url)).toEqual({
      url,
      rncEmisor: '101012341',
      rncComprador: '131246796',
      encf: 'E310000000012',
      fecha: '2026-03-05',
      monto: 47031,
    })
  })

  it('el de una factura de consumo: sin comprador ni fecha', () => {
    // La e-CF de consumo de menos de 250 mil se consulta en ConsultaTimbreFC.
    const fc =
      'https://fc.dgii.gov.do/eCF/ConsultaTimbreFC?RncEmisor=131234569&ENCF=E320000015238&MontoTotal=9332.00&CodigoSeguridad=AB12CD'
    expect(leerQrDgii(fc)).toEqual({
      url: fc,
      rncEmisor: '131234569',
      rncComprador: '',
      encf: 'E320000015238',
      fecha: '',
      monto: 9332,
    })
  })

  it('sin el total, no lo inventa', () => {
    expect(leerQrDgii(url.replace('&MontoTotal=47031.00', ''))?.monto).toBeUndefined()
  })

  it('solo un enlace seguro de la DGII', () => {
    expect(leerQrDgii(url.replace('https:', 'http:'))).toBeUndefined()
    expect(leerQrDgii(url.replace('ecf.dgii.gov.do', 'dgii.gov.do.otro.com'))).toBeUndefined()
    expect(leerQrDgii('https://otro.com/?ENCF=E310000000012')).toBeUndefined()
    expect(leerQrDgii('no es un enlace')).toBeUndefined()
  })

  it('sin un e-NCF que se lea no es el QR de una factura', () => {
    expect(leerQrDgii(url.replace('E310000000012', 'B0100004521'))).toBeUndefined()
  })
})

describe('los montos como los escribe la gente', () => {
  it('con comas de miles y punto decimal, o al revés', () => {
    expect(leerMonto('1,850.00')).toBe(1850)
    expect(leerMonto('RD$ 1,850')).toBe(1850)
    expect(leerMonto('1.850,00')).toBe(1850)
    expect(leerMonto('1,234,567.89')).toBe(1234567.89)
    expect(leerMonto('100,000')).toBe(100000)
  })

  it('un solo separador seguido de tres dígitos es de miles; si no, decimal', () => {
    expect(leerMonto('1.850')).toBe(1850)
    expect(leerMonto('18.5')).toBe(18.5)
    expect(leerMonto('1,5')).toBe(1.5)
    expect(leerMonto('0.850')).toBe(0.85)
  })

  it('con signo, como número o sin número', () => {
    expect(leerMonto('-306.00')).toBe(-306)
    expect(leerMonto(12.5)).toBe(12.5)
    expect(leerMonto(Number.NaN)).toBeUndefined()
    expect(leerMonto('')).toBeUndefined()
    expect(leerMonto('sin monto')).toBeUndefined()
    expect(leerMonto(undefined)).toBeUndefined()
  })
})

describe('los nombres de los proveedores', () => {
  it('se comparan sin acentos, mayúsculas ni «S.R.L.»', () => {
    expect(claveNombre('Agropecuaria del Cibao, S.R.L.')).toBe('agropecuaria del cibao')
    expect(claveNombre('AGROPECUARIA DEL CIBAO SRL')).toBe('agropecuaria del cibao')
    expect(claveNombre('Pollos Peña, S.A.')).toBe('pollos pena')
    expect(claveNombre('Agroveterinaria Núñez, EIRL')).toBe('agroveterinaria nunez')
    expect(claveNombre(undefined)).toBe('')
  })
})
