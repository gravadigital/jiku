---
prefix: ASG
name: Asignación semanal
surfaces: [Gestor interno]
covers: Grilla semanal persona × proyecto con las horas asignadas sobre la capacidad semanal, su conversión a minutos, la búsqueda, los filtros, los grupos plegables y el reemplazo de la semana completa por el administrador
entities: [Asignación semanal, Persona, Proyecto, Configuración del sistema]
last_requirement: ASG-13
last_failure: ASG-E10
---

# ASG — Asignación semanal

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| ASG-01 | El equipo consulta una semana por su lunes: recibe las asignaciones de esa semana, las personas habilitadas que deben cargar horas y los proyectos en estado `activo` o `analisis` | U-01, U-02 | initial |
| ASG-02 | La pantalla «Asignación» muestra una grilla con un proyecto por fila y una persona por columna («{nombre} {inicial del apellido}.»), con las horas asignadas de cada persona sobre su capacidad semanal y una barra en su encabezado, el total de horas de cada proyecto al final de su fila y, al pie, «Total de la semana» con las horas asignadas, la capacidad y el porcentaje; arriba resume «{horas} asignadas de {capacidad}» y navega entre semanas | U-01, U-02 | #790 |
| ASG-03 | Cada celda muestra las horas asignadas a la persona en el proyecto y su porcentaje de la capacidad semanal de la persona, y se tiñe más cuanto mayor es ese porcentaje: la capacidad semanal es **horas por día** × 5 días y el porcentaje = horas / capacidad semanal × 100. Las horas se muestran con un decimal como máximo | — | #790 |
| ASG-04 | Los proyectos se agrupan en «Comerciales activos» (estado `activo` y tipo `comercial`), «Internos activos» (los demás activos) y «En análisis», y dentro de cada grupo se ordenan por nombre. El encabezado de cada grupo muestra la cantidad de proyectos que se ven y su total de horas, y pliega o despliega el grupo; al abrir la pantalla «En análisis» está plegado y los demás desplegados, y lo plegado se mantiene al cambiar de semana hasta salir de la pantalla | — | #790 |
| ASG-05 | El administrador asigna horas en la semana en curso o en semanas futuras haciendo clic en una celda, que abre un menú con las horas de 0 a la capacidad semanal de a media jornada (**horas por día** / 2) y marca el valor actual; elegir un valor cambia la celda sin guardarla. Guarda con «Guardar», habilitado solo cuando hay cambios: cada valor se guarda como minutos (horas × 60). Al guardar se avisa «Cambios guardados correctamente» | U-01 | #790 |
| ASG-06 | Guardar reemplaza todas las asignaciones de esa semana, de todas las personas, por las enviadas: las asignaciones en 0 minutos no se guardan, y guardar la semana con todas las celdas en 0 la deja sin asignaciones. Cada asignación guarda la semana desde el lunes hasta el viernes y si el proyecto es interno (tipo `interno`) | — | #704 |
| ASG-07 | Solo se aceptan semanas que empiezan un lunes y que no sean anteriores a la semana en curso, calculada en la **zona horaria del equipo** | — | #704 |
| ASG-08 | La pantalla toma como semana en curso la de la **zona horaria del equipo**, como el servidor: abre esa semana y vuelve a ella con «Esta semana»; edita la semana en curso de lunes a sábado y las futuras; un domingo la semana que termina ya no es editable en la pantalla | — | #704 |
| ASG-09 | Una persona cuyas horas asignadas superan su capacidad semanal se marca como sobreasignada: sus horas del encabezado en rojo; no impide asignar | — | #790 |
| ASG-10 | Si el administrador abre una semana editable sin asignaciones (también una que guardó con todas las celdas en 0), la grilla se precarga con las de la semana anterior y avisa «Valores precargados de la semana anterior»; no se guardan hasta que pulsa «Guardar» | U-01 | #704 |
| ASG-11 | Quien no es administrador ve la grilla en solo lectura. Un usuario de cliente que entra a la pantalla va a «Acceso no autorizado» (ACC-07) | U-02 | #704 |
| ASG-12 | La barra de «Asignación» tiene un buscador «Buscar proyecto» (el texto aparece en el nombre o el código, sin distinguir mayúsculas; el atajo `/` lo enfoca), el panel «Filtros» con «Tipo de proyecto» (chips de selección múltiple, cada uno con la cantidad de proyectos de la semana con ese tipo) y «Persona» (combo con búsqueda, varias personas: solo se ven sus columnas), y el conmutador «Solo con asignación», que deja solo los proyectos con horas asignadas a alguna de las personas que se ven. El botón «Filtros» muestra cuántos grupos del panel están en uso («Tipo de proyecto» y «Persona»: 1 o 2, sin importar cuántas opciones haya elegidas en cada uno; sin ninguno, no muestra número) y la línea «Filtrando por» muestra cada opción elegida como una etiqueta que se quita, con «Limpiar». Búsqueda y filtros se mantienen al cambiar de semana hasta salir de la pantalla. Sin proyectos que coincidan, la grilla dice «Ningún proyecto coincide con la búsqueda o los filtros» con «Limpiar filtros y búsqueda» | U-01, U-02 | #813 |
| ASG-13 | Con búsqueda o filtros, el resumen de arriba, los totales de los grupos y el «Total de la semana» cuentan solo las personas y los proyectos que se ven; el encabezado de cada persona sigue mostrando todas sus horas de la semana | — | #790 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| ASG-E1 | Alguien sin rol `admin` guarda una semana | sin rol `user` (por ejemplo, un `external-user`), 403 `access_denied` «Access denied» antes de validar el cuerpo; con rol `user`, 403 `caller_not_authorized` «El caller no está autorizado a ejecutar este método» | #629 |
| ASG-E2 | La semana es anterior a la semana en curso | 400 `invalid_date_range` «No se pueden modificar semanas pasadas» | initial |
| ASG-E3 | La fecha de inicio no es un lunes o no tiene la forma `YYYY-MM-DD` | 400 `invalid_fields` «"dateFrom" contains an invalid value» (o el mensaje de forma de la validación) | initial |
| ASG-E4 | Alguna asignación con minutos mayores que 0 nombra un proyecto que no existe | 400 `project_not_found` «Proyecto no encontrado» | initial |
| ASG-E5 | Alguna asignación con minutos mayores que 0 nombra una persona que no existe | 400 `person_not_found` «Persona no encontrada» | initial |
| ASG-E6 | Falta la semana o la lista de asignaciones, o alguna asignación tiene minutos negativos o le falta persona o proyecto | 400 `invalid_fields` «Invalid field - {detalle}» | initial |
| ASG-E7 | La semana se consulta sin rol `user` ni `admin`, o sin la fecha de inicio | 403 `access_denied` «Access denied» / 400 `invalid_fields` «Invalid field - {detalle}» | initial |
| ASG-E8 | No se pueden cargar las asignaciones o las **horas por día** | La pantalla avisa «Error al cargar las asignaciones de tiempo» y muestra «No se pudieron cargar las asignaciones. Intentá de nuevo más tarde.»; si falla el guardado avisa el mensaje recibido o «Error al guardar los cambios» | initial |
| ASG-E9 | Falla inesperada al leer la semana o al ejecutar el guardado en core (por ejemplo, la base no responde) | 500 `internal_error` «Internal error» | initial |
| ASG-E10 | La **zona horaria del equipo** configurada no es un nombre de zona horaria válido | la api, core y el gestor interno no arrancan y dicen qué variable está mal | #708 |

## Examples
- ASG-03 / ASG-05: con **horas por día** = 6 la capacidad semanal es 30 h (1800 minutos) y el menú de cada celda ofrece 0, 3, 6, … 30 h. Elegir 15 h muestra «15h 50%» y guarda 900 minutos; una asignación guardada antes con 599 minutos se muestra «10h 33.3%» y sigue en 599 minutos mientras no se asigne su celda.
- ASG-06: la semana del lunes 2026-11-30 tiene 12 asignaciones; el administrador guarda la grilla con 3 celdas en 0 h y el resto igual: quedan 9 filas, todas con desde 2026-11-30 y hasta 2026-12-04.
- ASG-06: el administrador pone en 0 las 12 celdas de la semana del 2026-12-07 y guarda: la semana queda sin filas; al volver a abrirla se precarga con la del 2026-11-30 (ASG-10), sin guardarse.
- ASG-07 / ASG-08: con la **zona horaria del equipo** en `America/Argentina/Buenos_Aires`, el domingo 2026-12-06 a las 22:00 (lunes 01:00 en UTC) la semana en curso sigue siendo la del 2026-11-30: la pantalla abre esa semana, pero por ser domingo no la deja editar, y core todavía la acepta; el lunes a las 00:00 pasa a ser la del 2026-12-07 y core rechaza la del 2026-11-30.
- ASG-12 / ASG-13: con «Tipo de proyecto» en «Comercial» y solo la persona Ana elegida, se ven solo los proyectos comerciales y la columna de Ana; el pie dice «15h de 30h de capacidad · 50%» si Ana tiene 15 h en ellos, y su encabezado sigue diciendo sus 25 h de la semana si tiene otras 10 h en un proyecto interno.
