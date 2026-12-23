---
prefix: CLI
name: Clientes
surfaces: [Gestor interno]
covers: Listado, alta y edición de clientes («actores» en el gestor), su estado derivado de sus proyectos y la consulta de sus proyectos
entities: [Cliente, Proyecto]
last_requirement: CLI-14
last_failure: CLI-E16
---

# CLI — Clientes

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| CLI-01 | El gestor muestra a los clientes como «Actores». La pantalla «Actores» lista todos los clientes, cada uno con su estado, su nombre, el acceso a su detalle y el lápiz de edición, con la acción «Nuevo actor» | U-01, U-02 | #134 |
| CLI-02 | El estado de un actor no se guarda: es «Activo» si tiene al menos un proyecto en estado `activo` o `analisis`, e «Inactivo» si no | — | initial |
| CLI-03 | La lista se filtra por búsqueda («Buscar actor»: el texto aparece en el nombre o en la descripción, sin distinguir mayúsculas), por estado (Todos, Activo, Inactivo) y se ordena por «Activos primero (A-Z)» (por defecto: activos primero y después por nombre), «Más recientes», «Más antiguos», «Nombre (A-Z)» o «Nombre (Z-A)». Filtro y orden se aplican en el navegador sobre la lista completa | U-01, U-02 | initial |
| CLI-04 | Al pie de la lista se ve «{desde}–{hasta} de {total} actores», el paginador y 10, 25 o 50 por página (por defecto 25), sobre la lista ya filtrada y ordenada en el navegador. Sin resultados muestra «No hay actores que coincidan con estos filtros.» (con filtros) o «Todavía no hay actores.» con «Nuevo actor» (sin filtros) | U-01, U-02 | #786 |
| CLI-06 | «Nuevo actor» abre un diálogo sobre «Actores» que pide nombre (obligatorio) y descripción (opcional, admite markdown), con «Cancelar» y «Crear actor». Guarda ambos sin espacios en los extremos, muestra «Actor creado con éxito» y cierra el diálogo | U-01, U-02 | #134 |
| CLI-07 | «Editar actor» (lápiz de cada actor, o «Editar» en su detalle) abre el mismo diálogo con nombre y descripción cargados y guarda con «Guardar cambios»; solo envía si algo cambió. Muestra «Actor actualizado con éxito» y cierra el diálogo | U-01, U-02 | #134 |
| CLI-08 | La edición es parcial: un campo ausente queda como estaba. La descripción puede vaciarse; el nombre no admite quedar nulo | — | initial |
| CLI-09 | El listado de clientes trae todos los clientes, ordenados por nombre, cada uno con sus proyectos completos; el detalle de un cliente trae el cliente con sus proyectos. Las dos lecturas exigen rol `user` o `admin` | U-01, U-02 | #627 |
| CLI-10 | Los proyectos de un cliente se pueden pedir filtrando por uno o varios estados de proyecto separados por coma, con página y límite de hasta 30 por página; sin límite trae hasta 200. Exige rol `user` o `admin` | U-01, U-02 | initial |
| CLI-11 | Crear y editar clientes lo pueden hacer las identidades con rol `admin` o `user`: lo exige la api antes de validar, y core lo decide además con los roles de la persona | U-01, U-02 | #629 |
| CLI-12 | El alta responde 201 con el cliente creado; la edición responde 200 `client_updated` «Client Updated» | U-01, U-02 | initial |
| CLI-13 | Los clientes no se dan de baja: no existe una operación para eliminarlos | — | initial |
| CLI-14 | El detalle de un actor muestra su estado (CLI-02), la cantidad de proyectos activos y de requisitos abiertos, las acciones «Editar» y «Nuevo proyecto» (abre el formulario de proyecto con ese cliente elegido), sus proyectos con nombre, estado, inicio y cierre estimado en las pestañas «Activos» y «Todos», los requisitos abiertos (estados `analisis` a `revision`) de sus proyectos con ID, título, proyecto, estado y responsable y «Ver en Requisitos», que abre «Requisitos» filtrado por ese actor, su descripción (markdown, o «Este actor todavía no tiene descripción.») y, si el módulo de documentación está instalado, sus documentos con «Ver todos», que abre «Documentación» filtrada por ese cliente | U-01, U-02 | #134 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| CLI-E1 | «Crear actor» o «Guardar cambios» sin haber cambiado nada | «No hay cambios para guardar» | initial |
| CLI-E2 | «Crear actor» o «Editar actor» con el nombre vacío | «El nombre es obligatorio» | initial |
| CLI-E3 | Alta sin nombre, o alta o edición con un campo que no es nombre ni descripción | 400 `invalid_fields` «Invalid field - {mensaje de validación}» | initial |
| CLI-E4 | Detalle de un cliente que no existe | 400 `client_not_found` «Client not found» | initial |
| CLI-E5 | Detalle o edición de un cliente con un id no numérico | 500 `internal_error` «Internal error» | initial |
| CLI-E6 | Edición de un cliente que no existe | 400 `client_not_found` «Client not found» | initial |
| CLI-E7 | Alta o edición de un cliente pedida sin rol `admin` ni `user` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar el cuerpo o buscar el cliente | #629 |
| CLI-E8 | Proyectos de un cliente pedidos sin rol `user` ni `admin` | 403 `access_denied` «Access denied» | initial |
| CLI-E9 | Proyectos de un cliente con un id que no es entero | 400 `invalid_fields` «Invalid field - clientId must be an integer» | initial |
| CLI-E10 | Proyectos de un cliente que no existe | 404 `client_not_found` «Client not found» | initial |
| CLI-E11 | Alta o edición sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | initial |
| CLI-E12 | La api rechaza el alta o la edición | Aviso con el mensaje del error o, sin mensaje, «Hubo un error al crear el actor» / «Hubo un error al editar el actor» | initial |
| CLI-E13 | Falla la lectura del actor al abrir «Editar actor» | el diálogo queda en «Cargando...» sin salir | #134 |
| CLI-E14 | Falla inesperada al leer los clientes o sus proyectos, o al ejecutar el alta o la edición en core (por ejemplo, la base no responde) | 500 `internal_error` «Internal error» | initial |
| CLI-E15 | Listado o detalle de clientes pedido sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar el id o buscar el cliente | #627 |
| CLI-E16 | Se abre el detalle de un actor que no existe | el gestor muestra la página de dirección inexistente (ACC-21) | #134 |

## Examples
- CLI-02: un actor con un proyecto `finalizado` y otro `analisis` es «Activo»; uno con proyectos `inactivo` y `cancelado`, o sin proyectos, es «Inactivo».
- CLI-03: con «Activos primero (A-Z)», «Zeta» (activo) aparece antes que «Alfa» (inactivo).
