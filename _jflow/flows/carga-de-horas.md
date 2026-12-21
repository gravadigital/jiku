---
flow: carga-de-horas
requirements: [HOR-01, HOR-02, HOR-03, HOR-04, HOR-05, HOR-06, HOR-11, HOR-22, HOR-23, HOR-24, HOR-25, HOR-26, HOR-27, AUS-01, AUS-02, AUS-04, AUS-06, AUS-11, AUS-12, CON-18]
modules: [api.times, core.times, core.people, core.projects, core.tasks, core.requirements]
---

# Carga y borrado de horas trabajadas y ausencias

Una persona del equipo (o el administrador a nombre de otra) registra horas trabajadas o una ausencia de un día, con una nota opcional, o edita o borra un registro; la barra lateral del gestor le muestra sus días en falta y sus horas de hoy. La api exige rol `user` o `admin`, valida la forma y publica; las reglas de ventana, titularidad y tope diario las aplica core.

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | web → api.times | En «Carga de horas», modo «Presente», la persona guarda la carga; el gestor la envía desde el servidor con el token de la sesión | `POST /worked-times` | HOR-01, HOR-02, HOR-11 |
| 2 | api.times → core.times | Sin rol `user` ni `admin` la api responde 403 antes de validar (HOR-E22); si no, valida solo la forma del cuerpo, renombra `objectiveId` a `taskId`, agrega el sobre de identidad de la persona y publica el comando | `worked-times.new` | Sin core escuchando responde 503 (no se hizo); sin respuesta a tiempo, 504 (pudo hacerse) |
| 3 | core.times | El esquema del comando rechaza tarea y requisito a la vez, antes de abrir la transacción | `worked-times.new` | HOR-E9 |
| 4 | core.times → core.people | Resuelve la persona: la indicada o, si no viene, la vinculada al usuario del actor | `people` (`people.user_id` = id del actor) | HOR-E1 |
| 5 | core.times | Si la persona no es la del actor y el actor no tiene rol `admin`, rechaza; se evalúa antes que las referencias | — | HOR-02, HOR-E2, CON-18 |
| 6 | core.times → core.projects, core.tasks, core.requirements | Verifica que existan el proyecto, la tarea y el requisito, y que el requisito sea del proyecto; la tarea no se compara con el proyecto | `projects`, `objectives`, `requirements` | HOR-05, HOR-E3, HOR-E4, HOR-E5, HOR-E6 |
| 7 | core.times | Ventana de carga: el día actual y los 10 previos, en la **zona horaria del equipo**, para todos los roles | — | HOR-03, HOR-E7 |
| 8 | core.times | Suma los minutos de horas trabajadas de la persona ese día y rechaza si con la carga pasa de 1440; sin bloqueo de filas | `worked_times` | HOR-04, HOR-E8, HOR-E18 |
| 9 | core.times | Inserta el registro, confirma la transacción y responde su id | `worked_times` | `worked_times.id` → paso 10 |
| 10 | api.times → web | Relee el registro con su proyecto, tarea y requisito y responde 201 | `worked_times`, `projects`, `objectives`, `requirements` | — |
| 11 | web → api.times | La persona borra un registro de la lista del día; sin rol `user` ni `admin` la api responde 403 antes de buscarlo; si no, responde 404 si no existe y si existe publica el borrado | `DELETE /worked-times/{id}` → `worked-times.{id}.delete` | HOR-06, HOR-E11, HOR-E22 |
| 12 | core.times | Titularidad (salvo `admin`) y ventana sobre la fecha del registro, en ese orden; borra | `worked_times` | HOR-E12, HOR-E13 |
| 13 | web → api.times | En modo «Ausente» la persona registra una ausencia | `POST /unworked-times` | AUS-01, AUS-02 |
| 14 | api.times → core.people | Sin rol `user` ni `admin` la api responde 403 antes de validar (AUS-E14). Si no viene la persona, la api la busca por el usuario del token y la agrega al comando | `people` | AUS-E1 |
| 15 | api.times → core.times | Publica el alta con la persona y el sobre de identidad | `unworked-times.new` | — |
| 16 | core.times | Verifica que la persona exista y la titularidad (salvo `admin`); suma horas trabajadas y ausencias de la persona ese día y rechaza si pasa de 1440; sin ventana de fechas | `people`, `worked_times`, `unworked_times` | AUS-04, AUS-E2, AUS-E3, AUS-E4, AUS-E9 |
| 17 | core.times → api.times → web | Inserta la ausencia y confirma; la api la relee y responde 201 | `unworked_times` | `unworked_times.id` → relectura |
| 18 | web → api.times | La persona borra una ausencia; la api exige rol `user` o `admin` antes de buscarla (AUS-E14), que exista y que se haya creado el día actual o los 10 días previos, en la **zona horaria del equipo** | `DELETE /unworked-times/{id}`, `unworked_times` | AUS-06, AUS-E6, AUS-E7 |
| 19 | api.times → core.times | Publica el borrado; core verifica la titularidad (salvo `admin`) y borra, sin ventana | `unworked-times.{id}.delete`, `unworked_times` | AUS-E8 |
| 20 | web → api.times | En la lista del día, «Editar» lleva el registro de horas al formulario; «Guardar cambios» envía el destino, el tiempo y la nota | `PATCH /worked-times/{id}` | HOR-22, HOR-23 |
| 21 | api.times | Sin rol `user` ni `admin` responde 403 antes de validar (HOR-E22); valida la forma del cuerpo (HOR-E10); responde 404 si el registro no existe (HOR-E11); renombra `objectiveId` a `taskId`, agrega el sobre de identidad y publica la edición | `worked_times` → `worked-times.{id}.edit` | Sin core escuchando responde 503 (no se hizo); sin respuesta a tiempo, 504 (pudo hacerse) (HOR-E20) |
| 22 | core.times | El esquema del comando rechaza tarea y requisito a la vez, antes de abrir la transacción | `worked-times.{id}.edit` | GAR-01, HOR-E9 |
| 23 | core.times | Verifica que el registro exista; la titularidad (salvo `admin`), antes que las referencias; la ventana sobre la fecha del registro, en la **zona horaria del equipo**; si cambia el destino, que existan el proyecto, la tarea y el requisito y que el requisito sea del proyecto; el tope diario sumando las horas trabajadas de la persona ese día sin el registro, sin bloqueo; y actualiza | `worked_times`, `projects`, `objectives`, `requirements` | HOR-04, HOR-E8, HOR-E12, HOR-E13, HOR-E18, GAR-02, GAR-03, GAR-06, CON-18 |
| 24 | api.times → web | Relee el registro con su proyecto, tarea y requisito y responde 200; la pantalla avisa «Carga actualizada» | `worked_times`, `projects`, `objectives`, `requirements` | HOR-22 |
| 25 | web → api.times | «Editar» en una ausencia la lleva al formulario en «Ausente»; «Guardar cambios» envía el motivo, el tiempo y la nota. La api exige rol `user` o `admin` antes de validar (AUS-E14), valida la forma (AUS-E5), que la ausencia exista (AUS-E6) y que se haya creado el día actual o los 10 días previos, en la **zona horaria del equipo** (AUS-E7) | `PATCH /unworked-times/{id}`, `unworked_times` | AUS-11, AUS-12, AUS-06 |
| 26 | api.times → core.times | Publica la edición; core verifica la titularidad (salvo `admin`) y el tope compartido sumando horas trabajadas y ausencias de la persona ese día sin la ausencia, sin bloqueo, y actualiza; la api la relee y responde 200 | `unworked-times.{id}.edit`, `worked_times`, `unworked_times` | AUS-04, AUS-E4, AUS-E8, AUS-E9, GAR-04, CON-18 |
| 27 | web → api.times | Al abrir cada pantalla interna, la barra lateral toma los días del selector de «Carga de horas» en la **zona horaria del equipo** y los pide al servidor del gestor (`GET /api/sidebar-hours`, un route handler: no pasa por las Server Actions, que el navegador despacha de a una), que con el token de la sesión busca la Persona vinculada al usuario (también si es administrador) y lee sus horas de cada día, el reporte de ausencias del rango y las **horas por día**; sin Persona vinculada, o si no debe cargar horas, no lee nada más y la barra no muestra nada | `GET /persons`, `GET /worked-times?date&personId`, `GET /unworked-times/report`, `GET /settings/hours-per-day` | HOR-07, AUS-08, HOR-19, DEC-39, HOR-E23 |
| 28 | web | Marca en falta los días anteriores al actual que HOR-09 marca «Faltan {X}» (el contador de «Carga de horas» y el aviso), y calcula aparte las horas de hoy; si alguna lectura falla no muestra nada y lo vuelve a intentar en la próxima pantalla | — | HOR-24, HOR-25, HOR-26, DEC-40, HOR-E24 |
| 29 | web | Una carga, una edición o un borrado propio de horas o de ausencias (pasos 1, 11, 13, 18, 20 y 25) vuelve a leer los datos del paso 27 y actualiza la barra sin recargar la página; lo que el administrador hace sobre otra persona no la cambia | — | HOR-27 |
