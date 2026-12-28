---
prefix: PRY
name: Proyectos
surfaces: [Gestor interno]
covers: Listado con filtros, alta, edición y detalle de proyectos con su cliente, estado, tipo, fechas y propiedades
entities: [Proyecto, Cliente, Usuario, Permiso de proyecto]
last_requirement: PRY-20
last_failure: PRY-E14
---

# PRY — Proyectos

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| PRY-01 | La pantalla «Proyectos» muestra una tabla con una fila por proyecto (nombre y código, actor, tipo, estado, prioridad, inicio, cierre estimado —en rojo si es anterior al día actual en la **zona horaria del equipo**— y descripción cortada) y la acción «Nuevo proyecto». Sus filtros rápidos son «Activos» (Estado: Activo; por defecto), «En análisis» (Estado: En análisis) e «Internos» (Estado: En análisis y Activo · Tipo: Interno); el filtro clave es Actor; el buscador («Buscar proyecto») busca el texto en el nombre o la descripción, sin distinguir mayúsculas; el panel tiene Estado (En análisis, Activo, Inactivo, Finalizado, Cancelado) y Tipo (Interno, Comercial, Investigación, Propuesta); ordena por «Más recientes» (por defecto) o «Más antiguos» según la fecha de inicio, «Nombre (A–Z)» o «Cierre estimado» (el más próximo primero, sin fecha al final). Cada fila abre el detalle del proyecto | U-01, U-02 | #798 |
| PRY-02 | Sin resultados, «Proyectos» muestra «Ningún proyecto coincide» con «Limpiar filtros y búsqueda» (LIS-08) si hay filtros o búsqueda, y si no «Todavía no hay proyectos.» con «Nuevo proyecto» | U-01, U-02 | #786 |
| PRY-03 | El listado de proyectos acepta búsqueda (el texto en el nombre o la descripción, sin distinguir mayúsculas), cliente, uno o varios tipos y uno o varios estados separados por coma, orden por cualquier campo (con `-` delante, descendente; por defecto, más recientes por fecha de creación), página, límite y conteo (`count=true` devuelve solo la cantidad de proyectos que cumplen los filtros). Cada proyecto trae su creador (id, nombre, email) y su cliente (id, nombre) o nulo; las propiedades sin valor vienen como texto vacío | U-01, U-02 | #786 |
| PRY-04 | El límite del listado de proyectos vale solo entre 1 y 50; sin límite el listado trae hasta 200 proyectos. El gestor envía el tamaño de página elegido | — | #786 |
| PRY-05 | El listado y el detalle de proyectos exigen rol `user` o `admin`. El detalle trae el proyecto con su creador (id, nombre, email, tipo de identidad) y su cliente completo | U-01, U-02 | #627 |
| PRY-06 | «Nuevo proyecto» abre el formulario de proyecto, el mismo de «Editar», con las secciones «Datos del proyecto», «Enlaces» y «Propiedades personalizadas». Pide Nombre, Fecha de inicio, Código, Descripción y Tipo (obligatorios) y Estado (por omisión «En análisis»), Fecha de cierre estimada, Cliente, Documentación, Mattermost, Board de Tareas, Diseño y pares clave/valor libres (opcionales). «Cancelar» vuelve sin guardar; al guardar muestra «Proyecto creado con éxito» y abre el detalle del proyecto | U-01, U-02 | #134 |
| PRY-07 | El creador del proyecto es la persona que lo crea | — | initial |
| PRY-08 | Cuando el alta no trae estado, tipo o fecha de inicio, el proyecto nace en `analisis`, de tipo `comercial` y con la fecha de inicio en el día actual de la **zona horaria del equipo** | — | #798 |
| PRY-09 | Los estados de un proyecto son `analisis`, `activo`, `inactivo`, `finalizado` y `cancelado`, y cualquiera puede pasar a cualquier otro. Los tipos son `interno`, `comercial`, `investigacion` y `propuesta` | — | initial |
| PRY-10 | Las propiedades de un proyecto son `documentacion`, `diseño` y `board_de_tareas`, que deben ser URL o quedar vacías, y `mattermost_group_name`, texto libre. Al editarlas se reemplaza el conjunto completo | — | initial |
| PRY-11 | «Editar» abre el formulario de proyecto con «Estado» y envía todos los campos. «Cancelar» vuelve al detalle sin guardar; al guardar muestra «Proyecto editado con éxito» y vuelve al detalle | U-01, U-02 | #134 |
| PRY-12 | Al editar sin fecha de cierre estimada, la fecha de cierre queda vacía. Al quitar el cliente desde el formulario de edición, el proyecto conserva el cliente que tenía | U-01, U-02 | initial |
| PRY-13 | El detalle del proyecto muestra en la cabecera nombre, estado, tipo, actor, código, «Desde» (fecha de inicio) y la descripción (markdown, desplegable si es larga), con «Editar» y «Nuevo requisito» en ese proyecto; las métricas de requisitos abiertos (con la cantidad por estado), tareas activas, tareas finalizadas y documentos; Requisitos, con las pestañas «Abiertos» (`analisis` a `revision`), «Resueltos», «Cancelados» y «Todos» con su cantidad, 5 por página, ID, título, estado, tipo, prioridad y responsable o «Sin asignar», y «Ver en Requisitos», que abre «Requisitos» filtrado por ese proyecto; Tareas, con una pestaña por estado y su cantidad (Activas, Backlog, En revisión, Finalizadas, Canceladas; abre en Activas), 5 por página y la acción «Nueva tarea» en ese proyecto; Información general (Código, Actor o «Sin definir», Tipo, Estado, Inicio, Cierre estimado o «Sin definir», Creado por); Enlaces (Documentación, Mattermost, Board de tareas, Diseño, o «Sin definir»), las demás propiedades si las hay, Documentación y Archivos adjuntos | U-01, U-02 | #134 |
| PRY-14 | Crear y editar proyectos lo pueden hacer las identidades con rol `admin` o `user`: lo exige la api antes de validar, y core lo decide además con los roles de la persona | U-01, U-02 | #629 |
| PRY-15 | El alta responde 201 con el proyecto creado; la edición responde 200 `project_updated` «Project Updated» | U-01, U-02 | initial |
| PRY-16 | Los proyectos no se dan de baja: no existe una operación para eliminarlos | — | initial |
| PRY-17 | El permiso de un usuario sobre un proyecto existe como dato y define qué proyectos ve un usuario de cliente; ninguna pantalla, operación de la api ni comando lo crea o lo quita | — | initial |
| PRY-18 | Los conteos del listado de proyectos reciben sus mismos filtros y devuelven la cantidad de proyectos de cada estado y de cada tipo, cada grupo calculado con los demás filtros y la búsqueda. Exigen rol `user` o `admin` como el listado (PRY-E14) | U-01, U-02 | #786 |
| PRY-19 | El listado de proyectos acepta `mine=true`: trae solo los proyectos en los que participa la persona vinculada a quien ingresó (PER-02); sin persona vinculada, ninguno. «Mis proyectos activos» de «Documentación» lo pide con el estado `activo` (DOC-04) | U-01, U-02 | #786 |
| PRY-20 | La fecha de inicio y la fecha de cierre estimada de un proyecto son días de calendario: el día elegido en el formulario, o enviado por la api o el bus, es el que se guarda y el que se ve en «Proyectos», el detalle y el formulario del proyecto y el detalle del actor, sin importar la zona horaria del navegador ni del servidor. De un valor con hora se toma su día en UTC | — | #798 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| PRY-E1 | «Nuevo Proyecto» o «Editar» con algún campo obligatorio vacío | «Hay campos obligatorios sin completar» | initial |
| PRY-E2 | Alta sin nombre, código, estado, tipo, descripción o fecha de inicio; edición sin alguno de esos campos; o un campo con formato inválido | 400 `invalid_fields` «Invalid field - {mensaje de validación}» | initial |
| PRY-E3 | Alta con un par clave/valor libre | 400 `invalid_fields` «Invalid field - "keyValuePairs.{clave}" is not allowed» | initial |
| PRY-E4 | Edición con un par clave/valor libre, con una propiedad de URL que no es URL, o con un estado o tipo fuera de la lista | 400 `invalid_fields` con el mensaje de validación de core | initial |
| PRY-E5 | Alta o edición con un cliente que no existe | 400 `client_not_found` «Client not found» | initial |
| PRY-E6 | Detalle o edición de un proyecto que no existe | 400 `project_not_found` «Project not found» | initial |
| PRY-E7 | Listado o conteos de proyectos con un tipo o un estado fuera de la lista, un cliente que no es un entero, un límite fuera de 1 a 50 o una búsqueda de más de 1000 caracteres | 400 `invalid_fields` «Invalid field - {mensaje de validación}» | #786 |
| PRY-E8 | Listado ordenado por un campo que no existe, o detalle o edición con un id no numérico | 500 `internal_error` «Internal error» | initial |
| PRY-E9 | Alta o edición de un proyecto pedida sin rol `admin` ni `user` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar el cuerpo o buscar el proyecto | #629 |
| PRY-E10 | Alta o edición sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | initial |
| PRY-E11 | La api rechaza el alta o la edición | «Hubo un error al crear el proyecto» / «Hubo un error al editar el proyecto»; el listado que falla muestra el mensaje del error | initial |
| PRY-E12 | Falla la lectura del proyecto al abrir el detalle | La pantalla queda en «Cargando...» sin salir | initial |
| PRY-E13 | Falla inesperada al leer los proyectos, o al ejecutar el alta o la edición en core (por ejemplo, la base no responde) | 500 `internal_error` «Internal error» | initial |
| PRY-E14 | Listado o detalle de proyectos pedido sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar los parámetros o buscar el proyecto | #627 |

## Examples
- PRY-04: `limit=20` trae hasta 20 proyectos; sin `limit`, hasta 200; `limit=50` trae hasta 50 y `limit=51` responde 400.
- PRY-12: un proyecto con cliente «ACME» editado con el campo Cliente vacío sigue con «ACME»; editado sin fecha de cierre estimada, queda «Sin definir».
- PRY-20: elegido el 02/03/2026 como inicio, se guarda `2026-03-02T00:00:00.000Z` y todas las personas ven 02/03/2026, en Buenos Aires o en Tokio; enviado `2026-03-02T22:30:00-03:00` por la api o el bus, el día es el 03/03/2026 (su día en UTC).
