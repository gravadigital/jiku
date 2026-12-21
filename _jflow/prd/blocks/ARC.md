---
prefix: ARC
name: Archivos y adjuntos
surfaces: [Gestor interno, Portal de clientes]
covers: Subir archivos directo al almacenamiento con un link firmado, vincularlos a proyectos, requisitos, tareas y comentarios, verlos, descargarlos y desvincularlos
entities: [Archivo, Adjunto, Configuración del sistema, Requisito, Actividad de requisito, Tarea, Actividad de tarea, Proyecto, Permiso de proyecto, Usuario]
last_requirement: ARC-35
last_failure: ARC-E19
---

# ARC — Archivos y adjuntos

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| ARC-01 | Quien sube un archivo pide primero un permiso de subida con nombre (hasta 255 caracteres), tipo MIME (hasta 100), tamaño en bytes (al menos 1) y, opcional, un checksum; recibe 201 con el id del archivo, un link firmado de subida y su vigencia en segundos | U-01, U-02, U-03 | initial |
| ARC-02 | El archivo se crea en estado de bytes `pending`, activo, a nombre de quien lo pidió, sin estar vinculado a ninguna entidad. Pedir el permiso nunca menciona la entidad a la que se va a adjuntar | — | initial |
| ARC-03 | Los bytes van del navegador directo al almacenamiento con un `PUT` al link firmado: no pasan por la api ni por el bus. El link vale **vigencia del link de subida** | U-01, U-02, U-03 | initial |
| ARC-04 | Se acepta un archivo si su tamaño declarado no supera el **tamaño máximo de archivo**, su extensión (sin distinguir mayúsculas) está en las **extensiones de archivo permitidas** y su tipo MIME está en los **tipos MIME permitidos**; los dos chequeos son obligatorios. Los valores se leen de la configuración del sistema y, sin ella, se usan los de fábrica | — | initial |
| ARC-05 | El tamaño declarado al pedir el permiso se controla contra el **tamaño máximo de archivo**, y el link firma ese tamaño además del tipo MIME: el almacenamiento solo acepta un `PUT` de exactamente los bytes declarados | — | #631 |
| ARC-06 | Las extensiones y tipos permitidos de fábrica no incluyen `.svg` / `image/svg+xml` e incluyen `.md` / `text/markdown`. En una instalación existente, la configuración ya cargada pierde `.svg` e `image/svg+xml` y gana `.md` y `text/markdown`, sin cambiar el resto de lo configurado | — | #631 |
| ARC-07 | La ubicación del objeto la decide el sistema: `{prefijo}/f/{uuid}{extensión}`, sin la entidad ni el nombre original; el nombre original se guarda aparte. El checksum se guarda tal como lo declara el cliente, sin verificarlo | — | initial |
| ARC-08 | Un archivo se vincula a una entidad al crear o editar esa entidad, o al crear o editar un comentario, mandando sus ids en `fileIds`. Cada operación vincula hasta **máximo de archivos por operación** archivos nuevos: en una edición, los archivos que ya estaban vinculados y se mantienen no cuentan para ese máximo. El vínculo se crea en la misma transacción que la entidad: si algo falla, no queda ni la entidad ni el vínculo | U-01, U-02, U-03 | #134 |
| ARC-09 | Solo se vinculan archivos subidos por quien hace la operación, existentes y activos; un id repetido se vincula una vez | — | initial |
| ARC-10 | Al vincular, el archivo pasa a estado de bytes `uploaded` sin comprobar que el objeto exista en el almacenamiento | — | initial |
| ARC-11 | Al editar una entidad o comentario, `fileIds` es el conjunto completo que debe quedar vinculado: los nuevos se vinculan, los que faltan se desvinculan, `[]` desvincula todos y si no viene no se toca nada | — | initial |
| ARC-12 | Desvincular borra el vínculo y nunca el archivo: el archivo puede seguir vinculado a otras entidades y su objeto queda en el almacenamiento | — | initial |
| ARC-13 | Los archivos se vinculan a proyectos, requisitos, comentarios de requisito, tareas y comentarios de tarea. Los tipos de entidad `stage`, `comment` y los terminados en `_draft` existen en el modelo pero ninguna operación crea vínculos de esos tipos | — | #134 |
| ARC-14 | En el gestor, los archivos se insertan en la descripción o el comentario como `[file:N]` (o `![file:N]` si es imagen) y al guardar se mandan los `fileIds` que el texto referencia; el texto también reconoce `[attach:N]` (id de vínculo) | U-01, U-02 | initial |
| ARC-15 | El detalle de un proyecto muestra «Archivos adjuntos» con sus vínculos de tipo `project` y, para `admin` y `user`, «Subir» y una zona para soltar archivos: el archivo subido queda vinculado al proyecto y aparece en la lista | U-01, U-02 | #134 |
| ARC-16 | La lista de adjuntos de una entidad (`entityType` y `entityId` obligatorios) devuelve sus vínculos activos, del más nuevo al más viejo, con nombre, tamaño, tipo MIME, ubicación en el almacenamiento, estado de bytes y quién lo subió (id, nombre, email). El gestor los muestra de a 3 con «Ver más» | U-01, U-02, U-03 | initial |
| ARC-17 | Un adjunto se consulta por su id de vínculo con los mismos datos | U-01, U-02, U-03 | initial |
| ARC-18 | Ver un adjunto redirige (302) a un link firmado de lectura que lo muestra en el navegador (`inline`) si su tipo MIME está en los **tipos que se ven en el navegador**, y que lo baja (`attachment`) si no; descargarlo redirige siempre a uno que lo baja. El link vale **vigencia del link de descarga**. La respuesta lleva el tipo MIME, `X-Content-Type-Options: nosniff` y, en `HEAD`, el tamaño | U-01, U-02, U-03 | #631 |
| ARC-19 | Un archivo también se ve por su id de archivo (`[file:N]`), en el navegador y con el mismo redirect | U-01, U-02, U-03 | initial |
| ARC-20 | Para un usuario interno (`admin` o `user`), ver, listar y descargar adjuntos no tiene más chequeo que estar autenticado; ver un archivo por id alcanza para cualquier archivo activo, vinculado o no | — | initial |
| ARC-21 | Para un `external-user`, ver, listar y descargar adjuntos exige permiso sobre el proyecto de la entidad y que la entidad sea el proyecto, un requisito `public` o un comentario `public` de un requisito `public`. No alcanza los adjuntos de requisitos o comentarios `internal`, de tareas, de comentarios de tareas ni de los demás tipos de vínculo | U-03 | #628 |
| ARC-22 | Para un `external-user`, ver un archivo por id exige que alguno de sus vínculos sea de una entidad que alcanza según ARC-21, o, si el archivo no tiene vínculos, haberlo subido él | U-03 | #628 |
| ARC-23 | El Portal de clientes ve adjuntos por una ruta propia (`/api/opus/attachments/{id}/preview`) que exige rol `user` o `external-user` y el mismo chequeo por entidad | U-02, U-03 | initial |
| ARC-24 | Desvincular un adjunto (por id de vínculo) responde 200 `attachment_unlinked` "Archivo desvinculado". En un adjunto de tarea puede hacerlo un `admin`, quien tiene permiso sobre el proyecto, el creador de la tarea o un responsable; en los demás tipos, cualquier usuario interno | U-01, U-02 | initial |
| ARC-25 | El gestor ofrece desvincular adjuntos de tareas al `admin`, al creador o a un responsable de la tarea, y los demás a `admin` y `user` | U-01, U-02 | initial |
| ARC-26 | Desde el Portal de clientes un `external-user` pide permisos de subida y vincula archivos a los requisitos y comentarios que crea; el selector de archivos del portal ofrece solo las extensiones jpg, jpeg, png, gif, webp, pdf, doc, docx, xls, xlsx, txt, csv y md, y el portal rechaza antes de pedir el permiso un archivo de más de 10 MiB («El archivo supera el tamaño máximo permitido») o con otra extensión, como ppt o pptx («Ese tipo de archivo no está permitido») | U-03 | #706 |
| ARC-27 | El gestor solo rechaza en el navegador un archivo vacío: «El archivo "{nombre}" está vacío»; tipo y tamaño los decide el servidor. Traduce `file_not_owned` a «No podés adjuntar un archivo que subió otra persona», `file_too_large` a «El archivo supera el tamaño máximo permitido» y `file_type_not_allowed` a «Ese tipo de archivo no está permitido» | U-01, U-02 | initial |
| ARC-28 | Si el `PUT` al almacenamiento responde 403, el gestor informa «La URL de subida venció. Volvé a intentarlo.»; ante otro error, «Hubo un error al subir el archivo» o «Error de red al subir el archivo», y permite reintentar los que fallaron | U-01, U-02 | initial |
| ARC-29 | Nada borra archivos: un archivo `pending` nunca vinculado, o desvinculado de todo, queda para siempre en la base y en el almacenamiento | — | initial |
| ARC-30 | Un archivo vinculado cuyo `PUT` nunca se hizo entrega igual un link firmado de lectura; el error aparece recién al abrir el link | — | initial |
| ARC-31 | El permiso de lectura que se pide por el bus aplica la misma regla: un pedido `inline` de un archivo cuyo tipo no está en los **tipos que se ven en el navegador** (por ejemplo, un SVG subido antes de este cambio) se firma como `attachment`, sin error | U-04 | #631 |
| ARC-32 | Los archivos de texto que se ven en el navegador (txt, csv, md) se muestran como texto en UTF-8 | — | #631 |
| ARC-33 | Cuando el navegador no informa el tipo MIME de un archivo, el gestor y el portal lo deducen de su extensión antes de pedir el permiso de subida (`.md` → `text/markdown`); si la extensión no es conocida, mandan el tipo vacío y el servidor lo rechaza como hoy (ARC-E1) | U-01, U-02, U-03 | #631 |
| ARC-34 | El detalle de un requisito y el de una tarea muestran el panel «Adjuntos» con los vínculos activos de la entidad: miniatura de las imágenes y fila por tipo de archivo (nombre, tamaño, quién lo subió y fecha), descargar al pasar el mouse y quitar a quien puede desvincular (ARC-25); una imagen se abre en una vista previa. «Adjuntar», o soltar archivos sobre el detalle (un aviso cubre el detalle mientras se arrastra), sube los archivos y los vincula a la entidad | U-01, U-02 | #134 |
| ARC-35 | Un `admin` o `user` vincula a un proyecto archivos que subió él mismo; los archivos ya vinculados al proyecto no se duplican. Responde con los vínculos creados. Los archivos inexistentes, no activos o subidos por otra persona se rechazan como al vincularlos a un requisito (ARC-E5, ARC-E6, ARC-E7) | U-01, U-02 | #134 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| ARC-E1 | Falta nombre, tipo MIME o tamaño en el permiso de subida, o no cumplen su formato | 400 `invalid_fields` "Invalid field - {detalle}" | initial |
| ARC-E2 | El tamaño declarado supera el **tamaño máximo de archivo** | 400 `file_too_large` "El archivo supera el tamaño máximo permitido" | initial |
| ARC-E3 | La extensión o el tipo MIME no están permitidos | 400 `file_type_not_allowed` "Tipo de archivo no permitido" | initial |
| ARC-E4 | Falta la configuración del almacenamiento | 500 `internal_error` "Internal error" | initial |
| ARC-E5 | Algún archivo a vincular no existe | 400 `invalid_fields` "Alguno de los archivos no existe" | initial |
| ARC-E6 | Algún archivo a vincular no está activo | 400 `invalid_fields` "Alguno de los archivos ya no está disponible" | initial |
| ARC-E7 | Algún archivo a vincular lo subió otra persona | 403 `file_not_owned` "Solo se pueden vincular archivos subidos por uno mismo" | initial |
| ARC-E8 | Listar adjuntos sin `entityType` o sin `entityId` / con un `entityType` desconocido / con `entityId` no numérico | 400 `invalid_query` "entityType and entityId are required" / 400 `invalid_entity_type` "entityType must be one of: {tipos}" / 400 `invalid_entity_id` "entityId must be a valid integer" | initial |
| ARC-E9 | Id de vínculo o de archivo no numérico | 400 `invalid_id` "Attachment ID must be a valid integer" / "File ID must be a valid integer" | initial |
| ARC-E10 | El vínculo no existe | 404 `not_found` "Attachment not found" | initial |
| ARC-E11 | El archivo a ver no existe o no está activo | 404 `file_not_found` "Archivo no encontrado" | initial |
| ARC-E12 | Un `external-user` lista, consulta, ve o descarga un adjunto de una entidad sin permiso sobre su proyecto o que no alcanza según ARC-21 | 403 `access_denied` "You do not have permission to view attachments of this entity" / "…to view this attachment" / "…to preview this attachment" / "…to download this attachment" | #628 |
| ARC-E13 | Un `external-user` ve por id un archivo que no alcanza; un `admin` sin rol `user` usa la ruta de adjuntos del portal | 403 `access_denied` "No tenés permiso sobre esta entidad" / 403 `access_denied` "Access denied" | initial |
| ARC-E14 | Desvincular un adjunto de una entidad sin permiso sobre ella (usuario interno ajeno a la tarea) | 403 `access_denied` "No tenés permiso para desvincular este archivo" | #629 |
| ARC-E15 | Falla inesperada al listar, consultar, descargar, ver o desvincular un adjunto, al vincular archivos a un proyecto, o al pedir el permiso de subida (por ejemplo, la base no responde, o core devuelve un error interno) | 500 `internal_error` «Failed to list attachments» / «Failed to get attachment» / «Failed to download attachment» / «Failed to preview attachment» / «Failed to delete attachment», o «Internal error» si lo devuelve core o si falla la lectura de los vínculos recién creados | #134 |
| ARC-E16 | Permiso de subida, descarga, vista de un archivo, desvinculación o vínculo de archivos a un proyecto sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | #134 |
| ARC-E17 | Pedir un permiso de subida o desvincular un adjunto por las rutas del gestor sin rol `user` ni `admin` (por ejemplo, un `external-user`, que sube desde el portal según ARC-26) | 403 `access_denied` «Access denied», antes de validar el cuerpo o buscar el adjunto | #629 |
| ARC-E18 | El `PUT` al link de subida lleva un tamaño distinto del declarado, o no informa su tamaño | El almacenamiento lo rechaza y no guarda el objeto: 403 si el tamaño es distinto, 411 si no lo informa | #631 |
| ARC-E19 | Se vinculan archivos a un proyecto que no existe / sin rol `user` ni `admin` | 400 `project_not_found` «Proyecto no encontrado» / 403 `access_denied` «Access denied», antes de validar el cuerpo | #134 |

## Examples
- ARC-04: `informe.PDF` con `application/pdf` y 2 MB se acepta; `informe.pdf` declarado como `application/zip` se rechaza (ARC-E3); `foto.heic` con `image/jpeg` se rechaza por la extensión.
- ARC-05/ARC-E18: se pide permiso para `video.png` declarando 1 000 bytes y `image/png`; un `PUT` de 500 MB, o uno de 1 000 bytes con `Content-Type: image/jpeg`, responde 403 y no se guarda nada; el de exactamente 1 000 bytes de `image/png` se acepta.
- ARC-18/ARC-31: un `notas.md` se abre en el navegador como texto; un `logo.svg` subido antes de #631, o un `.xlsx`, se descarga aunque se pida verlo.
- ARC-09/ARC-E7: Ana sube el archivo 15 y Luis intenta adjuntarlo a su comentario: se rechaza y el comentario no se crea.
- ARC-11: el requisito 7 tiene vinculados los archivos 1 y 2; una edición con `fileIds: [2, 3]` deja 2 y 3 (1 se desvincula, el archivo 1 sigue existiendo); con `fileIds: []` no queda ninguno; sin `fileIds` siguen 1 y 2.
- ARC-21: un `external-user` con permiso sobre el proyecto 4 lista los adjuntos de un requisito `public` del proyecto 4 y los recibe; los de un requisito `internal` o de una tarea pública del mismo proyecto le responden 403 (ARC-E12).
- ARC-22: un `external-user` sube el archivo 20 y no lo vincula: puede verlo por id. Lo vincula a un comentario `public` de un requisito `public` del proyecto 4, sobre el que tiene permiso: lo sigue viendo; si el comentario fuera `internal`, o de una tarea, dejaría de verlo. Si pierde el permiso sobre el proyecto 4, deja de verlo aunque lo haya subido él, porque el archivo ya tiene vínculos.
