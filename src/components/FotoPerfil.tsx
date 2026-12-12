import { useEffect, useRef, useState } from 'react'
import type { Usuario } from '../data/types'
import { cambiarFotoPerfil } from '../data/store'
import { Alerta, Modal, useAccion } from './ui'

const LADO = 256 

export function Avatar({ usuario, grande = false, chico = false }: { usuario: Pick<Usuario, 'nombre' | 'fotoPerfil'>; grande?: boolean; chico?: boolean }) {
  const clase = `avatar${grande ? ' avatar-xl' : ''}${chico ? ' avatar-sm' : ''}`
  if (usuario.fotoPerfil) return <img className={`${clase} avatar-foto`} src={usuario.fotoPerfil} alt="" />
  return (
    <span className={clase} aria-hidden="true">
      {usuario.nombre.charAt(0)}
    </span>
  )
}

function recortar(fuente: CanvasImageSource, ancho: number, alto: number) {
  const lado = Math.min(ancho, alto)
  const canvas = document.createElement('canvas')
  canvas.width = LADO
  canvas.height = LADO
  canvas.getContext('2d')!.drawImage(fuente, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0, 0, LADO, LADO)
  return canvas.toDataURL('image/jpeg', 0.85)
}

function leerArchivo(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => {
      resolver(recortar(img, img.naturalWidth, img.naturalHeight))
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      rechazar(new Error('No se pudo abrir esa imagen. Prueba con una foto JPG o PNG.'))
    }
    img.src = url
  })
}

export function EditarFotoPerfil({ usuario }: { usuario: Usuario }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button type="button" className="avatar-editable" onClick={() => setAbierto(true)} aria-label="Cambiar foto de perfil" title="Cambiar foto de perfil">
        <Avatar usuario={usuario} grande />
        <span className="avatar-camara" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
        </span>
      </button>
      {abierto && <ModalFoto usuario={usuario} onCerrar={() => setAbierto(false)} />}
    </>
  )
}

function ModalFoto({ usuario, onCerrar }: { usuario: Usuario; onCerrar: () => void }) {
  const [modo, setModo] = useState<'opciones' | 'camara'>('opciones')
  const [vista, setVista] = useState<string | null>(null)
  const archivo = useRef<HTMLInputElement>(null)
  const { error, setError, cargando, ejecutar } = useAccion()

  async function guardar(foto: string) {
    const r = await ejecutar(() => cambiarFotoPerfil(usuario.id, foto))
    if (r !== undefined) onCerrar()
  }

  return (
    <Modal abierto titulo="Foto de perfil" onCerrar={onCerrar}>
      <div className="form">
        {error && <Alerta tono="error">{error}</Alerta>}
        {vista ? (
          <>
            <img className="foto-perfil-vista" src={vista} alt="Vista previa de la foto de perfil" />
            <div className="enlaces-fila">
              <button type="button" className="btn btn-tinta" disabled={cargando} onClick={() => guardar(vista)}>
                Usar esta foto
              </button>
              <button type="button" className="btn btn-fantasma" onClick={() => setVista(null)}>
                Elegir otra
              </button>
            </div>
          </>
        ) : modo === 'camara' ? (
          <Camara onFoto={setVista} onError={(m) => (setError(m), setModo('opciones'))} onCancelar={() => setModo('opciones')} />
        ) : (
          <>
            <div className="avatar-centro">
              <Avatar usuario={usuario} grande />
            </div>
            <button type="button" className="btn btn-tinta btn-bloque" onClick={() => setModo('camara')}>
              Tomar foto con la cámara
            </button>
            <button type="button" className="btn btn-fantasma btn-bloque" onClick={() => archivo.current?.click()}>
              Elegir una imagen
            </button>
            <input
              ref={archivo}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  setVista(await leerArchivo(f))
                } catch (err) {
                  setError((err as Error).message)
                }
              }}
            />
            {usuario.fotoPerfil && (
              <button type="button" className="btn btn-fantasma btn-bloque" disabled={cargando} onClick={() => guardar('')}>
                Quitar foto
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

function Camara({ onFoto, onError, onCancelar }: { onFoto: (f: string) => void; onError: (m: string) => void; onCancelar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const avisar = useRef(onError)
  avisar.current = onError
  useEffect(() => {
    const onError = (m: string) => avisar.current(m)
    let flujo: MediaStream | null = null
    let activo = true
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('Este navegador no permite usar la cámara. Elige una imagen.')
      return
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (!activo) return s.getTracks().forEach((t) => t.stop())
        flujo = s
        if (video.current) video.current.srcObject = s
      })
      .catch(() => onError('No se pudo abrir la cámara. Revisa el permiso del navegador o elige una imagen.'))
    return () => {
      activo = false
      flujo?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <>
      <video ref={video} className="foto-perfil-vista foto-perfil-espejo" autoPlay playsInline muted />
      <div className="enlaces-fila">
        <button
          type="button"
          className="btn btn-tinta"
          onClick={() => {
            const v = video.current
            if (v && v.videoWidth) onFoto(recortar(v, v.videoWidth, v.videoHeight))
          }}
        >
          Tomar foto
        </button>
        <button type="button" className="btn btn-fantasma" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </>
  )
}
