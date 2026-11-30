---
flow: subida-de-archivos
requirements: [ARC-01, ARC-02, ARC-03, ARC-04, ARC-05, ARC-06, ARC-07, ARC-26, ARC-27, ARC-28, ARC-29, ARC-33, ARC-E18, GAR-37, CON-09]
modules: [api.files, api.portal, core.files, core.settings]
---

# Subida de archivos con link firmado

Quien va a adjuntar un archivo pide primero un permiso de subida; core registra el archivo como pendiente y firma un link, y el navegador sube los bytes directo al almacenamiento. El archivo queda sin vincular hasta que una operación lo vincula (ver vinculacion-de-archivos).

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | web / opus-web | El gestor solo rechaza un archivo vacío; el portal rechaza además por tamaño y extensión con su propia lista. Si el navegador no informa el tipo MIME, los dos lo deducen de la extensión (`.md` → `text/markdown`); con una extensión desconocida mandan el tipo vacío | — | ARC-26, ARC-27, ARC-33 |
| 2 | web / opus-web → api.files | Pide el permiso con nombre, tipo MIME, tamaño y checksum opcional, sin mencionar la entidad (el gestor desde el servidor; el portal por su proxy) | `POST /attachments`, `POST /opus/attachments` | ARC-01, ARC-02, ARC-E1 |
| 3 | api.files → core.files | Por la ruta del gestor (`POST /attachments`) la api exige rol `user` o `admin` antes de validar, y sin él responde 403 (ARC-E17): un usuario de cliente sube por la del portal (`POST /opus/attachments`), que no chequea rol. Valida la forma, pone como quien sube al usuario del token y publica con el sobre de identidad; con sobre, también `external-user` tiene este comando | `files.request-upload` | CON-09, ARC-E17 |
| 4 | core.files → core.settings | Lee el tamaño máximo, las extensiones y los tipos MIME permitidos y la vigencia del link de subida; sin configuración usa los valores de fábrica (sin SVG, con Markdown) | `system_settings` | ARC-04, ARC-06 |
| 5 | core.files | Rechaza si el tamaño declarado supera el máximo o si la extensión o el tipo MIME no están permitidos | — | ARC-04, ARC-05, ARC-E2, ARC-E3 |
| 6 | core.files | Decide la ubicación del objeto, crea el archivo `pending`, activo, a nombre de quien sube, y firma un `PUT` con el tamaño declarado y el tipo MIME como cabeceras firmadas, sin llamar al almacenamiento; falta de configuración del almacenamiento termina en error interno | `files` | ARC-02, ARC-05, ARC-07, ARC-E4, GAR-37 |
| 7 | core.files → api.files → navegador | Responde id, link de subida y vigencia; la api responde 201 sin releer la base | `files.id` → `fileIds` de la operación que vincula | ARC-01 |
| 8 | navegador → almacenamiento S3 | Sube los bytes con `PUT` al link firmado, con el tipo MIME declarado, sin pasar por la api ni por el bus; el almacenamiento rechaza un `PUT` de otro tamaño (403), sin tamaño (411) o de otro tipo (403), y no guarda nada | — | ARC-03, ARC-05, ARC-E18, GAR-37 |
| 9 | navegador | Si el `PUT` responde 403 el gestor informa que el link venció y permite reintentar | — | ARC-28 |
| 10 | core.files | Si el archivo nunca se vincula queda `pending` para siempre: nada lo borra | `files` | ARC-29 |
