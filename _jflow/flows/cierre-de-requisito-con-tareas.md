---
flow: cierre-de-requisito-con-tareas
requirements: [REQ-39, REQ-40, REQ-E20, POR-18, TAR-31, TAR-E16, TAR-11, TAR-12, TAR-30, CON-15]
modules: [api.requirements, api.portal, api.tasks, core.requirements, core.tasks]
---

# Cierre de un requisito con tareas abiertas

Alguien resuelve o cancela un requisito que todavía tiene tareas abiertas: primero se le dice cuántas son y, si confirma, el requisito y sus tareas se cierran en la misma operación. Con el requisito cerrado, no se le agregan tareas.

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | web / opus-web → api.requirements / api.portal | El gestor (chip «Estado» o «Pasar a …» de la cabecera del detalle, tarjeta «Resolución» o formulario «Editar») o el portal (estado de la tarjeta o la fila) piden pasar el requisito a `resuelto` o `cancelado`, sin confirmación | `PATCH /requirements/{reqid}`, `PATCH /opus/requirements/{reqid}` | REQ-16, REQ-18, POR-16 |
| 2 | api → core.requirements | La api publica el cambio con el sobre de identidad; un conector publica el mismo comando directo | `requirements.{id}.edit` (o `requirements.{id}.resolve`) | CON-05 |
| 3 | core.requirements | Lee el requisito bloqueándolo (`FOR UPDATE`) y cuenta sus tareas en `backlog`, `activo` o `en_revision` | `requirements`, `objectives` | REQ-39 |
| 4 | core.requirements → api → web / opus-web | Con tareas abiertas y sin `closeOpenTasks`, rechaza sin escribir; la api responde 409 con `openTasks` | `requirement_has_open_tasks` | REQ-E20 |
| 5 | web / opus-web | Muestra el diálogo con la cantidad: «Cancelar» deja todo como estaba; «Cerrar tareas y continuar» repite el pedido del paso 1 con `closeOpenTasks: true` | — | REQ-40, POR-18 |
| 6 | core.requirements → core.tasks | En la misma transacción pasa cada tarea abierta a `finalizado` (requisito resuelto) o `cancelado` (requisito cancelado), con su entrada pública de actividad de estado y la fecha de finalización si corresponde; después escribe el requisito | `objectives`, `objective_activity`, `requirements` | REQ-39, TAR-11, TAR-12 |
| 7 | core | Confirma y publica los eventos del requisito y un `task.state.changed` por cada tarea cerrada | `JIKU_EVENTS` | TAR-30, CON-15 |
| 8 | web / api.tasks → core.tasks | Más tarde, un alta de tarea en ese requisito, o una edición que la mueve a él, lee el requisito con `FOR SHARE` (espera a un cierre en curso) y lo rechaza por estar cerrado; la api responde 409 | `tasks.new`, `tasks.{id}.edit` → `requirement_closed` | TAR-31, TAR-E16 |
