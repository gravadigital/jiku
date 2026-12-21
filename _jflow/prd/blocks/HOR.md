---
prefix: HOR
name: Horas trabajadas
surfaces: [Gestor interno]
covers: Carga, edición y borrado de horas trabajadas por persona y día imputadas a proyecto, requisito o tarea, con nota opcional, ventana de carga, tope diario y el mínimo de cada día hábil, y los reportes de horas por persona y por proyecto
entities: [Horas trabajadas, Ausencia, Persona, Proyecto, Requisito, Tarea, Configuración del sistema]
last_requirement: HOR-23
last_failure: HOR-E22
---

# HOR — Horas trabajadas

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| HOR-01 | Una persona del equipo carga horas trabajadas para sí misma: fecha, minutos (entero, mínimo 1) y proyecto obligatorios, y opcionalmente un requisito o una tarea (nunca los dos). Si no indica la persona, se toma la Persona vinculada a su usuario. Responde 201 con el registro, su proyecto (id, nombre, código), tarea (id, título) y requisito (id, título) | U-02 | initial |
| HOR-02 | El administrador carga horas a nombre de cualquier persona: en la pantalla elige la «Persona» con un buscador entre las personas habilitadas | U-01 | initial |
| HOR-03 | Ventana de carga: solo se aceptan fechas entre el día actual y los 10 días previos, los dos bordes incluidos, calculados en la **zona horaria del equipo**. Rige para todos los roles, administrador incluido; una fecha futura se rechaza | — | #708 |
| HOR-04 | Tope diario: la suma de horas trabajadas ya cargadas por la persona ese día más la carga nueva, o más los minutos nuevos de un registro que se edita en lugar de los que tenía, no puede superar 1440 minutos. El tope cuenta solo horas trabajadas, no ausencias | — | #789 |
| HOR-05 | Si la carga indica un requisito, el requisito tiene que pertenecer al proyecto indicado. Si indica una tarea, solo se verifica que la tarea exista: no se verifica que pertenezca al proyecto | — | initial |
| HOR-06 | Una persona borra un registro de horas propio cuya fecha esté dentro de la ventana de carga (HOR-03); el administrador borra el de cualquier persona, también dentro de la ventana. Responde 200 «Registro eliminado» | U-01, U-02 | initial |
| HOR-07 | El equipo consulta las horas cargadas por cualquier persona en un día, de la más reciente a la más antigua, con proyecto, tarea, requisito y nota de cada registro | U-01, U-02 | #789 |
| HOR-08 | La pantalla «Carga de horas» dice «Podés cargar hasta 10 días hacia atrás · mínimo {horas por día} h por día hábil» y muestra un selector con los 11 días de la ventana de carga (el día actual y los 10 previos, fines de semana incluidos, contados desde el día actual en la **zona horaria del equipo**, no desde la fecha del navegador), cada uno con el día de la semana, el número, las horas cargadas y su estado; el día actual lleva «Hoy» y está elegido por defecto. No muestra días futuros ni anteriores a la ventana | U-01, U-02 | #789 |
| HOR-09 | Cada día del selector se marca «Completo», en verde, cuando las horas trabajadas más las ausencias del día alcanzan **horas por día** × 60 minutos; un día hábil (lunes a viernes) por debajo de eso, el día actual y un día sin nada cargado incluidos, se marca «Faltan {X}» en rojo, con lo que le falta («Faltan 2h 30m»); un sábado o domingo se marca «No laborable», en gris, con las horas que tenga, y nunca queda en falta | — | #789 |
| HOR-10 | En modo «Presente» el destino se elige en un buscador «Proyecto / Requisito / Tarea» que ofrece los proyectos en estado `activo` o `analisis`, los requisitos de los que la persona es responsable (no cancelados; los resueltos solo si se finalizaron en los últimos 7 días) y las tareas de las que es responsable (en estado `activo`, o `finalizado` en los últimos 7 días), con el proyecto de cada una. «Los últimos 7 días» son el día actual y los 7 días previos en la **zona horaria del equipo** | U-01, U-02 | #708 |
| HOR-11 | La carga se imputa al nivel más específico elegido: tarea, si no requisito, si no solo el proyecto | — | initial |
| HOR-12 | El tiempo se elige con chips de horas de 0 a **horas por día** y «Otro», que muestra − / + para elegir de **horas por día** + 1 a 16 horas, y con chips de minutos 0, 10, 20, 30, 40 y 50; junto a «Cargar» se muestra el total elegido («7h 30m»). «Cargar» se habilita con un total mayor que cero, un destino elegido (un motivo, en «Ausente») y una persona resuelta. Al cargar se avisa «Horas cargadas exitosamente» | U-01, U-02 | #789 |
| HOR-13 | La lista «Cargas del {día}» muestra el total del día contra **horas por día** con una barra y cada registro como «Presente → {proyecto} → {requisito} → {tarea}» y cada ausencia como «Ausente → {motivo}», con su nota debajo si tiene y los botones «Editar» y «Borrar»; «Borrar» pide confirmación («Eliminar registro»). En un día hábil por debajo del mínimo, un pie en rojo dice «Faltan {X} para llegar a las {horas por día} h de este día». Sin registros muestra «Todavía no cargaste horas para este día.» y «Usá el formulario de la izquierda.» | U-01, U-02 | #789 |
| HOR-14 | Reporte por persona: para un rango de fechas, minutos de cada persona agrupados por proyecto y, dentro del proyecto, por tarea o requisito (con el requisito de la tarea, si tiene). Las ausencias del rango se suman a cada persona como un proyecto «Ausencia» de código `AUS` | U-01, U-02 | initial |
| HOR-15 | Reporte por proyecto: para un rango de fechas, minutos de cada proyecto agrupados por tarea o requisito y, dentro de cada uno, por persona; las horas cargadas al proyecto sin tarea ni requisito se listan como personas del proyecto. No incluye ausencias | U-01, U-02 | initial |
| HOR-16 | La pantalla «Reporte de horas» elige el período entre «Esta semana» (lunes a domingo), «Semana pasada», «Este mes», «Mes pasado» y «Rango personalizado», calculados desde el día actual en la **zona horaria del equipo**, no desde la fecha del navegador, y abre con «Esta semana»; y la vista «Por persona» o «Por proyecto». Muestra las tarjetas «Total horas», «Personas», «Proyectos» y «Promedio / persona», y en la vista por persona el detalle de ausencias por motivo | U-01, U-02 | #134 |
| HOR-17 | El reporte se filtra por tipo de proyecto en la pantalla; con el filtro activo los totales se recalculan con los proyectos que quedan y el proyecto «Ausencia» queda afuera | U-01, U-02 | initial |
| HOR-18 | El equipo consulta el total de minutos cargados a un proyecto en un rango de fechas (0 si no hay cargas) | U-01, U-02 | initial |
| HOR-19 | El equipo consulta las **horas por día** configuradas | U-01, U-02 | initial |
| HOR-20 | Un usuario de cliente que entra a las pantallas de horas va a «Acceso no autorizado» (ACC-07) | — | #704 |
| HOR-21 | Si algún día hábil del selector está en falta, la pantalla muestra arriba del formulario el aviso «Te faltan horas en {N} días: {día} (faltan {X}), … . Cada día hábil necesita al menos {horas por día} h.», con los días en falta del más antiguo al más reciente («lun 19 (faltan 3h)»; «1 día» si es uno); sin días en falta no se muestra | U-01, U-02 | #789 |
| HOR-22 | «Editar» en un registro de horas de la lista lo lleva al formulario, que pasa a «Editar carga del {día}» con su destino, tiempo y nota; se cambian el destino, el tiempo y la nota, no el día, la persona ni el modo. «Guardar cambios» guarda y avisa «Carga actualizada»; «Cancelar», elegir otro día o cambiar la persona vuelven a una carga nueva sin guardar. La edición la hacen la persona dueña o un administrador, sobre un registro cuya fecha está en la ventana de carga, con las reglas del alta: tope diario sin contar los minutos que el registro tenía (HOR-04), requisito del proyecto (HOR-05) y tarea o requisito, nunca los dos. Si falla, se avisa el mensaje recibido y el formulario sigue en edición. Responde el registro con su proyecto, tarea y requisito | U-01, U-02 | #789 |
| HOR-23 | Una carga de horas trabajadas lleva una nota opcional de hasta 500 caracteres, que se escribe en «Nota · opcional» del formulario, se guarda sin los espacios del principio y del final (vacía, sin nota) y se edita con la carga | U-01, U-02 | #789 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| HOR-E1 | La persona indicada no existe, o no se indicó y el usuario no tiene una Persona vinculada | 400 `person_not_found` «Person not found» | initial |
| HOR-E2 | Alguien sin rol `admin` carga horas a otra persona, o a una persona sin usuario vinculado | 403 `access_denied` «Solo podés cargar tus propias horas» | initial |
| HOR-E3 | El proyecto no existe | 400 `project_not_found` «Proyecto no encontrado» | initial |
| HOR-E4 | La tarea no existe | 400 `objective_not_found` «Objetivo no encontrado» | initial |
| HOR-E5 | El requisito no existe | 400 `requirement_not_found` «Requisito no encontrado» | initial |
| HOR-E6 | El requisito pertenece a otro proyecto | 400 `requirement_project_mismatch` «El requisito no pertenece al proyecto indicado» | initial |
| HOR-E7 | La fecha está fuera de la ventana de carga | 400 `invalid_date_range` «Solo se pueden cargar horas del día actual y los 10 días previos» | initial |
| HOR-E8 | La carga o la edición haría superar el tope diario | 400 `daily_limit_exceeded` «Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: {N}», con `remainingMinutes` = N | #789 |
| HOR-E9 | La carga indica tarea y requisito a la vez | 400 `invalid_fields` «"value" contains a conflict between optional exclusive peers [taskId, requirementId]» | initial |
| HOR-E10 | Falta la fecha, el proyecto o los minutos, la fecha no es ISO, los minutos son menores que 1 o la nota supera 500 caracteres; en una edición, los minutos son menores que 1 o la nota supera 500 caracteres | 400 `invalid_fields` «Invalid field - {detalle}» | #789 |
| HOR-E11 | Se borra o edita un registro que no existe | 404 `worked_time_not_found` «Registro no encontrado» | #789 |
| HOR-E12 | Alguien sin rol `admin` borra o edita un registro de otra persona | 403 `access_denied` «Solo podés eliminar tus propios registros» al borrar, «Solo podés editar tus propios registros» al editar | #789 |
| HOR-E13 | Se borra o edita un registro cuya fecha está fuera de la ventana de carga | 400 `invalid_date_range` «Solo se pueden eliminar registros del día actual y los 10 días previos» al borrar, «Solo se pueden editar registros del día actual y los 10 días previos» al editar | #789 |
| HOR-E14 | Las consultas de horas, los reportes o la configuración se piden sin rol `user` ni `admin` | 403 `access_denied` «Access denied» | initial |
| HOR-E15 | Un reporte pide `dateTo` anterior a `dateFrom`, o falta alguna de las dos | 400 `invalid_fields` «Invalid field - {detalle}» | initial |
| HOR-E16 | El total por proyecto se pide para un proyecto que no existe | 404 `project_not_found` «Project not found» | initial |
| HOR-E17 | Un usuario sin rol `admin` cuya Persona no se encuentra por su usuario abre la pantalla de carga | La pantalla consulta con persona 0, no muestra cargas y «Cargar horas» queda deshabilitado, sin aviso | initial |
| HOR-E18 | Dos cargas o ediciones simultáneas de la misma persona y día superan juntas el tope diario | Las dos se guardan: el tope se verifica antes de escribir y sin bloqueo | #789 |
| HOR-E19 | Falla inesperada al leer horas, reportes o las **horas por día**, o al ejecutar la carga, la edición o el borrado en core (por ejemplo, la base no responde, o el total por proyecto se pide con un id de proyecto no numérico) | 500 `internal_error` «Internal error» («Internal server error» si falla la lectura del proyecto) | #789 |
| HOR-E20 | Carga, edición o borrado de horas sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | #789 |
| HOR-E21 | Las horas de una persona en un día, o sus tareas o requisitos para cargar horas, se piden sin `personId` entero, o las horas del día sin `date` en formato ISO | 400 `invalid_fields` «Invalid field - {detalle}» | initial |
| HOR-E22 | Cargar, editar o borrar horas trabajadas sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar el cuerpo o buscar el registro | #789 |

## Examples
- HOR-03: hoy es 2026-11-27 en la **zona horaria del equipo**. Se aceptan fechas del 2026-11-17 al 2026-11-27; el 2026-11-16 y el 2026-11-28 se rechazan (HOR-E7). Con la zona por defecto, el jueves 2026-12-03 a las 22:00 (viernes 01:00 en UTC) el 2026-12-04 todavía se rechaza y el 2026-11-23 todavía se acepta.
- HOR-08 / HOR-16: el jueves 2026-12-03 a las 22:00 de Argentina, con el navegador en UTC, el último día del selector, «Hoy», es el jueves 3; el lunes 2026-11-30 a las 22:00, «Este mes» es noviembre.
- HOR-10: el lunes 2026-11-30 a las 22:00 de Argentina se ofrece un requisito resuelto el 2026-11-23 a las 00:00 y no uno resuelto el 2026-11-22 a las 23:59.
- HOR-03 / HOR-08: un lunes 2026-11-23 el selector muestra del viernes 13 al lunes 23 de noviembre (11 días, sábados y domingos incluidos), que es la ventana; cargar en el 12 responde HOR-E7.
- HOR-04: la persona ya tiene 1200 minutos trabajados el día; cargar 300 responde HOR-E8 con «Minutos disponibles: 240». Una ausencia de 480 minutos ese mismo día no cuenta para este tope.
- HOR-09: con **horas por día** = 6, un martes con 240 minutos trabajados y 120 de ausencia (360) queda «Completo»; uno con 210 queda «Faltan 2h 30m»; un sábado con 0 queda «No laborable».
- HOR-21: un viernes 23 con lunes 19 en 3 h, martes 20 sin carga, jueves 22 en 4 h y hoy sin carga, el aviso dice «Te faltan horas en 4 días: lun 19 (faltan 3h), mar 20 (faltan 6h), jue 22 (faltan 2h), vie 23 (faltan 6h). Cada día hábil necesita al menos 6 h.».
- HOR-22: la persona tiene 1200 minutos el día en dos registros, uno de 300; editar ese registro a 540 se acepta (1440) y a 600 responde HOR-E8 con «Minutos disponibles: 540».
- HOR-14: Ana tiene 600 minutos en el proyecto X y 480 de ausencia en el período; el reporte por persona muestra para Ana el proyecto X (600) y «Ausencia» `AUS` (480), total 1080.
