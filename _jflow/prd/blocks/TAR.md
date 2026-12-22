---
prefix: TAR
name: Tareas
surfaces: [Gestor interno]
covers: Alta, edición, estados, comentarios y actividad de las tareas de un proyecto, su listado y su detalle, y el resumen de tareas por proyecto de la api
entities: [Tarea, Actividad de tarea, Proyecto, Persona, Requisito, Horas trabajadas, Archivo, Adjunto]
last_requirement: TAR-38
last_failure: TAR-E19
---

# TAR — Tareas

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| TAR-01 | El equipo crea una tarea con título, estado, área, prioridad (número de 0 a 5), proyecto y lista de responsables obligatorios y, opcionales, descripción, fecha de inicio, fecha estimada de finalización, visibilidad y requisito vinculado. El creador queda registrado como el usuario que hizo la llamada. Responde 201 con la tarea y los `personIds` enviados | U-01, U-02 | #793 |
| TAR-02 | Los estados de una tarea son `backlog`, `activo`, `finalizado`, `cancelado` y `en_revision`; las áreas, `diseño`, `desarrollo`, `gestion` e `investigacion`; la visibilidad, `public` (por defecto) o `internal` | — | initial |
| TAR-03 | Los responsables se guardan en el orden recibido; el primero queda como líder. La api acepta una lista vacía; el formulario del gestor exige al menos uno | — | initial |
| TAR-04 | Una tarea se vincula a un requisito solo si el requisito es del mismo proyecto que la tarea; en la edición, `requirementId: null` la desvincula | — | initial |
| TAR-05 | La prioridad se guarda como el número recibido (0 a 5); 0 = sin prioridad, 1 = baja, 2 = media, 3 = alta, 4 y 5 = urgente | — | initial |
| TAR-06 | La pantalla «Nueva tarea» dice «Se crea en estado Backlog.» y crea las tareas en `backlog`; pide Título, Proyecto, Requisito (opcional), Responsables, Área, Prioridad, Visibilidad (por omisión Interno), Inicio (propuesto con el día actual en la **zona horaria del equipo**, se puede vaciar), Finalización estimada y Descripción. Crea una tarea por vez y llega con proyecto y requisito ya elegidos cuando se abre desde un requisito; ofrece proyectos en estado `activo` o `analisis` y los requisitos del proyecto elegido que no están `resuelto` ni `cancelado` (hasta 100). Avisa «Tarea creada con éxito» o «Error al crear la tarea» | U-01, U-02 | #793 |
| TAR-07 | El equipo edita una tarea mandando título, estado, área, prioridad y responsables (obligatorios) y, opcionales, descripción, fecha de inicio, fecha estimada, visibilidad y requisito vinculado. Responde 200 `objective_updated` "Objective Updated" | U-01, U-02 | #793 |
| TAR-08 | En la edición, una descripción o una fecha estimada que no vienen se guardan vacías | — | initial |
| TAR-09 | Si la edición trae responsables, los que no están en la lista se quitan y los de la lista quedan con el primero como líder | — | initial |
| TAR-10 | Las transiciones de estado son libres: cualquier estado es alcanzable desde cualquier otro | — | initial |
| TAR-11 | Al pasar una tarea a `finalizado` desde otro estado se registra la fecha de finalización (`finishedAt`); al salir de `finalizado` se borra. Una tarea creada directamente en `finalizado` queda sin fecha de finalización | — | initial |
| TAR-12 | Cada cambio real de título, descripción, estado, área, prioridad, fecha de inicio o fecha estimada deja una entrada en la actividad con valor anterior, nuevo y autor. Las de estado, título y descripción son públicas; las de área, prioridad, fecha de inicio y fecha estimada, internas. Un valor que queda vacío no deja entrada, salvo la fecha de inicio y la fecha estimada. Los cambios de responsables, visibilidad y requisito vinculado no dejan entrada | — | #793 |
| TAR-13 | La edición y el alta son atómicas: si falla la vinculación de archivos o un responsable, no queda ningún cambio | — | initial |
| TAR-14 | El equipo comenta una tarea con visibilidad `public` o `internal` (por defecto `internal`) y hasta **máximo de archivos por operación** archivos. Responde 201 con la entrada de actividad. El gestor avisa «Comentario agregado exitosamente» y rechaza un comentario vacío con «El comentario no puede estar vacío» | U-01, U-02 | initial |
| TAR-15 | El autor de un comentario lo edita (texto y conjunto completo de archivos); un `admin` edita el de cualquiera. Se registran fecha y autor de la edición; la visibilidad no cambia. Responde 200 `comment_updated` "Comment Updated". El gestor ofrece editar comentarios ajenos solo a `admin` | U-01, U-02 | initial |
| TAR-16 | El listado de tareas filtra por texto en el título (sin distinguir mayúsculas), uno o varios estados (separados por coma), área, responsable, proyecto y nombre de proyecto (contiene, sin distinguir mayúsculas); ordena por cualquier campo (`campo` ascendente, `-campo` descendente; por defecto `-createdAt`) | U-01, U-02 | initial |
| TAR-17 | El listado pagina con `page` y `limit`: un `limit` de 1 a 30 se respeta; uno mayor que 30, o ausente, devuelve hasta 200 tareas | — | initial |
| TAR-18 | Cada tarea del listado trae su proyecto, sus responsables con marca de líder, los minutos trabajados totales, los minutos agrupados por persona y el detalle de cada carga de horas | U-01, U-02 | initial |
| TAR-19 | Con `count` presente (cualquier valor, incluido `false`) el listado devuelve solo la cantidad de tareas que cumplen los filtros | U-01, U-02 | initial |
| TAR-20 | El filtro por responsable trae solo las tareas de esa persona y, en cada una, solo a esa persona entre los responsables; el parámetro `visibilityLevel` se acepta y se ignora | — | initial |
| TAR-21 | La pantalla «Tareas» muestra la tabla con filtros (área, responsable, proyecto, texto, estado; por defecto `activo`), orden `-createdAt` y 20 por página, y el botón «Nueva tarea» | U-01, U-02 | initial |
| TAR-22 | El detalle de una tarea trae proyecto, creador, toda la actividad (pública e interna) con su autor, responsables con marca de líder, las cargas de horas y los minutos trabajados totales | U-01, U-02 | initial |
| TAR-23 | El resumen de tareas por proyecto de la api lista los proyectos en estado `activo` o `analisis` que tienen tareas en `activo` o `en_revision`, por nombre de proyecto y, dentro de cada uno, por fecha estimada; con los minutos trabajados de cada tarea y los minutos totales y del mes calendario en curso, en la **zona horaria del equipo**, de cada proyecto. El gestor ya no tiene la pantalla «Tareas por proyecto» | U-01, U-02 | #134 |
| TAR-27 | Los archivos de una tarea y de sus comentarios se vinculan con `fileIds`: en el alta y al comentar se agregan; en la edición `fileIds` es el conjunto completo que debe quedar vinculado. El gestor arma ese conjunto con los archivos ya vinculados a la tarea (también los del panel «Adjuntos») y los referenciados en la descripción; un archivo solo se desvincula cuando se quita desde el panel | U-01, U-02 | #134 |
| TAR-28 | Toda operación de tareas del gestor exige rol `user` o `admin`: listar tareas, ver su detalle, ver el resumen de tareas por proyecto, crear, editar, comentar y editar un comentario | — | #134 |
| TAR-29 | El formulario de edición valida título, área, prioridad (0 a 5), responsables, proyecto, visibilidad y estado con «Este campo es requerido», «Elegí un proyecto», «Elegí un área», «Elegí un estado» y «* Campos incompletos»; avisa «Tarea editada con éxito» | U-01, U-02 | initial |
| TAR-30 | Cambiar estado, título, descripción o responsables de una tarea, y comentarla, publica el evento de dominio correspondiente (detalle en CON) | — | initial |
| TAR-31 | No se crea una tarea en un requisito `resuelto` o `cancelado`, ni se edita una tarea para vincularla a un requisito `resuelto` o `cancelado` distinto del que ya tenía | U-01, U-02, U-04 | #357 |
| TAR-32 | Las listas y tarjetas de tareas del gestor cuentan desde el día actual en la **zona horaria del equipo**, no desde la fecha del navegador ni del servidor, los días hábiles que faltan hasta la fecha estimada o que pasaron desde ella, si vence hoy y si está vencida | U-01, U-02 | #708 |
| TAR-33 | En la cabecera del detalle de una tarea se cambian Estado, Prioridad, Área y Visibilidad desde chips que abren un menú. El chip «Estado» muestra el avance por Backlog, Activa, En revisión y Finalizada (Cancelada aparte), y la acción principal «Pasar a {estado}» lleva al siguiente; desde Finalizada o Cancelada no hay siguiente. La descripción se edita en el lugar con «Editar», «Cancelar» y «Guardar». «Detalles» muestra responsable, requisito (enlace a su detalle), proyecto, equipo, creada por, inicio, fecha estimada de finalización y actualización; inicio y fecha estimada se cambian desde su fila, y una fecha vacía dice «Sin definir». La actividad muestra en una sola lista los comentarios y los cambios, y el comentario se marca «Interno» o «Público» | U-01, U-02 | #793 |
| TAR-35 | En el gestor, el editor de la descripción de «Nueva tarea», de «Editar tarea» y de la edición en el lugar de la descripción en el detalle de la tarea ofrece «Adjuntar»: sube el archivo elegido (uno por vez; mientras sube, el botón dice «Subiendo...») e inserta en la descripción `[file:N]`, o `![file:N]` si es una imagen. Al guardar, la tarea queda vinculada a los archivos que su descripción referencia (en la edición, con el conjunto de TAR-27); una tarea copiada con «Clonar otra tarea» trae la descripción de la original sin sus `[file:N]` ni `![file:N]`. Un archivo subido cuya referencia se borró antes de guardar no se vincula, y cancelar el formulario no vincula nada. Los errores de la subida (ARC-27, ARC-28) se muestran debajo de la descripción | U-01, U-02 | #793 |
| TAR-36 | En «Detalles» de una tarea, «Responsable» es el líder (el primero de los responsables) y «Equipo» los demás responsables, o «Solo el responsable» si no hay otros; sin responsables dice «Sin responsable» y el equipo «Sin equipo». Elegir otro «Responsable» lo pone primero y quita al anterior (si estaba en el equipo, sale del equipo); «Equipo» elige, con selección múltiple, las demás personas, sin el líder. La tarea conserva al menos un responsable | U-01, U-02 | #793 |
| TAR-37 | La fecha de inicio de una tarea es una fecha de calendario (AAAA-MM-DD). En el alta, si no viene, es el día actual en la **zona horaria del equipo**, salvo que la fecha estimada de finalización sea anterior a ese día: entonces queda vacía; en la edición, si no viene no cambia y `null` la deja vacía | U-01, U-02, U-04 | #793 |
| TAR-38 | «Clonar otra tarea» de «Nueva tarea» abre un buscador de tareas por texto en el título (cualquier estado y proyecto, hasta 10 resultados con ID, título y proyecto). Elegir una tarea completa el formulario, reemplazando lo que tenía, con su título, proyecto, requisito, responsables (en su orden), área, prioridad, visibilidad y descripción sin sus `[file:N]` ni `![file:N]` (TAR-35); el inicio es el día actual y la finalización estimada queda vacía. El proyecto queda vacío si no está `activo` o `analisis`, el requisito si está `resuelto` o `cancelado` o el proyecto quedó vacío, y se omiten las personas que ya no se ofrecen como responsables; si el formulario llegó con proyecto y requisito elegidos, los conserva. No se copian adjuntos, comentarios, actividad ni horas | U-01, U-02 | #793 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| TAR-E1 | Falta un campo obligatorio, o un campo no cumple su formato o valor permitido | 400 `invalid_fields` "Invalid field - {detalle}" | initial |
| TAR-E2 | Se manda `stageId` al crear o editar (la api lo acepta y core no) | 400 `invalid_fields` "\"stageId\" is not allowed" | initial |
| TAR-E3 | Prioridad mayor que 5 o negativa al crear | 400 `invalid_fields` "\"priorityValue\" must be less than or equal to 5" (o el mínimo) | initial |
| TAR-E4 | El proyecto del alta no existe | 400 `project_not_found` "Project not found" | initial |
| TAR-E5 | Algún responsable no existe, o la lista trae un id repetido | 400 `person_not_found` "Person not found" | initial |
| TAR-E6 | El requisito vinculado no existe o es de otro proyecto | 400 `requirement_project_mismatch` "Requirement does not belong to the specified project" | initial |
| TAR-E7 | La tarea no existe (detalle, editar, comentar, editar comentario) | 400 `objective_not_found` "Objective not found" | initial |
| TAR-E8 | El comentario a editar no existe en esa tarea | 400 `comment_not_found` "Comentario no encontrado" | initial |
| TAR-E9 | La entrada de actividad a editar no es un comentario | 400 `activity_not_editable` "La actividad no es un comentario editable" | initial |
| TAR-E10 | Editar un comentario ajeno sin ser `admin` | 403 `comment_not_owned` "Solo el autor del comentario puede editarlo" | initial |
| TAR-E11 | Crear, editar, comentar o editar un comentario de una tarea sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` "Access denied", antes de validar el cuerpo o buscar la tarea | #629 |
| TAR-E12 | Orden por un campo inexistente o id de tarea no numérico | 500 `internal_error` "Internal error" | initial |
| TAR-E13 | Falla inesperada al leer tareas o el resumen de tareas por proyecto, o al ejecutar el alta, la edición o un comentario en core (por ejemplo, la base no responde) | 500 `internal_error` «Internal error» | initial |
| TAR-E14 | Alta, edición, comentario o edición de comentario de una tarea sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | initial |
| TAR-E15 | Listar tareas, ver el detalle de una tarea o ver el resumen de tareas por proyecto sin rol `user` ni `admin` (por ejemplo, un `external-user`) | 403 `access_denied` «Access denied» | #134 |
| TAR-E16 | Se crea una tarea en un requisito `resuelto` o `cancelado`, o se edita una tarea para vincularla a uno | 409 `requirement_closed` «No se pueden agregar tareas a un requisito resuelto o cancelado»; no se crea ni cambia nada | #357 |
| TAR-E18 | Se intenta crear o guardar una tarea mientras un archivo de su formulario se está subiendo | «Crear tarea», «Guardar cambios» o «Guardar» de la edición en el lugar quedan deshabilitados hasta que la subida termine o falle, y no se manda nada | #793 |
| TAR-E19 | Al crear o editar, la tarea queda con una fecha estimada de finalización anterior a su fecha de inicio | 400 `invalid_fields` «La fecha estimada de finalización no puede ser anterior al inicio»; no se crea ni cambia nada. El gestor lo avisa en el campo «Finalización estimada» del formulario y del detalle con el mismo texto, sin llamar a la api | #793 |

## Examples
- TAR-05: el gestor manda prioridad 5: se guarda 5 y se lee como 5; en el bus viaja como `urgente`, igual que el 4.
- TAR-08/TAR-12: una tarea con descripción «Ajustar login» y fecha estimada 2026-05-10 se edita mandando solo título, estado, área, prioridad y responsables: queda sin descripción y sin fecha; la actividad registra el cambio de fecha (de 2026-05-10 a vacío) y no registra el de descripción.
- TAR-11: una tarea `activo` pasa a `finalizado` el 12/05 (`finishedAt` = 12/05), vuelve a `en_revision` el 13/05 (`finishedAt` vacío) y a `finalizado` el 15/05 (`finishedAt` = 15/05).
- TAR-12: una edición que cambia el estado de `activo` a `en_revision` y el área de `desarrollo` a `diseño` deja dos entradas: `state` pública y `area` interna.
- TAR-17: `limit=20` devuelve hasta 20 tareas; `limit=50` devuelve hasta 200.
- TAR-18: la tarea 30 tiene cargas de Ana (60 y 30 minutos) y de Luis (90): minutos totales 180; por persona Ana 90, Luis 90; detalle con las tres cargas.
- TAR-23: el 2026-11-30 a las 22:00 de Argentina (diciembre en UTC) el mes en curso sigue siendo noviembre. Con el mes en curso marzo, un proyecto con 600 minutos cargados en total y 120 en marzo muestra 600 totales y 120 del mes.
- TAR-32: el jueves 2026-12-03 a las 22:00 de Argentina, una tarea con fecha estimada 2026-12-03 vence hoy (no está vencida) y una con 2026-12-04 tiene 1 día hábil por delante.
- TAR-37: con la zona del equipo en Argentina, una tarea creada el 2026-03-04 a las 23:30 sin `startDate` empieza el 2026-03-04 (en UTC ya es el 5); con fecha estimada 2026-03-01 queda sin inicio.
- TAR-E19: una tarea con inicio 2026-06-10 no se guarda con fecha estimada 2026-06-05; con 2026-06-10 sí.
- TAR-36: una tarea con responsables Ana (líder) y Luis muestra «Responsable: Ana» y «Equipo: Luis»; elegir a Luis como responsable deja solo a Luis y el equipo dice «Solo el responsable».
