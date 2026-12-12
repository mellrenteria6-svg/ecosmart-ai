export const DOMINIOS_FICTICIOS = ['universidad.edu.ec', 'muestra.eco.smart.com']
export const CORREOS_FICTICIOS = ['sofia.andrade@ecotec.edu.ec', 'marco.villamar@recolector.eco.smart.com', 'fruta.fresca@aliado.eco.smart.com']

export function esCorreoFicticio(correo: string) {
  const c = correo.trim().toLowerCase()
  return CORREOS_FICTICIOS.includes(c) || DOMINIOS_FICTICIOS.some((d) => c.endsWith('@' + d))
}
