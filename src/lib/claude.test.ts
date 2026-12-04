import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as A from '@anthropic-ai/sdk'
import { ERROR_DE_CUENTA, ErrorLectura, MENSAJE_ERROR, clasificarError, type CodigoError } from './claude'
import {
  MODELOS,
  claveOculta,
  getClave,
  getModelo,
  hayClave,
  limpiarClave,
  pareceClave,
  setClave,
  setModelo,
} from './claveApi'
import { memoriaStorage } from '../test/storage'

// Los errores, como los da la librería con la respuesta de la API.
const deLaApi = (status: number, type: string, message: string) =>
  A.APIError.generate(status, { type: 'error', error: { type, message } }, undefined, new Headers())

const codigo = (e: unknown): CodigoError => clasificarError(e, A).codigo

describe('clasificarError', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lo que no llegó a la API', () => {
    expect(codigo(new A.APIUserAbortError())).toBe('cancelada')
    expect(codigo(new A.APIConnectionTimeoutError())).toBe('lenta')
    expect(codigo(new A.APIConnectionError({}))).toBe('conexion')
    vi.stubGlobal('navigator', { onLine: false })
    expect(codigo(new A.APIConnectionError({}))).toBe('sin_internet')
  })

  it('la clave o la cuenta', () => {
    expect(codigo(deLaApi(401, 'authentication_error', 'invalid x-api-key'))).toBe('clave_mala')
    expect(codigo(deLaApi(403, 'permission_error', 'This API key is not assigned to a workspace.'))).toBe(
      'sin_workspace',
    )
    expect(codigo(deLaApi(402, 'billing_error', 'Payment required'))).toBe('sin_saldo')
    expect(codigo(deLaApi(400, 'invalid_request_error', 'Your credit balance is too low to access the API.'))).toBe(
      'sin_saldo',
    )
    expect(
      codigo(
        deLaApi(401, 'authentication_error', 'CORS requests are not allowed for this Organization because of a data retention policy.'),
      ),
    ).toBe('bloqueada')
  })

  it('el modelo, el límite y la API ocupada', () => {
    expect(codigo(deLaApi(404, 'not_found_error', 'model: claude-x'))).toBe('modelo')
    expect(codigo(deLaApi(429, 'rate_limit_error', 'Number of request tokens has exceeded your rate limit'))).toBe(
      'limite',
    )
    expect(codigo(deLaApi(500, 'api_error', 'Internal server error'))).toBe('ocupada')
    expect(codigo(deLaApi(529, 'overloaded_error', 'Overloaded'))).toBe('ocupada')
    expect(codigo(deLaApi(400, 'invalid_request_error', 'messages: at least one message is required'))).toBe(
      'invalida',
    )
  })

  it('lo demás', () => {
    const propio = new ErrorLectura('rechazo')
    expect(clasificarError(propio, A)).toBe(propio)
    expect(codigo(new A.AnthropicError('Unexpected end of JSON input'))).toBe('invalida')
    expect(codigo(new Error('algo'))).toBe('fallo')
    expect(codigo('algo')).toBe('fallo')
  })

  it('cada código tiene qué decir, y los de la cuenta no se arreglan intentando otra vez', () => {
    for (const texto of Object.values(MENSAJE_ERROR)) expect(texto.length).toBeGreaterThan(10)
    expect(ERROR_DE_CUENTA.has('clave_mala')).toBe(true)
    expect(ERROR_DE_CUENTA.has('conexion')).toBe(false)
  })
})

describe('la clave de la API', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoriaStorage())
    vi.stubGlobal('window', new EventTarget())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('se guarda sin los espacios que mete el teléfono al pegarla', () => {
    const avisos = vi.fn()
    window.addEventListener('clave-api-changed', avisos)
    expect(hayClave()).toBe(false)
    setClave(' sk-ant-api03-abc\ndef ')
    expect(getClave()).toBe('sk-ant-api03-abcdef')
    expect(hayClave()).toBe(true)
    expect(avisos).toHaveBeenCalledTimes(1)
    setClave('')
    expect(hayClave()).toBe(false)
  })

  it('se reconoce por cómo empieza, y se muestra tapada', () => {
    expect(limpiarClave(' sk-ant- 123 ')).toBe('sk-ant-123')
    expect(pareceClave('sk-ant-api03-prueba-prueba-prueba-prueba')).toBe(true)
    expect(pareceClave('sk-proj-1234567890abcdefghijkl')).toBe(false)
    expect(pareceClave('sk-ant-corta')).toBe(false)
    expect(claveOculta('sk-ant-api03-prueba-x7Qa')).toBe('sk-ant-…x7Qa')
    expect(claveOculta('corta')).toBe('••••')
  })

  it('el modelo: el más preciso si no se ha escogido otro', () => {
    expect(getModelo()).toBe(MODELOS[0].id)
    setModelo('claude-haiku-5-5')
    expect(getModelo()).toBe('claude-haiku-5-5')
    // El de siempre no se guarda: si cambia el de siempre, se sigue.
    setModelo(MODELOS[0].id)
    expect(localStorage.getItem('avicontrol.modeloApi')).toBeNull()
    localStorage.setItem('avicontrol.modeloApi', 'claude-que-no-existe')
    expect(getModelo()).toBe(MODELOS[0].id)
  })
})
