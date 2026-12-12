# Diagramas entidad-relación de EcoSmart AI

Generados desde la base de datos real (PostgreSQL 18, migraciones 002–011): 24 tablas y 34 relaciones.

| Archivo | Para qué |
|---|---|
| `er-principal.png` | **Para el cuerpo del informe.** Núcleo del sistema: reciclaje, validación, EcoPoints y canjes (13 tablas). |
| `er-soporte.png` | Cuentas, acceso, configuración y notificaciones (13 tablas). |
| `er-completo.png` | Anexo: todas las tablas con todas sus columnas. |
| `er-simplificado.png` | Todas las tablas, solo con llaves y columnas clave. |
| `*.mmd` | Código Mermaid de cada diagrama: se puede editar en <https://mermaid.live>. |
| `*.svg` | Las mismas imágenes en formato vectorial (no pierden calidad al ampliar). |

## Leyenda

- **PK**: llave primaria. **FK**: llave foránea (apunta a otra tabla). **UK**: valor único.
- `||` (dos rayas): exactamente uno. `|o` (raya y círculo): cero o uno.
- `o{` (círculo y pata de gallo): cero o muchos.
- El texto sobre cada línea es la columna que hace la relación.

## Qué guarda cada tabla

**Núcleo**

| Tabla | Qué guarda |
|---|---|
| `institucion` | Universidades del programa (para el EcoRanking) y el grupo "Invitados" para quien no pertenece a ninguna. |
| `usuario` | Cuentas: estudiante, recolector, aliado o administrador, con su universidad. La administración crea el correo y la persona lo activa eligiendo su contraseña. |
| `punto_reciclaje` | Puntos del campus, con su código QR y su estado. |
| `categoria_residuo` | Materiales (PET, papel y cartón, vidrio, latas, Tetra Pak, otros plásticos). |
| `categoria_version` | Historial de tarifas por material: cada reciclaje guarda la tarifa vigente al registrarse. |
| `punto_categoria` | Qué materiales acepta cada punto (relación muchos a muchos). |
| `asignacion_recolector` | Qué recolector atiende qué punto, con vigencia y horario. |
| `reciclaje` | Cada registro: foto, categoría propuesta por la IA, confianza, cantidad y estado. |
| `lote_validacion` | Lotes que cierra el recolector al validar o rechazar registros. |
| `movimiento_puntos` | Libro inmutable de EcoPoints (ganados, canjeados, devueltos, ajustes): el saldo se calcula de aquí. |
| `recompensa` | Catálogo de premios, con costo, stock, vigencia y aliado responsable. |
| `canje` | Canjes de los estudiantes, con código único, vencimiento y entrega. |
| `alerta_fraude` | Alertas antifraude (fotos repetidas, ráfagas de registros) y cómo se resolvieron. |

**Soporte**

| Tabla | Qué guarda |
|---|---|
| `institucion_dominio` | Dominios de correo de cada universidad (por ejemplo `espol.edu.ec`). |
| `dominio_interno` | Dominio de correo de cada rol para las cuentas que crea la administración. |
| `campus` / `configuracion` | El campus del piloto y sus parámetros (tope diario, umbral de la IA, retención de fotos…). |
| `sesion` | Sesiones abiertas (solo se guarda la huella del token). |
| `token` | Códigos de un solo uso, como el de cambio de contraseña. |
| `equipo_confianza` | Equipos recordados para el segundo factor (en desuso desde que se retiró ese código). |
| `suscripcion_push` | Dispositivos que aceptaron avisos push. |
| `notificacion` | Avisos dentro de la aplicación. |
| `correo_simulado` | Correos enviados y su estado de envío (también la bandeja de demostración). |
| `auditoria` | Registro inmutable de acciones sensibles. |

Además hay 5 vistas para reportes (`v_saldo_usuario`, `v_ecoranking_mes`, `v_ranking_universidades`,
`v_material_por_categoria`, `v_fotos_por_vencer`) que no son tablas y no aparecen en el diagrama.

# Diagramas de componentes

Un diagrama por módulo (`componentes-1` a `componentes-10`, 20 componentes en total), cada uno con tres vistas:
**General / Resumido** (círculo = interfaz que el componente ofrece, semicírculo = interfaz que necesita),
**Detallado / Ampliado** (las operaciones de cada interfaz) y **Consolidado** (todo dentro del componente).

Para regenerarlos: `node docs/diagramas/generar-componentes.mjs docs/diagramas .`
