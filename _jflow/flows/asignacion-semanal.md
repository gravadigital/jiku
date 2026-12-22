---
flow: asignacion-semanal
requirements: [ASG-01, ASG-03, ASG-04, ASG-05, ASG-06, ASG-07, ASG-08, ASG-10, ASG-11, ASG-12]
modules: [api.times, core.times, core.people, core.projects, core.settings]
---

# Asignación semanal de capacidad

El administrador abre una semana, reparte las horas de la capacidad de cada persona entre los proyectos y guarda la semana completa; el resto del equipo la ve en solo lectura.

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | web → api.times | La pantalla «Asignación» abre la semana en curso de la **zona horaria del equipo** (la recibe del servidor de web) y la pide por su lunes; un usuario de cliente va antes a «Acceso no autorizado» | `GET /week-assigned-times` | ASG-01, ASG-08, ASG-11, ASG-E7 |
| 2 | api.times → core.times, core.people, core.projects | La api lee las asignaciones de lunes a viernes de esa semana, las personas habilitadas que deben cargar horas y los proyectos `activo` o `analisis` con su estado y su tipo, con los que la pantalla los agrupa sin otra lectura | `week_assigned_times`, `people`, `projects` | ASG-01, ASG-04 |
| 3 | web → api.times → core.settings | La pantalla pide las horas por día para calcular la capacidad semanal de cada persona | `GET /settings/hours-per-day`, `system_settings` | ASG-03, ASG-E8 |
| 4 | web | Decide si la semana es editable (la en curso de lunes a sábado y las futuras, en la **zona horaria del equipo**) y, si el administrador abre una editable sin asignaciones, precarga las de la semana anterior con una segunda lectura; nada se guarda todavía. La búsqueda, los filtros y los grupos plegados se aplican en la pantalla sobre lo leído, sin otra lectura | `GET /week-assigned-times` | ASG-08, ASG-10, ASG-12 |
| 5 | web → api.times | El administrador elige las horas de cada celda en su menú y, al pulsar «Guardar», envía la semana con todas las asignaciones en minutos (horas × 60; las que no tocó, con los minutos que tenían) | `PUT /week-assigned-times` | ASG-05 |
| 6 | api.times → core.times | Sin rol `user` ni `admin` la api responde 403 antes de validar; si no, valida solo la forma, renombra `weekStart` y `allocations` a `dateFrom` y `assignments` y publica con el sobre de identidad (a un `user` sin `admin` lo rechaza core) | `week-assigned-times.replace` | ASG-E1, ACC-E6 |
| 7 | core.times | Solo el rol `admin` tiene este comando; el esquema exige que la semana empiece un lunes | `week-assigned-times.replace` | ASG-E1, ASG-E3, ASG-E6 |
| 8 | core.times | Rechaza las semanas anteriores a la semana en curso, calculada en la **zona horaria del equipo** (`JIKU_TIME_ZONE`) | — | ASG-07, ASG-E2 |
| 9 | core.times → core.projects, core.people | Verifica que existan los proyectos y las personas de las asignaciones con minutos, y toma de cada proyecto si es `interno` | `projects`, `people` | ASG-E4, ASG-E5 |
| 10 | core.times | En la misma transacción borra todas las asignaciones de esa semana, de todas las personas, e inserta las enviadas con minutos mayores que 0, de lunes a viernes; sin ninguna (todas las celdas en 0) la semana queda vacía | `week_assigned_times` | ASG-06 |
| 11 | api.times → web | Relee la semana y responde; la pantalla avisa «Cambios guardados correctamente» | `week_assigned_times` | ASG-05 |
